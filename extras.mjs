// Reads the game's tables for the picture gallery and the music room, the names that
// go with them, what fighters say, and the script of the staff roll. Runs in Node, for the server and the tests.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { readLines } from './engine/battle/lines.mjs';
import { CUT_SCRIPTS } from './cut-scripts.mjs';
import { GAME, listScripts, readScript } from './test/files.mjs';

/** The rows of a `d/prm/NAME.hpd` table whose columns are all 16-bit numbers. */
function readTable(name) {
  const data = readFileSync(join(GAME, 'data', 'DATA01', 'd', 'prm', `${name}.hpd`));
  const [rowSize, count, start] = [0x28, 0x2c, 0x30].map((at) => data.readUInt32LE(at));
  return Array.from({ length: count }, (_, row) =>
    Array.from({ length: rowSize / 2 }, (_, column) => data.readUInt16LE(start + row * rowSize + column * 2)));
}

// The program's strings: 0 "from the start", 1-7 chapters, 8 "subtitles", 9-30 tunes, and those of the fights.
const PROGRAM = join(GAME, 'disc', 'SLPM_665.74');
const CHAPTERS = [1, 8];
const TUNES = 9;

/**
 * The recordings that nothing plays: no script has their name, not even in a note, and neither has the program. Some names
 * have an ending that only stands in the name of the file, like `all0010001-gaya`.
 */
function findUnheard() {
  const folder = join(GAME, 'audio', 'voice');
  if (!existsSync(folder) || !existsSync(PROGRAM)) return [];
  const scripts = [...listScripts('adv'), ...listScripts('btl'), ...CUT_SCRIPTS].map(readScript);
  const known = new Set([...scripts, readFileSync(PROGRAM, 'latin1')].join('\n').toLowerCase().match(/[a-z][\w#~-]*/g));
  return readdirSync(folder)
    .filter((name) => name.endsWith('.opus'))
    .map((name) => name.slice(0, -'.opus'.length))
    .filter((name) => !known.has(name.toLowerCase()))
    .sort();
}

let unheard; // it takes a moment, and never changes

export function readExtras() {
  const tunes = readTable('musicview');
  const names = existsSync(PROGRAM) ? readLines(readFileSync(PROGRAM)) : [];
  return {
    /** `thumb` is a file in `tcg`, `pictures` are event pictures (`cg`): the first and its variants. */
    gallery: readTable('cggallery').map(([number, thumb, chapter, ...pictures]) => (
      { number, thumb, chapter, pictures: pictures.filter(Boolean) })),
    music: tunes.map(([number, tune]) => ({ number, tune, name: names[TUNES + number - 1] ?? '' })),
    /** By the `chapter` of a gallery entry: the opening, chapters 1 to 6, and the title cards. */
    chapters: names.slice(CHAPTERS[0], CHAPTERS[1] + 1),
    /** The names of recordings that nothing plays, for the pages of what was cut. */
    unheard: unheard ??= findUnheard(),
    roll: readScript('str/001'),
    /** The program's strings by number. Fighters speak with them. */
    lines: names,
  };
}
