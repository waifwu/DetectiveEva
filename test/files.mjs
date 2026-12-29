import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CUT_SCRIPTS, readCutScript } from '../cut-scripts.mjs';

const here = dirname(fileURLToPath(import.meta.url));

/** The extracted game folder. Set GAME_DIR to use another one. */
export const GAME = process.env.GAME_DIR ?? join(here, '..', '..', 'Meitantei Evangelion');
const SCRIPTS = join(GAME, 'text_utf8', 'd', 'scr');

export function readScript(path) {
  if (CUT_SCRIPTS.includes(path)) return readCutScript(path, readScript);
  const file = join(SCRIPTS, `${path}.txt`);
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
}

export function listScripts(folder) {
  return readdirSync(join(SCRIPTS, folder), { recursive: true })
    .filter((name) => name.endsWith('.txt'))
    .map((name) => `${folder}/${name.slice(0, -4).split(sep).join('/')}`)
    .sort();
}

const threeDigits = (n) => String(n).padStart(3, '0');

/** Where the sounds are. Effects from 1000 up are the battle sounds. The voices and the music come from tools/opus.mjs. */
export const audioFile = {
  voice: (name) => join(GAME, 'audio', 'voice', `${name}.opus`),
  music: (n) => join(GAME, 'audio', 'music', `${String(n).padStart(2, '0')}.webm`),
  effect: (n) => (n < 1000
    ? join(GAME, 'audio', 'sfx', `a${threeDigits(n)}.flac`)
    : join(GAME, 'audio', 'battle_sfx', `b${threeDigits(n - 1000)}.flac`)),
};

/** `path` is like `cg/001`, as the engine asks for it. */
export const pictureFile = (path) => join(GAME, 'data', 'DATA01', 'd', 'tex', `${path}.png`);

/** A picture that is always loaded, for running without a screen. */
export const blankPicture = () => ({ ready: true, missing: false, width: 640, height: 348 });

const pictures = new Map();

/** The same with the real picture's size, or `missing` if there is no such file. */
export function picture(path) {
  if (!pictures.has(path)) {
    const file = pictureFile(path);
    let size = { ready: true, missing: true, width: 0, height: 0 };
    if (existsSync(file)) {
      const head = readFileSync(file).subarray(16, 24); // a PNG starts with its size
      size = { ready: true, missing: false, width: head.readUInt32BE(0), height: head.readUInt32BE(4) };
    }
    pictures.set(path, size);
  }
  return pictures.get(path);
}
