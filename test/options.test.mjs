// The settings, how they are kept, and the two pages that change them.
// Run with: node --test test/
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { language, useTexts } from '../engine/translation.mjs';
import { applySettings, levelsOf, readSettings, writeSettings } from '../web/settings.mjs';
import { Frame } from '../web/windows/frame.mjs';
import { DisplayPage, VolumePage } from '../web/windows/options.mjs';
import { SampleText } from '../web/windows/sample-text.mjs';
import { makeDesk } from './bare-desk.mjs';
import { audioFile } from './files.mjs';

const KEY = 'detective-evangelion.settings';
const USUAL = {
  storyVoice: 9, storyMusic: 5, storyEffects: 2, fightVoice: 9, fightMusic: 5, fightEffects: 5, textSpeed: 2, autoPause: 2, skip: 2,
};

/** Puts these settings into a stand-in for the browser's storage. */
function store(settings) {
  const items = new Map(settings ? [[KEY, JSON.stringify(settings)]] : []);
  globalThis.localStorage = { getItem: (key) => items.get(key) ?? null, setItem: (key, text) => items.set(key, text) };
  return items;
}

test('the settings start as in a new game, and come back as they were kept', () => {
  store();
  assert.deepEqual(readSettings(), USUAL);
  const other = { ...USUAL, storyMusic: 0, fightVoice: 3, textSpeed: 5, skip: 0 };
  writeSettings(other);
  assert.deepEqual(readSettings(), other);
});

test('the three volumes from before count for the story and for the fights', () => {
  const items = store({ music: 0.55, voice: 1, effects: 0, textSpeed: 4, autoPause: 1, skip: 1 });
  const settings = readSettings();
  assert.deepEqual(settings, {
    storyVoice: 9, storyMusic: 5, storyEffects: 0, fightVoice: 9, fightMusic: 5, fightEffects: 0, textSpeed: 4, autoPause: 1, skip: 1,
  });
  writeSettings({ ...settings, storyMusic: 7 });
  assert.equal(JSON.parse(items.get(KEY)).music, undefined);
  assert.deepEqual([readSettings().storyMusic, readSettings().fightMusic], [7, 5]);
});

test('settings that make no sense fall back to the usual ones, each by itself', () => {
  store({ storyVoice: 10, storyMusic: -1, storyEffects: 2.5, fightVoice: '4', fightMusic: 8, textSpeed: 6, autoPause: 5, skip: 3 });
  assert.deepEqual(readSettings(), { ...USUAL, fightMusic: 8, autoPause: 5 });
  store({ music: 40, voice: null, effects: -2 });
  assert.deepEqual(readSettings(), USUAL);
});

test('volumes are ninths, and the story has its own', () => {
  const settings = { ...USUAL, storyVoice: 3, storyMusic: 0, storyEffects: 9, fightMusic: 6 };
  assert.deepEqual(levelsOf(settings), { voice: 3 / 9, music: 0, effects: 1 });
  assert.deepEqual(levelsOf(settings, 'fight'), { voice: 1, music: 6 / 9, effects: 5 / 9 });
});

test('the game follows the settings', () => {
  const numbers = new Map();
  const log = [];
  const story = { variables: { setNumber: (n, value) => numbers.set(n, value) }, skipOnlyRead: false, stopSkip: () => log.push('stop') };
  const levels = {};
  const sound = { setLevel: (group, level) => { levels[group] = level; } };
  applySettings({ ...USUAL, textSpeed: 4, autoPause: 1, skip: 1 }, { story, sound });
  assert.deepEqual([numbers.get(21), numbers.get(22), story.skipOnlyRead, log], [4, 1, true, []]);
  assert.deepEqual(levels, levelsOf(USUAL));
  applySettings({ ...USUAL, skip: 0 }, { story, sound: null });
  assert.deepEqual([story.skipOnlyRead, log], [false, ['stop']]);
  applySettings(USUAL, { story: null, sound: null });
});

// The pages

/** The options as from the title, with the cursor in one of the pages. `log` has what the sound was asked for. */
async function openOptions({ start = 0, isCalm, hasFullScreen = false, ...changes } = {}) {
  const page = await makeDesk({ isCalm });
  const log = [];
  const levels = levelsOf(USUAL);
  const sound = {
    sample: (group, what) => log.push([group, what]),
    endSamples: () => log.push('end'),
    setLevel: (group, level) => { levels[group] = level; },
  };
  const fullScreen = { isPossible: hasFullScreen, isOn: false, asked: [], set: (on) => fullScreen.asked.push(on) };
  const game = {
    sound,
    fullScreen,
    languages: [],
    canChange: true, // as if the server gave the English
    async changeLanguage(name) {
      game.languages.push(name);
      if (!game.canChange) return false;
      await null; // as the real one, which waits for the key press to be over
      useTexts(name === 'ja' ? null : { language: name, words: {}, messages: {} });
      page.desk.reopen();
      return true;
    },
    settings: { ...USUAL, ...changes },
    changeSettings(more) {
      Object.assign(game.settings, more);
      applySettings(game.settings, { story: null, sound });
    },
  };
  const pages = [new VolumePage({ game }), new DisplayPage({ game })];
  const frame = page.desk.open(new Frame({ name: 'Options', pages, start, inside: true }));
  page.run(60);
  return Object.assign(page, { game, log, levels, frame, inPage: pages[start] });
}

const ROWS = ['Voices in the story', 'Music in the story', 'Effects in the story', 'Voices in fights', 'Music in fights', 'Effects in fights'];
const lit = (window) => [...window.lit].sort((a, b) => a - b);
/** Those of the row for the language, which has no nodes. */
const ownLabels = (window) => window.labels.slice(-4).map(({ word, lit: isLit }) => [word, isLit]);
const middleOf = (page, label) => {
  const [, top, , bottom] = page.groups.flatMap(({ items }) => items).find((item) => item.label === label).box;
  return (top + bottom) / 2;
};
const settle = () => new Promise((resolve) => { setImmediate(resolve); });
/** Whether the page or its tab has the cursor. */
const where = ({ desk, frame }) => (desk.active === frame ? 'tabs' : 'page');

test('up and down go through the volumes, left and right change them, up to both ends', async () => {
  const page = await openOptions({ storyVoice: 8 });
  const { settings } = page.game;
  const [words, bars] = page.inPage.windows;
  assert.deepEqual([page.caption, lit(words)], [ROWS[0], [102]]);
  assert.equal(lit(bars).filter((node) => node < 110).length, 9); // the bar of 0 is lit, too

  page.tap('right', 'right', 'right');
  assert.deepEqual([settings.storyVoice, page.levels.voice, page.takeSounds()], [9, 1, [77]]);
  assert.equal(lit(bars).filter((node) => node < 110).length, 10);
  page.tap('down', 'left', 'left', 'left', 'left', 'left', 'left', 'left');
  assert.deepEqual([settings.storyMusic, page.levels.music, page.takeSounds().length], [0, 0, 6]);
  assert.deepEqual([lit(words), lit(bars).filter((node) => node >= 110 && node < 120)], [[103], [110]]);
  page.tap('up', 'up');
  assert.deepEqual([page.caption, lit(words)], [ROWS[5], [107]]);
});

test('each volume is a slider for the mouse, with its steps on the bars', async () => {
  const page = await openOptions();
  const sliders = ROWS.map((name) => page.spots().get(name));
  assert.deepEqual(sliders.map(({ range: { value } }) => value), [9, 5, 2, 9, 5, 5]);
  const [, bars] = page.inPage.windows;
  sliders.forEach(({ box: [left, top, right, bottom], range: { min, max } }, row) => {
    const step = (right - left) / (max - min + 1);
    for (let value = 0; value <= 9; value += 1) {
      const [barLeft, barTop, barRight, barBottom] = bars.restBox(100 + 10 * row + value).map(Math.round);
      const [from, to] = [left + value * step, left + (value + 1) * step];
      assert.ok(from < barLeft && barRight < to && top < barTop + 1 && barBottom - 1 < bottom, `bar ${value} of row ${row}`);
    }
  });
  page.slide(ROWS[4], 8);
  assert.deepEqual([page.game.settings.fightMusic, page.caption, page.takeSounds()], [8, ROWS[4], [77]]);
  assert.equal(page.spots().get(ROWS[4]).range.value, 8);
  page.slide(ROWS[4], 8);
  assert.deepEqual(page.takeSounds(), []);
});

test('the note of a row plays a sample at its volume, until the page is left', async () => {
  const page = await openOptions({ fightVoice: 3, fightMusic: 9 });
  page.click('Listen: voices in fights');
  assert.deepEqual([page.log[0][0], page.levels.voice, page.levels.music], ['voice', 3 / 9, 5 / 9]);
  page.click('Listen: music in fights');
  assert.deepEqual([page.log[1], page.levels], [['music', 18], { voice: 3 / 9, music: 1, effects: 2 / 9 }]);
  assert.deepEqual([page.caption, lit(page.inPage.windows[0])], [ROWS[4], [106]]);

  page.slide(ROWS[5], 0); // the samples of the others keep their volume
  assert.deepEqual(page.levels, { voice: 3 / 9, music: 1, effects: 0 });
  page.tap('cancel', 'right');
  assert.equal(page.log[2], 'end');
  assert.deepEqual(page.levels, levelsOf(page.game.settings));
});

test('a note takes the cursor to its row, however often one comes back to it', async () => {
  const page = await openOptions();
  page.tap('down');
  for (let i = 0; i < 2; i += 1) {
    page.point('Listen: voices in the story');
    assert.deepEqual([page.caption, lit(page.inPage.windows[0])], ['Listen: voices in the story', [102]]);
    page.leave('Listen: voices in the story');
    assert.equal(page.caption, ROWS[0]);
    page.tap('down');
    assert.equal(page.caption, ROWS[1]);
  }
  assert.deepEqual(page.log, []);
});

test('every sample is on the disc', async () => {
  const page = await openOptions();
  const { random } = Math;
  for (let i = 0; i < 11; i += 1) {
    Math.random = () => i / 11;
    for (const name of ROWS) page.click(`Listen: ${name.toLowerCase()}`);
  }
  Math.random = random;
  const samples = new Map(page.log.map((sample) => [sample.join(' '), sample]));
  assert.equal(samples.size, 11 + 1 + 1 + 6 + 1 + 3);
  for (const [group, what] of samples.values()) {
    assert.ok(existsSync(audioFile[{ voice: 'voice', music: 'music', effects: 'effect' }[group]](what)), `${group} ${what}`);
  }
});

test('confirm and cancel both lead back to the tabs, with the same sound', async () => {
  for (const start of [0, 1]) {
    for (const key of ['confirm', 'cancel']) {
      const page = await openOptions({ start });
      page.tap(key);
      assert.deepEqual([where(page), page.takeSounds(), page.inPage.isOpen], ['tabs', [78], true]);
      page.tap('confirm');
      assert.equal(where(page), 'page');
    }
  }
});

test('nothing but the values is lit while the cursor is on the tabs', async () => {
  const page = await openOptions({ start: 1 });
  const [words] = page.inPage.windows;
  assert.deepEqual(lit(words), [109, 115, 121]); // the first row is for the language, and has labels of its own
  assert.deepEqual(ownLabels(words), [['言語', true], ['English', false], ['Español', false], ['日本語', true]]);
  page.tap('down');
  assert.deepEqual(lit(words), [101, 109, 115, 121]);
  assert.deepEqual(ownLabels(words), [['言語', false], ['English', false], ['Español', false], ['日本語', true]]);
  page.tap('cancel');
  assert.deepEqual(lit(words), [109, 115, 121]);
  page.click('Skip: off'); // the mouse reaches the page from there
  assert.deepEqual([where(page), lit(words), page.game.settings.skip], ['page', [103, 109, 115, 119], 0]);
});

test('the values of a row go round, and a click takes one directly', async () => {
  const page = await openOptions({ start: 1, textSpeed: 5 });
  const { settings } = page.game;
  page.tap('down');
  page.takeSounds();
  assert.equal(page.caption, 'Text speed: at once');
  page.tap('right');
  assert.deepEqual([settings.textSpeed, page.caption, page.takeSounds()], [0, 'Text speed: slow', [77]]);
  page.tap('left', 'up', 'up', 'right');
  assert.deepEqual([settings.textSpeed, settings.skip, page.caption], [5, 0, 'Skip: off']);
  page.takeSounds();

  page.point('Auto speed: fast');
  assert.deepEqual([page.caption, settings.autoPause, page.takeSounds()], ['Auto speed: fast', 2, [77]]);
  page.click('Auto speed: fast');
  assert.deepEqual([settings.autoPause, page.takeSounds()], [4, [77]]);
  page.click('Auto speed: fast');
  assert.deepEqual([settings.autoPause, page.takeSounds()], [4, []]);
  assert.deepEqual([...page.spots().values()].filter(({ pressed }) => pressed).map(({ gloss }) => gloss),
    ['Language: Japanese', 'Text speed: at once', 'Auto speed: fast', 'Skip: off']);
});

test('without a full screen the first row is for the language, and the others are where the original has them', async () => {
  const page = await openOptions({ start: 1 });
  const [words] = page.inPage.windows;
  for (const node of [100, 105, 106]) assert.ok(words.hiddenNodes.has(node));
  const labels = page.shown();
  assert.equal(labels.length, 2 + 1 + 4 + 18); // tabs, the way back, rows and values
  for (const label of ['フルスクリーン', 'ON', 'OFF']) assert.ok(!labels.includes(label));
  assert.deepEqual([101, 102, 103].map((node) => Math.round(words.node(node).y)), [162, 221, 277]);
  assert.equal(Math.round(middleOf(page, '言語')), 107);
});

test('the full screen has the first row, in the place of the vibration, and follows what the browser does', async () => {
  const page = await openOptions({ start: 1, hasFullScreen: true });
  const [words] = page.inPage.windows;
  const { fullScreen } = page.game;
  assert.equal(page.shown().length, 2 + 1 + 5 + 20);
  const rows = ['フルスクリーン', '言語', '文字表示速度', 'オートテキスト', 'メッセージスキップ'].map((label) => middleOf(page, label));
  rows.slice(1).forEach((y, i) => assert.ok(Math.abs(y - rows[i] - 42.5) < 1.5, `${rows}`)); // equally far apart
  assert.deepEqual([page.caption, lit(words)], ['Full screen: off', [100, 106, 109, 115, 121]]);

  page.tap('right'); // it is off already
  assert.deepEqual([fullScreen.asked, page.takeSounds()], [[], []]);
  page.tap('left');
  assert.deepEqual([fullScreen.asked, page.takeSounds(), page.caption], [[true], [77], 'Full screen: off']); // not yet
  fullScreen.isOn = true;
  page.run();
  assert.deepEqual([page.caption, lit(words)], ['Full screen: on', [100, 105, 109, 115, 121]]);
  page.tap('left');
  assert.deepEqual(fullScreen.asked, [true]);
  page.click('Full screen: off');
  assert.deepEqual(fullScreen.asked, [true, false]);

  page.tap('down', 'down', 'right');
  assert.equal(page.game.settings.textSpeed, 3);
  fullScreen.isOn = false; // with a key of the browser
  page.run();
  assert.deepEqual([page.caption, lit(words)], ['Text speed: rather fast', [101, 106, 110, 115, 121]]);
  page.tap('cancel');
  fullScreen.isOn = true;
  page.run();
  assert.deepEqual(lit(words), [105, 110, 115, 121]); // also from the tabs
});

test('the language changes at once, and the page is there again with the cursor in its place', async (t) => {
  t.after(() => useTexts(null));
  const page = await openOptions({ start: 1, hasFullScreen: true });
  page.tap('down');
  assert.equal(page.caption, 'Language: Japanese');
  page.tap('right'); // it is Japanese already
  assert.deepEqual([page.game.languages, page.takeSounds()], [[], [77]]);
  page.tap('left');
  await settle();
  page.run(20);
  assert.deepEqual([page.game.languages, language(), page.caption, where(page)], [['es'], 'es', 'Language: Spanish', 'page']);
  assert.deepEqual(ownLabels(page.inPage.windows[0]), [['言語', true], ['English', false], ['Español', true], ['日本語', false]]);
  page.tap('left');
  await settle();
  page.run(20);
  page.tap('left'); // it doesn't go round to Japanese
  await settle();
  assert.deepEqual([page.game.languages, language(), where(page)], [['es', 'en'], 'en', 'page']);
  assert.deepEqual(page.groups.flatMap(({ items }) => items).filter(({ pressed }) => pressed).map(({ gloss }) => gloss),
    ['Full screen: off', 'Language: English', 'Text speed: normal', 'Auto speed: normal', 'Skip: every line']);
  assert.deepEqual(ownLabels(page.inPage.windows[0]), [['言語', true], ['English', true], ['Español', false], ['日本語', false]]);
  page.click('Language: Japanese');
  await settle();
  page.run(20);
  assert.deepEqual([language(), page.caption], ['ja', 'Language: Japanese']);
  page.tap('cancel', 'cancel');
  assert.equal(page.frame.isOpen, false);
  page.run(100);
  assert.deepEqual([page.desk.isEmpty ?? true, page.shown()], [true, []]);
});

test('without the texts of a language the page stays as it is and says why', async () => {
  const page = await openOptions({ start: 1 });
  page.game.canChange = false;
  for (const name of ['English', 'Spanish']) {
    page.click(`Language: ${name}`);
    await settle();
    page.run(20);
    assert.match(page.told, new RegExp(`The ${name} texts can't be loaded`));
    page.tap('confirm');
    page.run(60);
  }
  assert.deepEqual([page.caption, where(page)], ['Language: Japanese', 'page']);
});

// The sample text

/** The steps at which letters come, and at which all of them go. */
function follow(settings, steps, options) {
  const sample = new SampleText(settings, options);
  const at = { letters: [], empty: [] };
  let before = 0;
  for (let step = 1; step <= steps; step += 1) {
    sample.update();
    const { length } = sample.text;
    if (length > before) at.letters.push(step);
    if (length < before) at.empty.push(step);
    before = length;
  }
  return { ...at, sample };
}

const LETTERS = 21; // with the end of the first line

test('the sample text runs at the speed that is set, stays as long as automatic text, and starts again', () => {
  const { letters, empty, sample } = follow({ textSpeed: 2, autoPause: 2 }, 8 * LETTERS + 30 + 8);
  assert.deepEqual([letters[0], letters[1], letters[LETTERS - 1]], [8, 16, 8 * LETTERS]);
  assert.deepEqual([empty, letters[LETTERS], sample.text], [[8 * LETTERS + 30], 8 * LETTERS + 38, '初']);
  assert.deepEqual(follow({ textSpeed: 0, autoPause: 4 }, 500).empty, [16 * LETTERS + 10]);
});

test('text that comes at once never flashes faster than three times a second', () => {
  for (const autoPause of [0, 1, 2, 3, 4, 5]) {
    const { empty } = follow({ textSpeed: 5, autoPause }, 600);
    assert.ok(empty.length <= 30, `${empty.length} times in 10 seconds`);
  }
  assert.equal(follow({ textSpeed: 5, autoPause: 0 }, 1).sample.text.length, LETTERS);
});

test('with less motion the sample text comes once and stays', async () => {
  const { empty, sample } = follow({ textSpeed: 4, autoPause: 5 }, 600, { isEndless: false });
  assert.deepEqual([empty, sample.text.length], [[], LETTERS]);
  const page = await openOptions({ start: 1, isCalm: true, textSpeed: 5 });
  page.run(300);
  assert.equal(page.inPage.windows[1].areas.get(300).lines.map(({ text }) => text).join(''), '初めて見る波形です……分析パターン青！！');
});
