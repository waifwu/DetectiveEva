// Serves the browser version of the game to this computer only.
//
//   node server.mjs            then open http://localhost:8130
//
// PORT picks another port. GAME_DIR picks another extracted game folder.

import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { pipeline } from 'node:stream';

import { FOLDERS, FRESH, KINDS_3D, TYPES, readData } from './site.mjs';
import { GAME } from './test/files.mjs';

const PORT = Number(process.env.PORT ?? 8130);
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

if (!existsSync(join(GAME, 'text_utf8'))) {
  console.error(`No extracted game at ${GAME}. Set GAME_DIR to the folder that holds "text_utf8", "data" and "audio".`);
  process.exit(1);
}

/** Made once at the start. */
const READY = readData();

/** The file an address stands for, or null if it is outside the folders above. */
function fileFor(pathname) {
  const [, folder, ...rest] = decodeURIComponent(pathname).split('/');
  if (!Object.hasOwn(FOLDERS, folder) || (folder === '3d' && !KINDS_3D.includes(rest[0]))) return null;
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
  // Each by itself: an address like //localhost/play has a host of its own, which would stand in for the real one.
  const { hostname } = new URL(`http://${request.headers.host}`);
  const { pathname } = new URL(`http://localhost${request.url}`);
  if (!LOCAL.has(hostname) || !['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(403).end();
    return;
  }
  const made = Object.hasOwn(READY, pathname) ? READY[pathname] : Object.hasOwn(FRESH, pathname) ? FRESH[pathname]() : null;
  if (made) {
    const type = TYPES[extname(pathname) || '.html'];
    // The page shows by `x-size` how much of the data is there.
    response.writeHead(200, { 'content-type': type, 'content-length': made.length, 'x-size': made.length, 'cache-control': 'no-cache' }).end(made);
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
