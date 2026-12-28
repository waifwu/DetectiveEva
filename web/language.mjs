// The language of the game: which one it starts in, how that is kept, and the English texts.

import { readJson } from './preloader.mjs';
import { read, write } from './storage.mjs';

const JAPANESE = 'ja'; // in the address, and as the name of the language. The other one is 'en'

let english = null;

/** `?ja` in the address comes first, then what the player chose last. Without either it is English. */
export function firstLanguage() {
  const isJapanese = new URLSearchParams(location.search).has(JAPANESE) || read('language', { isJapanese: 0 }).isJapanese;
  return isJapanese ? JAPANESE : 'en';
}

/** The texts for `useEnglish`. They are loaded once. Throws if the server doesn't give them. */
export async function loadEnglish(progress = () => {}) {
  english ??= await readJson('/english.json', progress);
  return english;
}

/** What the address says after it: the same, with or without `ja`. */
export function addressFor(language, search) {
  const others = search.replace(/^\?/, '').split('&').filter((one) => one && one.split('=')[0] !== JAPANESE);
  const all = language === JAPANESE ? [...others, JAPANESE] : others;
  return all.length ? `?${all.join('&')}` : '';
}

/**
 * Stays with a language that the player has chosen. It goes into the address, too: the server loads the English ahead for
 * every page without `?ja`, and an address that says something else would win over the choice.
 */
export function keepLanguage(language) {
  write('language', { isJapanese: Number(language === JAPANESE) });
  showLanguage(language);
}

/** Only in the address. */
export function showLanguage(language) {
  const { pathname, search, hash } = location;
  const wanted = addressFor(language, search);
  if (wanted !== search) history.replaceState(history.state, '', pathname + wanted + hash);
}
