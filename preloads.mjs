// Tells the browser in the head of the page what the game needs at its start: all its program files, and what they read
// first. So it asks for everything at once, and not for one file after the other as it comes upon their names.

import { readFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

import { pickLanguage } from './web/first-language.mjs';
import { PREFIX } from './web/storage.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const START = ['/web/main.mjs', '/web/game.mjs'];
const DATA = ['/scripts.json', '/extras.json', '/3d.json'];
/** `from './x.mjs'` and `import './x.mjs'`. */
const IMPORTS = /\b(?:from|import)\s*(['"])(\.{1,2}\/[^'"]+)\1/g;

/** The addresses of all program files that the page comes upon, the first ones first: what starts it, and the game. */
export function pageModules() {
  const found = new Set(START);
  for (const address of found) { // it grows meanwhile
    for (const [, , name] of readFileSync(join(HERE, address), 'utf8').matchAll(IMPORTS)) found.add(posix.join(posix.dirname(address), name));
  }
  return [...found];
}

/** Stands before the styles, or it would wait for them. `then`: what to do with `language`. */
const withLanguage = (html, then) => html.replace(/(?=  <link rel="stylesheet")/, () => `  <script>{
    let kept = null;
    try { kept = localStorage.getItem('${PREFIX}.language'); } catch {}
    const language = (${pickLanguage})(location.search, kept, navigator.languages);
    ${then}
  }</script>\n`);

/** The front page, which shows its texts in the right language from the first moment on. */
export const frontPage = (html) => withLanguage(html, 'document.documentElement.lang = language;');

const LOAD_TEXTS = `const href = { en: '/english.json', es: '/spanish.json' }[language];
    if (href) document.head.append(Object.assign(document.createElement('link'), { rel: 'preload', as: 'fetch', crossOrigin: 'anonymous', href }));`;

/** The page of the game with all that in its head. It asks for the texts of its language, and in Japanese it needs none. */
export function withPreloads(page) {
  const html = withLanguage(page, LOAD_TEXTS);
  const links = [
    ...DATA.map((address) => `<link rel="preload" as="fetch" crossorigin href="${address}">`),
    ...pageModules().map((address) => `<link rel="modulepreload" href="${address}">`),
  ];
  return html.replace('</head>', () => `${links.map((link) => `  ${link}\n`).join('')}</head>`);
}
