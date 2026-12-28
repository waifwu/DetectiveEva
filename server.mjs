// Serves the browser version of the game to this computer only.
//
//   node server.mjs            then open http://localhost:8130
//
// PORT picks another port. GAME_DIR picks another extracted game folder.

import { createReadStream, existsSync, readdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';

import { CUT_SCRIPTS } from './cut-scripts.mjs';
import { readExtras } from './extras.mjs';
import { withPreloads } from './preloads.mjs';
import { GAME, listScripts, readScript } from './test/files.mjs';
import { PICTURES, readEnglish } from './text/english.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 8130);

const FOLDERS = {
  web: join(HERE, 'web'),
  engine: join(HERE, 'engine'),
  formats: join(HERE, 'formats'),
  test: join(HERE, 'test'),
  audio: join(GAME, 'audio'),
  tex: join(GAME, 'data', 'DATA01', 'd', 'tex'),
  win: join(GAME, 'data', 'DATA01', 'd', 'win', 'tex'),
  // The 3D files: characters, places, windows and particles.
  '3d': join(GAME, 'data', 'DATA01', 'd'),
  // Pictures with English words, by the same names: /en/tex/cg/804.png for /tex/cg/804.png.
  en: PICTURES,
};
const TYPES = {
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
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

if (!existsSync(join(GAME, 'text_utf8'))) {
  console.error(`No extracted game at ${GAME}. Set GAME_DIR to the folder that holds "text_utf8", "data" and "audio".`);
  process.exit(1);
}

/** The names of the 3D files. The program asks for some that the disc doesn't have, and the page needn't. */
const list3D = () => ['chr', 'map', 'win', 'ptd', 'prm'].flatMap((kind) =>
  readdirSync(join(FOLDERS['3d'], kind), { recursive: true }).map((name) => `${kind}/${name.split(sep).join('/')}`));

const asJson = (data) => Buffer.from(JSON.stringify(data));

/** Made once at the start: every story and cutscene script in one file, the tables behind EXTRA and the list of 3D files. */
const READY = {
  '/scripts.json': asJson(
    Object.fromEntries([...listScripts('adv'), ...listScripts('btl'), ...CUT_SCRIPTS].map((path) => [path, readScript(path)])),
  ),
  '/extras.json': asJson(readExtras()),
  '/3d.json': asJson(list3D()),
};

/** Made anew each time, so that a change of the English shows as soon as the page is loaded again. */
const FRESH = { '/english.json': () => asJson(readEnglish()) };

/** The file an address stands for, or null if it is outside the folders above. */
function fileFor(pathname) {
  const [, folder, ...rest] = decodeURIComponent(pathname).split('/');
  if (!Object.hasOwn(FOLDERS, folder)) return null;
  const root = FOLDERS[folder];
  const file = normalize(join(root, ...rest));
  return file.startsWith(root + sep) && Object.hasOwn(TYPES, extname(file)) ? file : null;
}

/** Reads `Range: bytes=a-b`, which browsers use to stream music. */
function rangeOf(header, size) {
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(header ?? '') ?? [];
  if (!from && !to) return null;
  const start = from ? Number(from) : Math.max(0, size - Number(to));
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  return start <= end ? { start, end } : null;
}

async function respond(request, response) {
  const { hostname, pathname, searchParams } = new URL(request.url, `http://${request.headers.host}`);
  if (!LOCAL.has(hostname) || !['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(403).end();
    return;
  }
  const data = Object.hasOwn(READY, pathname) ? READY[pathname] : Object.hasOwn(FRESH, pathname) ? FRESH[pathname]() : null;
  if (data) {
    // The page shows by its length how much of it is there.
    response.writeHead(200, { 'content-type': TYPES['.json'], 'content-length': data.length, 'cache-control': 'no-cache' }).end(data);
    return;
  }
  if (pathname === '/') {
    response.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-cache' }).end(await readFile(join(FOLDERS.web, 'front.html')));
    return;
  }
  if (pathname === '/play') {
    const page = withPreloads(await readFile(join(FOLDERS.web, 'index.html'), 'utf8'), { isEnglish: !searchParams.has('ja') });
    response.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-cache' }).end(page);
    return;
  }
  const file = fileFor(pathname);
  const info = file && (await stat(file).catch(() => null));
  if (!info?.isFile()) {
    response.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
    return;
  }
  const range = rangeOf(request.headers.range, info.size);
  const headers = {
    'content-type': TYPES[extname(file)],
    'content-length': range ? range.end - range.start + 1 : info.size,
    'accept-ranges': 'bytes',
    // Game files never change; the program does.
    'cache-control': /^\/(audio|tex|win|3d)\//.test(pathname) ? 'max-age=86400' : 'no-cache',
  };
  if (range) headers['content-range'] = `bytes ${range.start}-${range.end}/${info.size}`;
  response.writeHead(range ? 206 : 200, headers);
  if (request.method === 'HEAD') response.end();
  else pipeline(createReadStream(file, range ?? {}), response, () => {}); // closes the file also when the browser breaks off
}

const server = createServer((request, response) => {
  respond(request, response).catch((error) => {
    if (!(error instanceof URIError)) console.error(error.message);
    if (!response.headersSent) response.writeHead(400);
    response.end();
  });
});
server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE'
    ? `Port ${PORT} is taken, perhaps by this same server. Set PORT to use another one.`
    : `The server stopped: ${error.message}`);
  process.exit(1);
});
server.listen(PORT, 'localhost', () => console.log(`Open http://localhost:${PORT}`));
