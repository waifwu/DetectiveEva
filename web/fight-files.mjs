// What a fight needs before it can begin. A cutscene's script names every clip that it plays, but what fighters do is up to
// the player and to their minds. So all the clips of their sets count as named.

import { splitCommand } from '../engine/arguments.mjs';
import { threeDigits, twoDigits } from '../engine/digits.mjs';

const CHARACTER = /<chrmake\s[^>]*>/g;

/** All scripts of a fight in one text: its beginning, its events and its end. */
const scriptsOf = (id, scripts) => Object.keys(scripts)
  .filter((path) => path.startsWith(`btl/${threeDigits(id)}/`)).map((path) => scripts[path]).join('\n');

const numberOf = (words, name) => {
  const at = words.indexOf(name);
  return at < 0 ? null : Number.parseInt(words[at + 1], 10);
};

/** The numbers of the clips in a set, from the names of all files on the disc. */
export function clipsIn(files, n, set) {
  const start = `chr/${threeDigits(n)}/a${twoDigits(set)}/${threeDigits(n)}_`;
  return [...files].filter((path) => path.startsWith(start) && path.endsWith('.rp2'))
    .map((path) => Number.parseInt(path.slice(start.length), 10)).filter(Number.isInteger);
}

/** The scripts of fight `id`, and after them a command for every clip that somebody in them has. `files`: as above. */
export function textOfFight(id, scripts, files) {
  const text = scriptsOf(id, scripts);
  const seen = new Set();
  const clips = [];
  for (const [command] of text.matchAll(CHARACTER)) {
    const { words } = splitCommand(command, 1);
    const [n, set] = [numberOf(words, 'n'), numberOf(words, 'anm') ?? 0];
    if (!n || !set || seen.has(`${n} ${set}`)) continue;
    seen.add(`${n} ${set}`);
    clips.push(`<chrmake n=${n} anm=${set} id=-2>`, ...clipsIn(files, n, set).map((slot) => `<chranm n=${slot}>`));
  }
  return [text, ...clips].join('\n');
}
