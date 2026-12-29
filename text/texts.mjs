// Reads the game in another language from the files in `en/` or `es/` and puts it together for `useTexts`. Runs in Node,
// for the server and the tests.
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
//
// `es` has the same files for Spanish, with `es:` in front of the texts. Of the pictures it has only some.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { readScript } from '../test/files.mjs';

/** What the game was translated to. A language that lacks a picture shows that of the first one. */
export const LANGUAGES = ['en', 'es'];
const folderOf = (language) => join(dirname(fileURLToPath(import.meta.url)), language);
export const picturesOf = (language) => join(folderOf(language), 'pictures');
export const ITEMS = 'adv/item01';
const ROLL = 'str/001';

// Letters

const ELISION = /^'(?=(?:em|cause|til|till|bout|round|kay|course|scuse|nother|cept|fraid|tis|twas|n|\d0s)\b)/i;

/** Straight quotation marks, three dots and two hyphens become what a book in that language has. */
export function typeset(text, language = 'en') {
  let isInside = false;
  let result = '';
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const before = text[i - 1] ?? ' ';
    if (char === '"') {
      // The second of a pair closes it. A piece of a sentence may have only one: then its neighbours decide.
      const opens = isInside ? false : /[\s(/—¿¡-]/.test(before) || text.indexOf('"', i + 1) >= 0 || /[\p{L}\p{N}¿¡]/u.test(text[i + 1] ?? '');
      result += opens ? '“' : '”';
      isInside = opens;
    } else if (char === "'") {
      const opens = /[\s("/—¿¡-]/.test(before) && !ELISION.test(text.slice(i)) && /'(?![\p{L}\p{N}])/u.test(text.slice(i + 1));
      result += opens ? '‘' : '’';
    } else result += char;
  }
  // In Spanish a dash has a blank on its outer side, and those are typed as they should be.
  return result.replaceAll('...', '…').replace(language === 'es' ? /--/g : / ?-- ?/g, '—');
}

// Files

/** The entries of a file: `{ pos, who, ja, text }`, without `pos` and `who` in a list of words. */
export function readEntries(file, language = 'en') {
  const entries = [];
  const marks = new RegExp(`^(@|ja:|${language}:) ?(.*?)\\s*$`);
  let entry = null;
  file.split('\n').forEach((line, i) => {
    const [, mark, rest] = marks.exec(line) ?? [];
    if (mark === '@') {
      const [, pos, who = ''] = /^(\d+) ?(.*)$/.exec(rest);
      entry = { pos: Number(pos), who };
    } else if (mark === 'ja:') {
      entry = { ...(entry && entry.ja === undefined ? entry : null), ja: rest };
    } else if (mark) {
      if (entry?.ja === undefined || entry.text !== undefined) throw new Error(`line ${i + 1}: an "${mark}" without its "ja:"`);
      entry.text = rest;
      entries.push(entry);
    } else if (line.trim() && !line.startsWith('#')) throw new Error(`line ${i + 1} begins with none of @ ja: ${language}: #`);
  });
  return entries;
}

const entriesOf = (language, path) => {
  try {
    return readEntries(readFileSync(join(folderOf(language), `${path}.txt`), 'utf8'), language);
  } catch (error) {
    throw new Error(`${path}.txt in ${folderOf(language)}: ${error.message}`);
  }
};

const list = (folder, ending) => (existsSync(folder) ? readdirSync(folder, { recursive: true }) : [])
  .filter((name) => name.endsWith(ending))
  .map((name) => name.slice(0, -ending.length).split(sep).join('/'))
  .sort();

/** Every script that has a file, with its entries. */
export function readScripts(language) {
  const paths = ['adv', 'btl'].flatMap((folder) => list(join(folderOf(language), folder), '.txt').map((name) => `${folder}/${name}`));
  return new Map(paths.map((path) => [path, entriesOf(language, path)]));
}

const unfold = (text) => text.replaceAll('\\n', '\n');
const readWords = (language, name) => entriesOf(language, name).map(({ ja, text }) => [unfold(ja), typeset(unfold(text), language)]);

/** The evidence script with the translation in quotation marks, which `items.mjs` reads. Its names stand among the words. */
function translateItems(language, entries, words) {
  const script = readScript(ITEMS);
  // A line break ends the preceding statement before the evaluator can take a quoted description
  // as a string expression. The evidence reader ignores line breaks and starts a new row only at "/".
  const parts = entries.map(({ pos, ja, text }) => ({ pos, ja, text: `\n"${typeset(text, language)}"` }));
  for (const { 1: ja, index } of script.matchAll(/^\[n\d+\](.*?)<\/>/gm)) {
    parts.push({ pos: script.indexOf(ja, index), ja, text: `"${words[ja] ?? ja}"` });
  }
  let whole = script;
  for (const { pos, ja, text } of parts.sort((a, b) => b.pos - a.pos)) {
    if (!script.startsWith(ja, pos)) throw new Error(`${ITEMS}: there is no ${ja} at ${pos}`);
    whole = `${whole.slice(0, pos)}${text}${whole.slice(pos + ja.length)}`;
  }
  return whole;
}

/** The staff roll with every line of text translated. */
function translateRoll(words) {
  return readScript(ROLL).replace(/^([^<\n/][^\n]*?)[ \t\r]*$/gm, (line, ja) => words[ja.trim()] ?? line);
}

/** By folder: what the language has itself, and what it takes from the English. */
function listPictures(language) {
  const folders = {};
  const found = new Set();
  for (const one of new Set([language, LANGUAGES[0]])) {
    folders[one] = list(picturesOf(one), '.png').filter((path) => !found.has(path));
    for (const path of folders[one]) found.add(path);
  }
  return folders;
}

/** What `useTexts` takes, for one of the `LANGUAGES`. */
export function readTexts(language) {
  const messages = {};
  const words = Object.fromEntries(readWords(language, 'words'));
  let items = null;
  for (const [path, entries] of readScripts(language)) {
    if (path === ITEMS) {
      items = entries;
      continue;
    }
    for (const { pos, who, ja, text } of entries) {
      if (who === '[help]') words[ja] = typeset(text, language);
      else (messages[path] ??= {})[pos] = typeset(text, language);
    }
  }
  return {
    language,
    messages,
    words,
    items: items && translateItems(language, items, words),
    roll: translateRoll({ ...words, ...Object.fromEntries(readWords(language, 'roll')) }),
    pictures: listPictures(language),
  };
}
