// Tells the browser in the head of the page what the game needs at its start: all its program files, and what they read
// first. So it asks for everything at once, and not for one file after the other as it comes upon their names.

import { readFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const START = ['/web/main.mjs', '/web/game.mjs'];
const DATA = ['/scripts.json', '/extras.json', '/3d.json'];
const ENGLISH = '/english.json';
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

/** The page with all that in its head. In Japanese it doesn't need the English texts. */
export function withPreloads(html, { isEnglish = true } = {}) {
  const data = isEnglish ? [ENGLISH, ...DATA] : DATA;
  const links = [
    ...data.map((address) => `<link rel="preload" as="fetch" crossorigin href="${address}">`),
    ...pageModules().map((address) => `<link rel="modulepreload" href="${address}">`),
  ];
  return html.replace('</head>', () => `${links.map((link) => `  ${link}\n`).join('')}</head>`);
}
