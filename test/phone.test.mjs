// How the page of a phone lies, and that none of its buttons is in the picture, where they would cover it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const classes = new Set();
globalThis.document = {
  documentElement: { classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)) } },
};
const media = {
  '(pointer: coarse)': Object.assign(new EventTarget(), { matches: false }),
  '(orientation: portrait)': Object.assign(new EventTarget(), { matches: false }),
};
globalThis.matchMedia = (query) => media[query];
const { followScreen, layDown } = await import('../web/phone.mjs');

/** The classes of the page on a screen of this size. */
function classesOn({ width, height, isTouch = true }) {
  globalThis.screen = { width, height };
  media['(pointer: coarse)'].matches = isTouch;
  media['(orientation: portrait)'].matches = height > width;
  media['(orientation: portrait)'].dispatchEvent(new Event('change'));
  return [...classes].sort().join(' ');
}

test('a phone lies whichever way it is held, and the page knows that it is one', () => {
  followScreen();
  layDown(true);
  assert.equal(classesOn({ width: 390, height: 844 }), 'lying phone turned');
  assert.equal(classesOn({ width: 844, height: 390 }), 'lying phone');
  assert.equal(classesOn({ width: 768, height: 1024 }), '');
  assert.equal(classesOn({ width: 1440, height: 900, isTouch: false }), 'lying');
  layDown(false); // with the plain menus
  assert.equal(classesOn({ width: 390, height: 844 }), 'phone');
});

test('the menu, pause and skip buttons are not in the picture', () => {
  const html = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  const from = html.indexOf('<div class="screen"');
  let depth = 0;
  let end = from;
  for (const { 0: tag, index } of html.slice(from).matchAll(/<div\b|<\/div>/g)) {
    depth += tag === '</div>' ? -1 : 1;
    end = from + index;
    if (!depth) break;
  }
  const picture = html.slice(from, end);
  assert.match(picture, /id="hotspots"/);
  for (const id of ['open-pause', 'pause-fight', 'skip-scene']) {
    assert.ok(html.includes(`id="${id}"`), id);
    assert.ok(!picture.includes(`id="${id}"`), id);
  }
});
