// The words of the menus that are text instead of pictures: where they stand, and that they fit in every language.

import assert from 'node:assert/strict';
import test, { after } from 'node:test';

import { BOLD_ADVANCES } from '../engine/latin.mjs';
import { t, useTexts } from '../engine/translation.mjs';
import { labelWidth, labelsOf } from '../engine/window-labels.mjs';
import { Window } from '../engine/windows.mjs';
import { readTexts } from '../text/texts.mjs';
import { createAssets } from './assets.mjs';

const assets = createAssets();
const english = readTexts('en');
after(() => useTexts(null));

const WINDOWS = Array.from({ length: 60 }, (_, i) => i + 1);
const spanish = readTexts('es');
const LANGUAGES = [['Japanese', null], ['English', english], ['Spanish', spanish]];
const TRANSLATIONS = LANGUAGES.slice(1);

function opened(n) {
  const window = new Window(n, assets, { instant: true }).open();
  window.update();
  return window;
}

/** Where the letters of a label are: `[left, top, right, bottom]`. */
function inkOf(window, label) {
  const { x, y, scaleX } = window.labelPlace(label);
  const width = labelWidth(label) * scaleX;
  const left = label.align === 'left' ? x : x - width / 2;
  return [left, y - label.size * 0.35, left + width, y + label.size * 0.35];
}

const isInside = ([left, top, right, bottom], box) => left >= box[0] && top >= box[1] && right <= box[2] && bottom <= box[3];
const overlap = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

for (const [language, texts] of LANGUAGES) {
  test(`${language} labels are at their full size, inside of the part that they belong to`, () => {
    useTexts(texts);
    for (const n of WINDOWS) {
      const window = opened(n);
      for (const label of labelsOf(n)) {
        const what = `${t(label.word)} in window ${n}`;
        const { scaleX, scaleY } = window.labelPlace(label);
        assert.ok(Math.abs(scaleX - 1) < 0.01 && Math.abs(scaleY - 1) < 0.01, `${what} is ${scaleX} wide, ${scaleY} high`);
        assert.ok(isInside(inkOf(window, label), window.restBox(label.node)), `${what} leaves its box, or can't be clicked there`);
      }
    }
  });

  test(`${language} labels don't run into each other`, () => {
    useTexts(texts);
    for (const n of WINDOWS) {
      const window = opened(n);
      const labels = labelsOf(n);
      labels.forEach((label, i) => {
        for (const other of labels.slice(i + 1)) {
          if (label.style === 'panel' && other.style === 'panel') continue; // one of them is shown
          assert.ok(!overlap(inkOf(window, label), inkOf(window, other)), `${t(label.word)} and ${t(other.word)} in window ${n}`);
        }
      });
    }
  });
}

for (const [language, texts] of TRANSLATIONS) {
  test(`every label is in ${language}, in letters whose width is known`, () => {
    useTexts(texts);
    for (const { word } of WINDOWS.flatMap(labelsOf)) {
      for (const letter of t(word)) assert.ok(BOLD_ADVANCES.has(letter), `${letter} of ${t(word)}`);
    }
  });

  test(`the ${language} words of an option fill their row from edge to edge, with equal gaps`, () => {
    useTexts(texts);
    const window = opened(28);
    const rows = [[107, 6], [113, 6], [119, 3]].map(([first, count]) => (
      labelsOf(28).filter(({ node }) => node >= first && node < first + count).map((label) => inkOf(window, label))));
    for (const row of rows) {
      assert.ok(Math.abs(row[0][0] - rows[0][0][0]) < 1 && Math.abs(row.at(-1)[2] - rows[0].at(-1)[2]) < 1);
      const gaps = row.slice(1).map((ink, i) => ink[0] - row[i][2]);
      assert.ok(gaps[0] > 8 && Math.max(...gaps) - Math.min(...gaps) < 1, gaps.join(' '));
    }
    assert.equal(new Set(labelsOf(28).filter(({ style }) => style === 'value').map(({ size }) => size)).size, 1);
  });
}

test('only a picture with nothing but the word makes way for its label', () => {
  useTexts(null);
  const wordsOf = (n) => opened(n).meshes.filter(({ isWord }) => isWord).length;
  assert.deepEqual([21, 24, 45, 56, 58].map(wordsOf), [0, 0, 0, 0, 0]);
  assert.deepEqual([15, 35, 41, 43].map(wordsOf), [4, 1, 2, 5]); // 35: the buttons of the original, which are our keys here
});

test('a label is lit with its node, and fades and goes with it', () => {
  useTexts(english);
  const window = opened(41);
  const [yes, no] = window.labels;
  window.lit = new Set([yes.node]);
  assert.deepEqual([yes, no].map((label) => window.labelPlace(label).isLit), [true, false]);
  window.hiddenNodes.add(no.node);
  assert.equal(window.labelPlace(no), null);
  assert.equal(window.labelPlace(yes).alpha, window.node(yes.node).alpha);
});
