// The language of the game: which one it starts in, how that is kept, and the texts of the translations.

import { tellApp } from './app.mjs';
import { pickLanguage } from './first-language.mjs';
import { readJson } from './preloader.mjs';
import { PREFIX, write } from './storage.mjs';

/** Each has its word for the address: `?en`, `?es`, `?ja`. Without one the page opens as in first-language.mjs. */
export const LANGUAGES = ['en', 'es', 'ja'];
/** Each in its own words, so that everybody finds theirs. */
export const NAMES = { en: 'English', es: 'Español', ja: '日本語' };
/** Where the texts for `useTexts` are. The game itself is Japanese. */
const TEXTS = { en: '/english.json', es: '/spanish.json' };
/** What is kept is a yes or no for each: the storage takes only numbers. English is a no to both. */
const KEPT = { es: 'isSpanish', ja: 'isJapanese' };

/** What the page itself says while the game is on. In Japanese it is English. */
const PAGE_WORDS = {
  es: {
    'Now loading': 'Cargando',
    Loading: 'Cargando',
    Menu: 'Menú',
    Pause: 'Pausa',
    'Go on': 'Continuar',
    'Skip scene': 'Omitir escena',
    'Skip fight': 'Omitir combate',
    "This browser can't draw 3D, so this scene has no picture.": 'Este navegador no puede mostrar gráficos 3D, así que esta escena no tiene imagen.',
  },
};

const loaded = {};

/** A language in the address comes first, then what the player chose last, then what the browser is set to. */
export function firstLanguage() {
  let kept = null;
  try {
    kept = localStorage.getItem(`${PREFIX}.language`);
  } catch {
    // The browser keeps nothing.
  }
  return pickLanguage(location.search, kept, navigator.languages);
}

/** Whether a language has texts to load. */
export const hasTexts = (language) => Object.hasOwn(TEXTS, language);

/** The texts for `useTexts`, null for Japanese. Those of a language are loaded once. Throws if the server doesn't give them. */
export async function loadTexts(language, progress = () => {}) {
  if (!hasTexts(language)) return null;
  loaded[language] ??= await readJson(TEXTS[language], progress);
  return loaded[language];
}

/** What the address says after it: the same, but with this language. */
export function addressFor(language, search) {
  const others = search.replace(/^\?/, '').split('&').filter((one) => one && !LANGUAGES.includes(one.split('=')[0]));
  return `?${[...others, language].join('&')}`;
}

/**
 * Stays with a language that the player has chosen. It goes into the address, too: one that says something else would win
 * over the choice, and so it holds even where the browser keeps nothing.
 */
export function keepLanguage(language) {
  write('language', Object.fromEntries(Object.entries(KEPT).map(([one, name]) => [name, Number(one === language)])));
  const { pathname, search, hash } = location;
  const wanted = addressFor(language, search);
  if (wanted !== search) history.replaceState(history.state, '', pathname + wanted + hash);
  tellApp(language);
}

/** Puts a word of the page into an element, in the language or in English. */
export function writeInPage(node, english, language) {
  const text = PAGE_WORDS[language]?.[english];
  if (node.textContent === (text ?? english)) return;
  node.textContent = text ?? english;
  node.lang = text ? language : 'en';
}
