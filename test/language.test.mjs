// Which language the pages open in, and how the player's choice is kept.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';
import vm from 'node:vm';

import { frontPage, withPreloads } from '../preloads.mjs';
import { pickLanguage } from '../web/first-language.mjs';
import { LANGUAGES, addressFor, firstLanguage, keepLanguage } from '../web/language.mjs';

const KEY = 'detective-evangelion.language';
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const pages = { front: frontPage(read('../web/front.html')), play: withPreloads(read('../web/index.html')) };

/** What a browser has: its address, its storage (null: it allows none) and its languages. */
function openBrowser({ search = '', kept, languages = ['en-US'], refuses = false }) {
  const items = new Map(kept === undefined ? [] : [[KEY, kept]]);
  const refuse = () => { throw new Error('not allowed'); };
  const shown = { search };
  const parts = {
    location: { pathname: '/play', hash: '', get search() { return shown.search; } },
    history: { state: null, replaceState: (state, title, address) => { shown.search = new URL(address, 'http://a').search; } },
    localStorage: refuses ? { getItem: refuse, setItem: refuse } : { getItem: (key) => items.get(key) ?? null, setItem: (key, text) => items.set(key, text) },
    navigator: { languages },
  };
  for (const [name, value] of Object.entries(parts)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  return { parts, shown, items };
}

/** What the script in the head of a page does in that browser. */
function runHead(page, parts) {
  const links = [];
  const document = { documentElement: { lang: 'en' }, head: { append: ({ href }) => links.push(href) }, createElement: () => ({}) };
  const [, script] = /<script>([^]*?)<\/script>/.exec(page);
  vm.runInNewContext(script, { ...parts, URLSearchParams, document });
  return { lang: document.documentElement.lang, links };
}

const CASES = [
  // The browser's own, the best one first
  [{ languages: ['es-MX', 'en-US'] }, 'es'],
  [{ languages: ['es-419'] }, 'es'],
  [{ languages: ['ja'] }, 'ja'],
  [{ languages: ['ja-JP', 'en'] }, 'ja'],
  [{ languages: ['en-GB', 'es'] }, 'en'],
  [{ languages: ['fr-FR', 'de', 'ES-ar', 'en'] }, 'es'],
  [{ languages: ['fr-FR', 'pt-BR'] }, 'en'],
  [{ languages: [] }, 'en'],
  [{ languages: undefined }, 'en'],
  // The player's choice stands over it, English as well
  [{ languages: ['es'], kept: '{"isSpanish":0,"isJapanese":0}' }, 'en'],
  [{ languages: ['es'], kept: '{"isSpanish":0,"isJapanese":1}' }, 'ja'],
  [{ languages: ['ja'], kept: '{"isSpanish":1,"isJapanese":0}' }, 'es'],
  [{ languages: ['ja'], kept: '{"isJapanese":0}' }, 'en'], // from before there was Spanish
  [{ languages: ['ja'], kept: 'null' }, 'ja'],
  [{ languages: ['ja'], kept: 'nonsense' }, 'ja'],
  [{ languages: ['ja'], refuses: true }, 'ja'],
  // And the address over both
  [{ languages: ['es'], search: '?en' }, 'en'],
  [{ languages: ['es'], search: '?plain&ja', kept: '{"isSpanish":1,"isJapanese":0}' }, 'ja'],
  [{ languages: ['en'], search: '?es' }, 'es'],
  [{ languages: ['es'], search: '?plain' }, 'es'],
];

afterEach(() => { for (const name of ['location', 'history', 'localStorage', 'navigator']) delete globalThis[name]; });

test('the pages open in the language of the address, of the last choice, or of the browser', () => {
  for (const [browser, wanted] of CASES) {
    const what = JSON.stringify(browser);
    const { parts, shown } = openBrowser(browser);
    assert.equal(firstLanguage(), wanted, what);
    assert.equal(shown.search, browser.search ?? '', 'an address without a language stays so, for whoever gets the link');
    // The scripts in the heads come to the same, and load the right texts ahead.
    assert.equal(runHead(pages.front, parts).lang, wanted, what);
    assert.deepEqual(runHead(pages.play, parts).links, { en: ['/english.json'], es: ['/spanish.json'], ja: [] }[wanted], what);
  }
});

test('a choice holds, whatever the browser is set to', () => {
  for (const languages of [['es'], ['ja'], ['en']]) {
    for (const refuses of [false, true]) {
      const { shown } = openBrowser({ languages, refuses, search: '?plain&es' });
      for (const language of [...LANGUAGES, ...LANGUAGES]) {
        keepLanguage(language);
        assert.equal(firstLanguage(), language);
        assert.equal(shown.search, `?plain&${language}`);
        if (refuses) continue;
        shown.search = ''; // opened anew
        assert.equal(firstLanguage(), language);
        shown.search = `?plain&${language}`;
      }
    }
  }
});

test('the address has one word for the language, and keeps the others', () => {
  assert.equal(addressFor('en', ''), '?en');
  assert.equal(addressFor('es', '?en'), '?es');
  assert.equal(addressFor('ja', '?es&plain&en='), '?plain&ja');
});

test('Back and Forward restore the front page, Play link and language switches together', async (t) => {
  const { shown, items } = openBrowser({ search: '?all&es' });
  const events = new EventTarget();
  const switches = LANGUAGES.map((lang) => Object.assign(new EventTarget(), { lang, focus() {} }));
  const nodes = { art: {}, play: {}, keys: { append() {} } };
  globalThis.document = {
    documentElement: {},
    getElementById: (id) => nodes[id],
    createElement: () => ({ setAttribute() {}, append() {} }),
    querySelector: () => new EventTarget(),
    querySelectorAll: (selector) => selector === '.switches a' ? switches : [],
  };
  globalThis.addEventListener = events.addEventListener.bind(events);
  globalThis.matchMedia = () => ({ matches: true });
  t.after(() => { delete globalThis.document; delete globalThis.addEventListener; delete globalThis.matchMedia; });
  await import('../web/front.mjs');
  const view = () => [document.documentElement.lang, nodes.play.href, switches.find((one) => one.hidden).lang];
  const spanish = ['es', '/play?all&es', 'es'];
  const english = ['en', '/play?all&en', 'en'];
  assert.deepEqual(view(), spanish);
  switches[0].dispatchEvent(new Event('click', { cancelable: true }));
  assert.deepEqual(view(), english);
  const saved = items.get(KEY);
  for (const [search, expected] of [['?all&es', spanish], ['?all&en', english]]) {
    shown.search = search;
    events.dispatchEvent(new Event('popstate'));
    assert.deepEqual(view(), expected);
    assert.equal(items.get(KEY), saved, 'navigation does not change the saved preference');
  }
});

test('the script in the head stands before the styles, and needs nothing from outside', () => {
  for (const page of Object.values(pages)) {
    assert.ok(page.indexOf('<script>') > 0 && page.indexOf('<script>') < page.indexOf('<link rel="stylesheet"'));
    assert.equal(page.split('<script>').length, 2);
  }
  assert.equal(new Function(`return (${pickLanguage})('', null, ['ja'])`)(), 'ja');
});
