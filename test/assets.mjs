// The disc's 3D files for tests: read at once, so every handle is ready when it is asked for.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { Assets } from '../engine/assets.mjs';
import { GAME } from './files.mjs';

const DATA = join(GAME, 'data', 'DATA01', 'd');

/** `path` starts in `d/`. Null if the disc has no such file. */
export function readData(path) {
  const file = join(DATA, path);
  return existsSync(file) ? readFileSync(file) : null;
}

export const createAssets = () => new Assets(readData);
