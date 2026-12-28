// Reads the English of the game from the files in `en/` and puts it together for `useEnglish`. Runs in Node, for the
// server and the tests.
//
// `en/adv` and `en/btl` have a file for each script, with an entry for each text in it. The number is the place of its
// first letter in the script, and the Japanese is there to be read and to be checked:
//
//   @1234 シンジ
//   ja: ……なんだ？
//   en: ...What's that?
//
// `en/words.txt` has the same without numbers, for names, places, choices and what the program itself says; `en/roll.txt`
// for the staff roll. `\n` is a new line there, and `/` one in help texts and evidence. Quotation marks, dots and dashes
// are typed plainly: "...", '...', ..., --.
//
// `en/pictures` holds the pictures with English words, by the names they have on the disc: `tex/cg/804.png`, `win/006.png`.
// `en/pictures/3d/NAME.png` stands for the texture called NAME inside a model. Maps can share one.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { readScript } from '../test/files.mjs';

export const ENGLISH = join(dirname(fileURLToPath(import.meta.url)), 'en');
export const PICTURES = join(ENGLISH, 'pictures');
export const ITEMS = 'adv/item01';
const ROLL = 'str/001';

// Letters

const ELISION = /^'(?=(?:em|cause|til|till|bout|round|kay|course|scuse|nother|cept|fraid|tis|twas|n|\d0s)\b)/i;

/** Straight quotation marks, three dots and two hyphens become what a book has. */
export function typeset(text) {
  let isInside = false;
  let result = '';
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const before = text[i - 1] ?? ' ';
    if (char === '"') {
      // The second of a pair closes it. A piece of a sentence may have only one: then its neighbours decide.
      const opens = isInside ? false : /[\s(/—-]/.test(before) || text.indexOf('"', i + 1) >= 0 || /\w/.test(text[i + 1] ?? '');
      result += opens ? '“' : '”';
      isInside = opens;
    } else if (char === "'") {
      const opens = /[\s("/—-]/.test(before) && !ELISION.test(text.slice(i)) && /'(?!\w)/.test(text.slice(i + 1));
      result += opens ? '‘' : '’';
    } else result += char;
  }
  return result.replaceAll('...', '…').replace(/ ?-- ?/g, '—');
}

// Files

/** The entries of a file: `{ pos, who, ja, en }`, without `pos` and `who` in a list of words. */
export function readEntries(text) {
  const entries = [];
  let entry = null;
  text.split('\n').forEach((line, i) => {
    const [, mark, rest] = /^(@|ja:|en:) ?(.*?)\s*$/.exec(line) ?? [];
    if (mark === '@') {
      const [, pos, who = ''] = /^(\d+) ?(.*)$/.exec(rest);
      entry = { pos: Number(pos), who };
    } else if (mark === 'ja:') {
      entry = { ...(entry && entry.ja === undefined ? entry : null), ja: rest };
    } else if (mark === 'en:') {
      if (entry?.ja === undefined || entry.en !== undefined) throw new Error(`line ${i + 1}: an "en:" without its "ja:"`);
      entry.en = rest;
      entries.push(entry);
    } else if (line.trim() && !line.startsWith('#')) throw new Error(`line ${i + 1} begins with none of @ ja: en: #`);
  });
  return entries;
}

const entriesOf = (path) => {
  try {
    return readEntries(readFileSync(join(ENGLISH, `${path}.txt`), 'utf8'));
  } catch (error) {
    throw new Error(`${path}.txt in ${ENGLISH}: ${error.message}`);
  }
};

const list = (folder, ending) => (existsSync(folder) ? readdirSync(folder, { recursive: true }) : [])
  .filter((name) => name.endsWith(ending))
  .map((name) => name.slice(0, -ending.length).split(sep).join('/'))
  .sort();

/** Every script that has a file, with its entries. */
export function readScripts() {
  const paths = ['adv', 'btl'].flatMap((folder) => list(join(ENGLISH, folder), '.txt').map((name) => `${folder}/${name}`));
  return new Map(paths.map((path) => [path, entriesOf(path)]));
}

const unfold = (text) => text.replaceAll('\\n', '\n');
const readWords = (name) => entriesOf(name).map(({ ja, en }) => [unfold(ja), typeset(unfold(en))]);

/** The evidence script with English in quotation marks, which `items.mjs` reads. Its names stand among the words. */
function translateItems(entries, words) {
  const script = readScript(ITEMS);
  const parts = entries.map(({ pos, ja, en }) => ({ pos, ja, en: typeset(en) }));
  for (const { 1: ja, index } of script.matchAll(/^\[n\d+\](.*?)<\/>/gm)) {
    parts.push({ pos: script.indexOf(ja, index), ja, en: words[ja] ?? ja });
  }
  let text = script;
  for (const { pos, ja, en } of parts.sort((a, b) => b.pos - a.pos)) {
    if (!script.startsWith(ja, pos)) throw new Error(`${ITEMS}: there is no ${ja} at ${pos}`);
    text = `${text.slice(0, pos)}"${en}"${text.slice(pos + ja.length)}`;
  }
  return text;
}

/** The staff roll with every line of text in English. */
function translateRoll(words) {
  return readScript(ROLL).replace(/^([^<\n/][^\n]*?)[ \t\r]*$/gm, (line, ja) => words[ja.trim()] ?? line);
}

/** What `useEnglish` takes. */
export function readEnglish() {
  const messages = {};
  const words = Object.fromEntries(readWords('words'));
  let items = null;
  for (const [path, entries] of readScripts()) {
    if (path === ITEMS) {
      items = entries;
      continue;
    }
    for (const { pos, who, ja, en } of entries) {
      if (who === '[help]') words[ja] = typeset(en);
      else (messages[path] ??= {})[pos] = typeset(en);
    }
  }
  return {
    messages,
    words,
    items: items && translateItems(items, words),
    roll: translateRoll({ ...words, ...Object.fromEntries(readWords('roll')) }),
    pictures: list(PICTURES, '.png'),
  };
}
