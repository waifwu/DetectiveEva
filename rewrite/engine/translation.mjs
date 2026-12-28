// The game in English. The scripts, what they compare and what a save holds stay Japanese in either language. The English
// comes in only where something is shown: lines of the story by their place in the script, everything else by its words.
//
// The page gives the texts to `useEnglish` before it makes the game, or while it runs, see `Game.changeLanguage`. Without
// them all stays Japanese.

import { readMessage } from './source.mjs';

let book = null;

/**
 * `messages`: by script, then by the place of the first letter after 「, or of the command that shows a subtitle or a radio line.
 * `words`: all other texts, by the Japanese ones.
 * `items` and `roll`: those two scripts in English. `pictures`: which ones there are in English, like `tex/cg/804`.
 * Null goes back to Japanese.
 */
export function useEnglish(texts) {
  book = texts;
}

export const isEnglish = () => book !== null;

/** 'en' or 'ja', for the attribute of an element that shows the game's own words. */
export const language = () => (book ? 'en' : 'ja');

/** The script of the evidence or of the staff roll in the language of the page. `name` is `items` or `roll`. */
export const scriptOf = (name, japanese) => book?.[name] ?? japanese;

/** The replacement, or null to use the original file or the pixels inside a model. */
export const englishPicture = (path) => book?.pictures?.includes(path) ? `/en/${path}.png` : null;

/** Where the server has a picture, such as `tex/cg/804` or `win/006`. */
export const pictureAddress = (path) => englishPicture(path) ?? `/${path}.png`;

/** ＦＩＬＥ　０７ becomes FILE 07. */
const narrow = (text) => text.replace(/[\uff01-\uff5e\u3000]/g, (char) => (
  char === '\u3000' ? ' ' : String.fromCharCode(char.charCodeAt(0) - 0xfee0)));

/** What to show for a text of the game. In English mode text that is English already comes back as it is. */
export function t(text) {
  if (!book || !text) return text;
  return (Object.hasOwn(book.words, text) && book.words[text]) || narrow(text);
}

/** A text with a gap for a `word`, which may be a wide one: ＊のデータ. */
export const fill = (text, word) => t(text).replace('＊', book ? narrow(word) : word);

/** The English of the line that stands at `pos` of a script, or undefined. */
export const messageAt = (script, pos) => book?.messages[script]?.[pos];

/** The same line in the language of the page. `script` is a `Script`. */
export const sayingAt = (script, pos) => messageAt(script.name, pos) ?? readMessage(script.text, pos).ja;

/** What a command shows, `japanese` in the script, in the language of the page. `place`: `{ script, pos }` of the command. */
export const textAt = (place, japanese) => (place && messageAt(place.script, place.pos)) ?? japanese;

/** Who said what, in one line. */
export const quoteOf = (speaker, text) => (book ? `${t(speaker)}: ${text}` : `${speaker}「${text}」`);
