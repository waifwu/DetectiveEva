// Makes a copy of the site for Cloudflare Pages, which gives out files and runs no server of ours.
//
//   node tools/cloudflare.mjs                       writes it to dist
//   node tools/cloudflare.mjs --check ADDRESS       asks a site that was made of it for every file, and compares them
//
// GAME_DIR picks another extracted game folder. wrangler.toml tells Cloudflare's own tool where the copy is.

import { constants, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { FOLDERS, FRESH, HERE, listFiles, readData } from '../site.mjs';

const OUT = join(HERE, 'dist');
/** What Pages takes on the free plan. */
export const LIMITS = { files: 20000, bytes: 25 * 1024 * 1024 };
/** The first line of `_headers`. It tells a folder that this has written from any other. */
const MARK = '# Made by tools/cloudflare.mjs. Pages reads this file and does not give it out.';
const MONTH = 30 * 24 * 60 * 60;
const DAY = 24 * 60 * 60;
/** How long a browser keeps a file, in seconds. The game's own never change, those with translated words sometimes do. */
const KEEP = { audio: MONTH, tex: MONTH, win: MONTH, '3d': MONTH, en: DAY, es: DAY };

/**
 * All that the copy holds, by the name in it: `file` to copy, or `data` to write.
 * Pages gives out index.html at /, play.html at /play, and 404.html where there is nothing.
 */
export function plan() {
  const { '/': front, '/play': play, ...texts } = FRESH;
  const data = { ...readData(), ...Object.fromEntries(Object.entries(texts).map(([address, read]) => [address, read()])) };
  // The program and the data have no rule: Pages has the browser ask each time whether they are new, as they must go together.
  const rules = [
    ...Object.entries(KEEP).map(([folder, seconds]) => `/${folder}/*\n  Cache-Control: public, max-age=${seconds}`),
    // Pages packs the data and doesn't say how long it is. The page shows by this how much of it is there.
    ...Object.entries(data).map(([address, { length }]) => `${address}\n  X-Size: ${length}`),
  ];
  const made = { '/index.html': front(), '/play.html': play(), ...data, '/_headers': Buffer.from(`${[MARK, ...rules].join('\n\n')}\n`) };
  return new Map([
    ...Object.entries(made).map(([address, bytes]) => [address, { data: bytes }]),
    ['/404.html', { file: join(FOLDERS.web, '404.html') }],
    ['/web/vendor/three/LICENSE', { file: join(FOLDERS.web, 'vendor', 'three', 'LICENSE') }], // it has to go along
    ...[...listFiles()].map(([address, file]) => [address, { file }]),
  ]);
}

const sizeOf = ({ file, data }) => data?.length ?? statSync(file).size;
const inMB = (bytes) => `${Math.round(bytes / 1024 / 1024)} MB`;

/** What keeps Pages from taking it, one line each. */
export function problems(entries) {
  const found = entries.size > LIMITS.files ? [`${entries.size} files are more than the ${LIMITS.files} that Pages takes.`] : [];
  for (const [address, entry] of entries) if (sizeOf(entry) > LIMITS.bytes) found.push(`${address} has ${inMB(sizeOf(entry))}, more than the ${inMB(LIMITS.bytes)} that Pages takes.`);
  return found;
}

function build() {
  const entries = plan();
  const wrong = problems(entries);
  if (wrong.length) throw new Error(wrong.join('\n'));
  const headers = join(OUT, '_headers');
  if (existsSync(OUT) && readdirSync(OUT).length && !(existsSync(headers) && readFileSync(headers, 'utf8').startsWith(MARK))) {
    throw new Error(`${OUT} holds something else. Move it away first.`);
  }
  // `_headers` stays, and in a new folder it comes first: so a copy that broke off half way is still known.
  if (existsSync(OUT)) for (const name of readdirSync(OUT)) if (name !== '_headers') rmSync(join(OUT, name), { recursive: true });
  const folders = new Set();
  const place = (address) => {
    const file = join(OUT, address);
    const folder = dirname(file);
    if (!folders.has(folder)) mkdirSync(folder, { recursive: true });
    folders.add(folder);
    return file;
  };
  writeFileSync(place('/_headers'), entries.get('/_headers').data);
  let bytes = 0;
  for (const [address, entry] of entries) {
    bytes += sizeOf(entry);
    if (entry.data) writeFileSync(place(address), entry.data);
    else copyFileSync(entry.file, place(address), constants.COPYFILE_FICLONE); // on a Mac it takes no room of its own
  }
  console.log(`${entries.size} files with ${inMB(bytes)} are in ${OUT}`);
}

/** Where a host gives out what the copy has under this name. */
const addressOf = (name) => name.replace(/^\/index\.html$/, '/').replace(/^\/play\.html$/, '/play').split('/').map(encodeURIComponent).join('/');

async function check(site) {
  const entries = [...plan()].filter(([name]) => name !== '/_headers' && name !== '/404.html');
  const wrong = [];
  const compare = async ([name, entry]) => {
    try {
      const answer = await fetch(new URL(addressOf(name), site));
      const bytes = Buffer.from(await answer.arrayBuffer());
      if (answer.status !== 200) wrong.push(`${name}: the answer is ${answer.status}`);
      else if (!bytes.equals(entry.data ?? readFileSync(entry.file))) wrong.push(`${name} is another file`);
    } catch (error) {
      wrong.push(`${name}: ${error.cause?.code ?? error.message}`);
    }
  };
  const waiting = entries.values();
  await Promise.all(Array.from({ length: 16 }, async () => { for (const entry of waiting) await compare(entry); }));
  const { status } = await fetch(new URL('/tex/none.png', site));
  if (status !== 404) wrong.push(`/tex/none.png: the answer is ${status} and not 404`);
  const music = await fetch(new URL('/audio/music/02.webm', site), { headers: { range: 'bytes=0-1' } });
  await music.body.cancel();
  console.log(music.status === 206 ? 'Music streams from there.' : 'Music doesn\'t stream from there: the page loads each tune whole before it plays.');
  console.log(wrong.length ? `${wrong.length} of ${entries.length} files are wrong:\n${wrong.slice(0, 40).join('\n')}` : `All ${entries.length} files are right.`);
  if (wrong.length) process.exitCode = 1;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) { // the way here may be a link
  const [option, site] = process.argv.slice(2);
  try {
    if (!option) build();
    else if (option === '--check' && URL.canParse(site)) await check(site);
    else throw new Error('Use it alone, or with --check and the address of a site.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
