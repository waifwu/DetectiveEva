// Answers the page's requests from the disk, as a server would. It needs nothing of Electron, so the tests can ask it, too.

import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.webm': 'audio/webm',
  '.opus': 'audio/ogg',
  '.woff2': 'font/woff2',
};

const refuse = (status, headers = {}) => new Response(null, { status, headers });

/** The bytes a Range header asks for, as { start, end }, or null if the file has none of them. */
function rangeOf(header, size) {
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(header.trim()) ?? [];
  if (!from && !to) return null;
  const start = from ? Number(from) : Math.max(0, size - Number(to));
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  return start <= end ? { start, end } : null;
}

/** `site`: the folder that tools/cloudflare.mjs has made. The game is at /play there, as on the web. */
export async function serve(request, site) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return refuse(405, { allow: 'GET, HEAD' });
  let path;
  try {
    path = decodeURIComponent(new URL(request.url).pathname);
  } catch {
    return refuse(400);
  }
  if (/[\0\\]/.test(path)) return refuse(404);
  const file = resolve(site, `.${path === '/play' ? '/play.html' : path}`);
  const info = file.startsWith(site + sep) ? await stat(file).catch(() => null) : null;
  if (!info?.isFile()) return refuse(404);

  const { size } = info;
  const wanted = request.headers.get('range');
  const range = wanted ? rangeOf(wanted, size) : null;
  if (wanted && !range) return refuse(416, { 'content-range': `bytes */${size}` });
  const length = range ? range.end - range.start + 1 : size;
  const headers = {
    'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'content-length': String(length),
    'accept-ranges': 'bytes',
    'cache-control': 'no-cache', // an update brings new ones under the same names
    'x-size': String(size), // for the bar of the preloader
  };
  if (range) headers['content-range'] = `bytes ${range.start}-${range.end}/${size}`;
  const status = range ? 206 : 200;
  if (request.method === 'HEAD' || !length) return new Response(null, { status, headers });
  return new Response(Readable.toWeb(createReadStream(file, range ?? {})), { status, headers });
}
