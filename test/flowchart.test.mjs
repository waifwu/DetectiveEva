// The flowchart: what it knows of the way through the story, and how it is drawn.
import assert from 'node:assert/strict';
import test from 'node:test';

import { Stage } from '../engine/stage.mjs';
import { Silence, Story } from '../engine/story.mjs';
import { CHOSEN } from '../engine/windows.mjs';
import { CHART, Chart, addToChart, chapterOf, cleanChart, readChart, stepOf } from '../web/chart.mjs';
import { FlowchartScreen } from '../web/windows/flowchart.mjs';
import { makeDesk } from './bare-desk.mjs';
import { CHAPTERS } from './chapters.mjs';
import { picture, readScript } from './files.mjs';
import routes from './story-route.json' with { type: 'json' };

const KEY = 'detective-evangelion.chart';
let items;
test.beforeEach(() => {
  items = new Map();
  globalThis.localStorage = { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
});

const STATE = { version: 1 };
const look = (more) => () => ({ state: STATE, ...more });
const OPTIONS = [{ index: 0, label: 'あ' }, { index: 1, label: 'い' }, { index: 2, label: 'ファイルを確認する' }];

test('the scripts tell the chapter, and those beside the story have none', () => {
  const chapters = ['00/01', 'adv/01/02/05', '05/03', '06/01', 'adv/07/07', '13/01', '14/01/02', '16/03', '17/05'].map(chapterOf);
  assert.deepEqual(chapters, [1, 1, 2, 3, 4, 5, 5, 5, 6]);
  assert.deepEqual(['00/yokoku001', 'btl/101/start', 'start', undefined].map(chapterOf), [0, 0, 0, 0]);
});

test('every step of the story comes in its order, on the way that is known to lead to the end', () => {
  const met = new Set();
  const note = (key) => met.add(key);
  const story = new Story({
    script: readScript, stage: new Stage(picture), audio: new Silence(), random: () => 0.3,
    listen: (event, { name, id }) => {
      if (event === 'file' && chapterOf(name)) note(`begin ${chapterOf(name)}`);
      if (event === 'fight') note(`fight ${id}`);
    },
  });
  Object.assign(story, { playsFights: false, instant: true });
  story.start({ name: CHAPTERS[0].start });
  for (let chapter = 1; chapter <= 6; chapter += 1) {
    for (const { answer } of routes[chapter] ?? []) {
      while (!story.over && (!story.request || story.request.type === 'save')) {
        if (story.request) story.answer();
        story.update();
      }
      const step = story.over ? null : stepOf(story);
      if (step) note(step.key);
      story.answer(answer ?? undefined);
    }
  }
  const all = CHART.flat().map(({ key }) => key);
  const known = [...met].filter((key) => all.includes(key));
  assert.deepEqual(known, all.filter((key) => met.has(key)));
  // The other two ways through the choice of the piano, and what is only asked there.
  const missing = all.filter((key) => !met.has(key));
  assert.ok(missing.every((key) => /^choice 05\/10/.test(key)), missing.join());
});

test('a choice remembers what was picked and tried, and what led to a bad end', () => {
  const chart = new Chart();
  assert.equal(chart.isEmpty, true);
  chart.reach(1);
  chart.come('choice 01/08:318', look({ options: OPTIONS }));
  chart.pick(1);
  chart.pick(2); // to look at the evidence decides nothing
  assert.deepEqual(chart.visit('choice 01/08:318').options.map(({ index }) => index), [0, 1]);
  chart.come('choice 01/08:318', () => assert.fail('the first moment counts'));
  chart.pick(0);
  chart.reach(1); // the next script of the chapter
  chart.fail();
  const { picked, tried, bad, state } = new Chart().visit('choice 01/08:318');
  assert.deepEqual([picked, tried, bad, state], [0, [1, 0], [0], STATE]);
  assert.deepEqual([chart.at, chart.chapter, chart.chapters], ['choice 01/08:318', 1, [1]]);

  chart.begin(chart.passed.slice(0, 1)); // from a save before it
  chart.come('choice 01/08:318', look({ state: { ...STATE, later: true }, options: OPTIONS }));
  assert.deepEqual([chart.visit('choice 01/08:318').state.later, chart.visit('choice 01/08:318').tried], [true, [1, 0]]);
  chart.come('no step', look());
  assert.equal(chart.at, 'choice 01/08:318');
});

test('who goes back to a step has passed those before it', () => {
  const chart = new Chart();
  chart.come('search 05/01 5005000', look({ name: '屋上' }));
  chart.beginAt('choice 05/01/05:419');
  chart.come('choice 05/01/05:419', look({ options: OPTIONS }));
  chart.come('search 05/01 5005000', () => assert.fail('the search had begun before'));
  assert.equal(chart.at, 'search 05/01 5005000');
});

test('a chapter shows its steps up to the first unknown one', () => {
  const chart = new Chart();
  chart.come('fight 2', look());
  assert.equal(chart.stepsOf(1).length, CHART[0].length); // what was left out on the way is unknown, too
  assert.equal(chart.stepsOf(1).filter(({ visit }) => visit).length, 1);
  chart.come('search 05/01 5001000', look());
  assert.deepEqual(chart.stepsOf(2).map(({ visit }) => Boolean(visit)), [false, true, false]);
  assert.deepEqual([chart.stepsOf(3), chart.chapters], [[], [1, 2]]);
});

test('a damaged record is left out, and one from a file only adds to ours', () => {
  items.set(KEY, '{"version":1,"visits":{"fight 1":{"state":{"version":2}},"fight 2":{"state":{"version":1},"tried":"x"},"other":{}}}');
  assert.deepEqual(readChart().visits, { 'fight 2': { state: STATE, name: '', options: [], picked: null, tried: [], bad: [] } });
  for (const bad of [null, [], { version: 2, visits: {} }, { version: 1 }]) assert.equal(cleanChart(bad), null);
  addToChart(cleanChart({ version: 1, visits: { 'fight 2': { state: STATE, name: 'theirs' }, 'fight 1': { state: STATE, name: 'new' } } }));
  assert.deepEqual(Object.values(readChart().visits).map(({ name }) => name).sort(), ['', 'new']);
  items.set(KEY, 'x');
  assert.deepEqual(readChart().visits, {});
});

// The screen

let page; // of the chart that was opened last

async function openChart(fill) {
  page = Object.assign(new EventTarget(), {
    style: {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 480 }), setPointerCapture() {},
  });
  globalThis.document = { getElementById: () => page };
  const desk = await makeDesk();
  const chart = new Chart();
  fill(chart);
  const jumps = [];
  const names = ['第零章', '第壱章', '第弐章', '第参章', '第四章', '第伍章', '最終章'];
  const game = {
    chart, story: null, extras: { chapters: names }, notify: (text) => jumps.push(text),
    jumpTo: (key) => { jumps.push(key); return key !== 'fight 1'; },
  };
  const screen = desk.desk.open(new FlowchartScreen({ game }));
  desk.run(20);
  return Object.assign(desk, { screen, jumps, areas: () => screen.windows[0].areas });
}

test('the chart begins where the player is, and leads back to a step after a question', async () => {
  const desk = await openChart((chart) => {
    chart.reach(1);
    chart.come('fight 1', look());
    chart.come('search 01/01 1001000', look({ name: '屋上' }));
  });
  assert.deepEqual(desk.shown().slice(0, 4), ['章のはじめ', '綾波レイを救え', '捜査　屋上', '？？？']);
  assert.equal(desk.areas().get('title 2').color, CHOSEN);
  desk.tap('down');
  assert.equal(desk.caption, 'Not reached yet');
  desk.tap('confirm');
  assert.deepEqual(desk.jumps, []);
  desk.tap('up', 'confirm');
  desk.run(20);
  desk.tap('confirm');
  assert.deepEqual(desk.jumps, ['search 01/01 1001000']);
  desk.run(20);
  desk.tap('up', 'confirm');
  desk.run(20);
  desk.tap('confirm');
  assert.deepEqual(desk.jumps.slice(1), ['fight 1', 'この場面には戻れません']);
});

test('options have the colours of what was picked, tried and left, and a bad end is named', async () => {
  const desk = await openChart((chart) => {
    chart.come('choice 01/08:318', look({ options: [...OPTIONS.slice(0, 2), { index: 5, label: 'う' }] }));
    chart.pick(0);
    chart.fail();
    chart.pick(1);
  });
  const row = CHART[0].findIndex(({ key }) => key === 'choice 01/08:318');
  const lines = desk.areas().get(`options ${row}`).lines;
  assert.deepEqual(lines.map(({ text }) => text), ['あ　（ゲームオーバー）', 'い', 'う']);
  assert.equal(lines[1].color, CHOSEN);
  assert.equal(new Set(lines.map(({ color }) => color.join())).size, 3);
});

test('a long chapter scrolls with the keys, the wheel and a finger, and the arrows turn to other chapters', async () => {
  const desk = await openChart((chart) => {
    chart.reach(1);
    for (const { key } of CHART[1]) chart.come(key, look({ options: key.startsWith('choice') ? OPTIONS : [] }));
  });
  const inView = () => desk.shown().filter((label) => !['前へ', '次へ', '戻る'].includes(label));
  assert.equal(inView().at(-1), '見えない死徒　２');
  const boxes = () => desk.groups.flatMap(({ items: shown }) => shown).filter(({ gloss }) => gloss === 'Go back to this point').map(({ box }) => box);
  for (const [, top, , bottom] of boxes()) assert.ok(top >= 80 && bottom <= 440);
  for (let i = 0; i < 30; i += 1) desk.tap('up');
  assert.equal(inView()[0], '章のはじめ');
  const wheel = Object.assign(new Event('wheel', { cancelable: true }), { deltaY: 100, deltaMode: 0, ctrlKey: false });
  page.dispatchEvent(wheel);
  desk.run();
  assert.notEqual(inView()[0], '章のはじめ');
  const finger = (type, y) => page.dispatchEvent(Object.assign(new Event(type), { pointerId: 1, isPrimary: true, pointerType: 'touch', clientX: 300, clientY: y }));
  finger('pointerdown', 100);
  finger('pointermove', 300);
  finger('pointerup', 300);
  desk.run();
  assert.equal(inView()[0], '章のはじめ');
  assert.deepEqual([desk.shown().includes('前へ'), desk.shown().includes('次へ')], [true, false]);
  desk.tap('left');
  assert.deepEqual(inView(), ['章のはじめ', '？？？']);
  desk.tap('left');
  desk.click('次へ');
  assert.equal(inView()[0], '章のはじめ');
  assert.ok(inView().length > 5);
  desk.tap('cancel');
  assert.equal(desk.desk.active, null);
});

test('under its question the chart stands still, and leaves the fingers to that', async () => {
  const desk = await openChart((chart) => {
    chart.reach(1);
    for (const { key } of CHART[1]) chart.come(key, look());
  });
  const first = () => [...desk.areas()].find(([id, { lines }]) => id.startsWith('title') && lines.length)[0];
  const before = first();
  desk.tap('confirm');
  desk.run(20);
  page.dispatchEvent(Object.assign(new Event('wheel'), { deltaY: -600, deltaMode: 0 }));
  let isKept = false;
  page.setPointerCapture = () => { isKept = true; };
  for (const [type, y] of [['pointerdown', 100], ['pointermove', 400], ['pointerup', 400]]) {
    page.dispatchEvent(Object.assign(new Event(type), { pointerId: 1, isPrimary: true, pointerType: 'touch', clientX: 300, clientY: y }));
  }
  desk.run();
  assert.deepEqual([first(), isKept], [before, false]);
});

test('a question that opens under a finger stops it from moving the chart', async () => {
  const desk = await openChart((chart) => {
    chart.reach(1);
    for (const { key } of CHART[1]) chart.come(key, look());
  });
  const before = desk.shown();
  const finger = (type, y) => page.dispatchEvent(Object.assign(new Event(type), { pointerId: 1, isPrimary: true, pointerType: 'touch', clientX: 300, clientY: y }));
  for (const y of [40, 440]) {
    finger('pointerdown', 240);
    desk.tap('confirm');
    desk.run(20);
    finger('pointermove', y);
    finger('pointerup', y);
    desk.tap('cancel');
    desk.run(20);
    assert.deepEqual(desk.shown(), before);
  }
});
