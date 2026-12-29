// The front page: what its links lead to, and that everything on it is there in both languages.

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGES } from '../web/windows/help-pages.mjs';
import { FRESH } from '../site.mjs';
import { GAME } from './files.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const html = read('../web/front.html');
const css = read('../web/front.css');
const all = (text, pattern) => [...text.matchAll(pattern)].map(([, one]) => one);

const FOLDERS = {
  web: fileURLToPath(new URL('../web', import.meta.url)),
  tex: join(GAME, 'data/DATA01/d/tex'),
  en: fileURLToPath(new URL('../text/en/pictures', import.meta.url)),
};

/** Whether the file of an address of the server exists. */
function isThere(address) {
  const [, folder, ...rest] = address.split('/');
  return existsSync(join(FOLDERS[folder], ...rest));
}

test('each figure leads to a section, and Play to the game', () => {
  const nav = html.slice(html.indexOf('<nav'), html.indexOf('</nav>'));
  const links = all(nav, /href="#(\w+)"/g);
  assert.deepEqual(links, ['about', 'controls', 'downloads', 'more']);
  assert.deepEqual(all(html, /<section data-name="(\w+)"/g), links);
  for (const name of links) assert.match(html, new RegExp(`<h2 id="${name}-title" tabindex="-1">`), name);
  assert.match(html, /<a class="play" id="play" href="\/play"/);
  assert.ok(FRESH['/play']);
});

test('every text of it stands there in English and in Japanese', () => {
  const body = html.slice(html.indexOf('<body>'));
  const languages = all(body, /<\w+[^>]* lang="(\w+)"/g);
  assert.ok(languages.length > 30);
  languages.forEach((language, i) => assert.equal(language, i % 2 ? 'ja' : 'en', `text ${i}`));
  const japanese = /[぀-ヿ一-鿿]/;
  for (const [, tag, text] of body.matchAll(/<(\w+) lang="en">([^<]*)</g)) assert.doesNotMatch(text, japanese, tag);
  const items = (language) => body.split(`<div lang="${language}">`)[1].split('</div>')[0].match(/<(li|p|h3)\b/g);
  assert.deepEqual(items('ja'), items('en'));
});

test('its pictures and files are all there', () => {
  const files = [...all(html, /(?:src|href)="(\/(?:web|tex|en)\/[^"]+)"/g), ...all(css, /url\("([^"]+)"\)/g), '/tex/cg/997.png'];
  assert.ok(files.length >= 10);
  for (const file of files) assert.ok(isThere(file), file);
  for (const image of all(html, /(<img[^>]*>)/g)) assert.match(image, /width="\d+" height="\d+" alt="/);
});

test('the front page and the game have the same icons, in the sizes they name', () => {
  const iconsOf = (page) => all(page, /(<link rel="(?:icon|apple-touch-icon)"[^>]*>)/g);
  const icons = iconsOf(html);
  assert.deepEqual(iconsOf(read('../web/index.html')), icons);
  assert.equal(icons.length, 3);
  for (const icon of icons) {
    const [, name, size] = icon.match(/href="\/web\/icon\/(\w+-(\d+)\.png)"/);
    const png = readFileSync(join(FOLDERS.web, 'icon', name));
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [Number(size), Number(size)], name);
    assert.ok(!icon.includes('sizes') || icon.includes(`sizes="${size}x${size}"`), icon);
  }
});

test('the pages of the help with keys have what the table of the controls needs', () => {
  const pages = PAGES.filter(({ lines }) => lines.every(({ keys }) => keys));
  assert.equal(pages.length, 3);
  for (const { title, gloss, lines } of pages) {
    assert.ok(title && gloss);
    for (const line of lines) assert.ok(line.keys.length && line.label && line.gloss, line.gloss);
  }
});
