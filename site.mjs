// What the game's site consists of: which address stands for which file, and the data that is made of the game's files.
// server.mjs gives it out on this computer, and tools/cloudflare.mjs makes a copy of it for a host.

import { readFileSync, readdirSync } from 'node:fs';
import { dirname, extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CUT_SCRIPTS } from './cut-scripts.mjs';
import { readExtras } from './extras.mjs';
import { frontPage, withPreloads } from './preloads.mjs';
import { GAME, listScripts, readScript } from './test/files.mjs';
import { LANGUAGES, picturesOf, readTexts } from './text/texts.mjs';

export const HERE = dirname(fileURLToPath(import.meta.url));

/** The folders by the first word of an address. */
export const FOLDERS = {
  web: join(HERE, 'web'),
  engine: join(HERE, 'engine'),
  formats: join(HERE, 'formats'),
  test: join(HERE, 'test'),
  audio: join(GAME, 'audio'),
  tex: join(GAME, 'data', 'DATA01', 'd', 'tex'),
  win: join(GAME, 'data', 'DATA01', 'd', 'win', 'tex'),
  // The 3D files: characters, places, windows and particles.
  '3d': join(GAME, 'data', 'DATA01', 'd'),
  // Pictures with translated words, by the same names: /en/tex/cg/804.png for /tex/cg/804.png.
  ...Object.fromEntries(LANGUAGES.map((language) => [language, picturesOf(language)])),
};

export const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.flac': 'audio/flac',
  '.opus': 'audio/ogg',
  '.webm': 'audio/webm',
  ...Object.fromEntries(['.rp2', '.han', '.hat', '.asd', '.ink', '.pnt', '.ptd', '.hpd'].map((kind) => [kind, 'application/octet-stream'])),
};

/** The folders in `3d` that the game reads. */
export const KINDS_3D = ['chr', 'map', 'win', 'ptd', 'prm'];

/** The files in a folder that the site gives out, as `a/b.png`. */
const filesIn = (folder) => readdirSync(folder, { recursive: true }).filter((name) => Object.hasOwn(TYPES, extname(name))).map((name) => name.split(sep).join('/'));

/** The names of the 3D files. The program asks for some that the disc doesn't have, and the page needn't. */
const list3D = () => KINDS_3D.flatMap((kind) => filesIn(join(FOLDERS['3d'], kind)).map((name) => `${kind}/${name}`));

/** What tools/opus.mjs makes the music and the voices out of. It stays beside them, and the game doesn't play it. */
const isSource = (address) => /^\/audio\/(music|voice)\/.*\.flac$/.test(address);

const asJson = (data) => Buffer.from(JSON.stringify(data));

/** What is made anew each time it is asked for, so that a change shows as soon as the page is loaded again. By address. */
export const FRESH = {
  '/': () => Buffer.from(frontPage(readFileSync(join(FOLDERS.web, 'front.html'), 'utf8'))),
  '/play': () => Buffer.from(withPreloads(readFileSync(join(FOLDERS.web, 'index.html'), 'utf8'))),
  '/english.json': () => asJson(readTexts('en')),
  '/spanish.json': () => asJson(readTexts('es')),
};

/** Every story and cutscene script in one file, the tables behind EXTRA and the list of 3D files, by address. */
export const readData = () => ({
  '/scripts.json': asJson(
    Object.fromEntries([...listScripts('adv'), ...listScripts('btl'), ...CUT_SCRIPTS].map((path) => [path, readScript(path)])),
  ),
  '/extras.json': asJson(readExtras()),
  '/3d.json': asJson(list3D()),
});

/**
 * All other files of the site, for a host that only gives out files: a map from each address, not encoded, to the file it
 * stands for.
 */
export function listFiles() {
  const files = new Map();
  for (const [folder, root] of Object.entries(FOLDERS)) {
    if (folder === 'test') continue;
    const names = folder === '3d' ? list3D() : filesIn(root);
    for (const name of names) {
      const address = `/${folder}/${name}`;
      if (extname(name) !== '.html' && !isSource(address)) files.set(address, join(root, name));
    }
  }
  return files;
}
