// Finds everything in a script that the player gets to read: what is said, choices, places, subtitles and the
// texts of the fights. The translation tool and the tests use it, the game itself doesn't.

import { splitCommand } from '../engine/arguments.mjs';
import { isSingleByte, readMessage, skipBlank } from '../engine/source.mjs';

const NAME_LENGTH = 15; // as in engine/story.mjs
const isJapanese = (text) => /[^\u0000-\u007e]/.test(text);
/** Commands whose words are read by the player. The others name files, labels and numbers. */
const SHOWN = new Set(['sel', 'movesel', 'talksel', 'place', 'st', 'talk', 'pausehelp']);
/** What stands in `<talk ...>` besides the text. */
const TALK_WORDS = new Set(['chr', 'show', 'hide', 'wait', 'clear', 'text', 'Delete', 'voicewait']);

/**
 * The texts of a script in their order: `{ kind, pos, line, ja }`, with `speaker` for a message.
 *
 * - `kind`: 'm' for a message, 's' for a string that a choice may show, or the name of the command
 * - `pos`: of a message, the place of its first letter, just after the 「. That is how the game looks it up
 */
export function readUnits(text) {
  const units = [];
  let pos = 0;
  let speaker = '';
  const lineOf = (at) => text.slice(0, at).split('\n').length;
  const add = (kind, at, ja, more = {}) => units.push({ kind, pos: at, line: lineOf(at), ja, ...more });
  for (;;) {
    pos = skipBlank(text, pos);
    const ch = text[pos];
    if (ch === undefined) return units;
    if (ch === '<') {
      const { words: [name, ...words], end } = splitCommand(text, pos + 1);
      if (SHOWN.has(name)) {
        for (const word of words) if (isJapanese(word) && !(name === 'talk' && TALK_WORDS.has(word))) add(name, pos, word);
      }
      pos = end;
    } else if (ch === '[') {
      const end = text.indexOf(']', pos);
      pos = end < 0 ? text.length : end + 1;
    } else if (ch === '「') {
      const { ja, end } = readMessage(text, pos + 1);
      add('m', pos + 1, ja, { speaker: speaker.slice(0, NAME_LENGTH) });
      speaker = '';
      pos = end;
    } else if (ch === '"') {
      const end = text.indexOf('"', pos + 1);
      const ja = text.slice(pos + 1, end);
      if (isJapanese(ja)) add('s', pos, ja);
      pos = end + 1;
    } else if (/^if\b/.test(text.slice(pos, pos + 3))) {
      const [open, end] = [text.indexOf('{', pos), text.indexOf('\n', pos)];
      pos = open < 0 || (end >= 0 && end < open) ? end : open; // a `<` in it is no command
      if (pos < 0) return units;
    } else {
      if (ch !== '\n' && !isSingleByte(ch) && ch !== '：' && ch !== '　') speaker += ch;
      pos += 1;
    }
  }
}
