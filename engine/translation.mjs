// The game in other languages than its own. The scripts, what they compare and what a save holds stay Japanese in all of
// them. A translation comes in only where something is shown: lines of the story by their place in the script, everything
// else by its words.
//
// The page gives the texts to `useTexts` before it makes the game, or while it runs, see `Game.changeLanguage`. Without
// them all stays Japanese.

import { readMessage } from './source.mjs';

let book = null;

/**
 * `language`: 'en', which is also what texts without it are, or 'es'.
 * `messages`: by script, then by the place of the first letter after 「, or of the command that shows a subtitle or a radio line.
 * `words`: all other texts, by the Japanese ones.
 * `items` and `roll`: those two scripts in the language.
 * `pictures`: which ones have words that can be read, like `tex/cg/804`, by the folder of the language that they are in.
 * Those that a language doesn't have itself are the English ones.
 * Null goes back to Japanese.
 */
export function useTexts(texts) {
  book = texts;
}

/** Whether it isn't the original's own language. All others have Latin letters, and share the places and sizes of the texts. */
export const isTranslated = () => book !== null;

/** 'en', 'es' or 'ja', for the attribute of an element that shows the game's own words. */
export const language = () => (book ? book.language ?? 'en' : 'ja');

/** The script of the evidence or of the staff roll in the language of the page. `name` is `items` or `roll`. */
export const scriptOf = (name, japanese) => book?.[name] ?? japanese;

/** The replacement, or null to use the original file or the pixels inside a model. */
export function translatedPicture(path) {
  const [folder] = Object.entries(book?.pictures ?? {}).find(([, paths]) => paths.includes(path)) ?? [];
  return folder ? `/${folder}/${path}.png` : null;
}

/** Where the server has a picture, such as `tex/cg/804` or `win/006`. */
export const pictureAddress = (path) => translatedPicture(path) ?? `/${path}.png`;

/** ＦＩＬＥ　０７ becomes FILE 07. */
const narrow = (text) => text.replace(/[\uff01-\uff5e\u3000]/g, (char) => (
  char === '\u3000' ? ' ' : String.fromCharCode(char.charCodeAt(0) - 0xfee0)));

/** What to show for a text of the game. In a translation a text that has none comes back as it is, in narrow letters. */
export function t(text) {
  if (!book || !text) return text;
  return (Object.hasOwn(book.words, text) && book.words[text]) || narrow(text);
}

/** A text with a gap for a `word`, which may be a wide one: ＊のデータ. */
export const fill = (text, word) => t(text).replace('＊', book ? narrow(word) : word);

/** What the line that stands at `pos` of a script is in the translation, or undefined. */
export const messageAt = (script, pos) => book?.messages[script]?.[pos];

/** The same line in the language of the page. `script` is a `Script`. */
export const sayingAt = (script, pos) => messageAt(script.name, pos) ?? readMessage(script.text, pos).ja;

/** What a command shows, `japanese` in the script, in the language of the page. `place`: `{ script, pos }` of the command. */
export const textAt = (place, japanese) => (place && messageAt(place.script, place.pos)) ?? japanese;

/** Who said what, in one line. */
export const quoteOf = (speaker, text) => (book ? `${t(speaker)}: ${text}` : `${speaker}「${text}」`);
