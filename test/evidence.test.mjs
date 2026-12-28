// The evidence, the questioning and the loupe: what they answer and what they show, without a page.

import assert from 'node:assert/strict';
import test from 'node:test';
import { LOOK_SPEED, Look, areaAt } from '../web/look.mjs';
import { SOUNDS } from '../web/windows/choice.mjs';
import { DetailScreen, EvidenceScreen } from '../web/windows/evidence.mjs';
import { LoupeScreen } from '../web/windows/loupe.mjs';
import { ListScreen } from '../web/windows/prompts.mjs';
import { QuestioningScreen, cutRows } from '../web/windows/questioning.mjs';
import { makeDesk } from './bare-desk.mjs';

const SETTLED = 130; // steps in which every window has come and gone

/** Opens a screen for a request, and notes its answers. */
function ask(page, Class, request, game = {}) {
  page.rest = 1;
  const answers = [];
  const describe = (id) => ({ id, name: `item ${id}`, lines: ['one', 'two'], picture: id === 2 ? 0 : id });
  const pictures = { get: (name) => ({ name, ready: false, missing: false }) };
  const screen = Class.ask({
    game: { desk: page.desk, describe, pictures, ...game }, request, answer: (value) => answers.push(value),
  });
  page.run(20);
  return { screen, answers };
}

const lit = (screen, node) => screen.windows.some((window) => window.isOpen && window.lit.has(node));
const numbers = (screen) => screen.windows.filter(({ isOpen }) => isOpen).map(({ n }) => n).sort((a, b) => a - b);
const items = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => `item ${from + i}`);
const range = (count) => Array.from({ length: count }, (_, i) => i + 1);

const SQUARE = [[100, 100], [0, 100], [0, 0], [100, 0]];

/** A story that asks what to look at. */
function makeStory(areas, { height = 480, cursor = [0, 0] } = {}) {
  const pan = [];
  const stage = { picture: { image: { height } }, panY: { set: (y) => pan.push(y) } };
  return { request: { type: 'look', areas, cursor }, stage, pan };
}

test('an area is found inside it, and else up to 10 units beside it', () => {
  const story = makeStory([{ id: 1, points: SQUARE }, { id: 2, points: SQUARE.map(([x, y]) => [x - 105, y]) }]);
  const at = (x, y) => areaAt(story, 320 - x, 240 - y);
  assert.deepEqual([at(50, 50), at(-50, 50)], [1, 2]);
  assert.deepEqual([at(50, 110), at(50, 111), at(107, 107), at(108, 108)], [1, 0, 1, 0], 'round the corners as well');
  assert.equal(at(-6, 50), 2, 'what is inside goes before what is close, whatever the order');
  assert.equal(at(-2, 50), 1, 'between them the first one counts');
  const other = makeStory([{ id: 3, points: [...SQUARE].reverse() }]);
  assert.equal(areaAt(other, 270, 190), 3, 'the points can go round either way');
});

test('a look stays in the picture and answers with its place', () => {
  const answers = [];
  const story = makeStory([{ id: 7, points: SQUARE }], { cursor: [50, 40] });
  const look = new Look({ story, request: story.request, answer: (value) => answers.push(value) });
  assert.deepEqual([look.x, look.y, look.found], [270, 200, true]);
  look.examine();
  look.move(1000, 1000);
  assert.deepEqual([look.x, look.y, look.found], [640, 480, false]);
  look.examine();
  look.leave();
  assert.deepEqual(answers, [{ id: 7, x: 50, y: 40 }, { id: 0, x: -320, y: -240 }, { id: -1, x: 50, y: 40 }]);
  assert.deepEqual(story.pan, []);
});

test('a tall picture slides, is looked over at half the speed, and keeps the place also when it is left', () => {
  const answers = [];
  const low = SQUARE.map(([x, y]) => [x, y - 450]);
  const story = makeStory([{ id: 1, points: low }], { height: 962 });
  const look = new Look({ story, request: story.request, answer: (value) => answers.push(value) });
  look.move(6, 6);
  assert.deepEqual([look.x, look.y], [326, 243]);
  look.pointAt(270, 440); // 200 below the middle of the screen: 400 below that of the picture
  assert.equal(look.found, true);
  assert.equal(story.pan.at(-1).toFixed(3), ((200 * 480) / 481).toFixed(3));
  look.leave();
  assert.deepEqual(answers, [{ id: -1, x: 50, y: -200 }]);
});

test('the evidence comes in pages of six, beginning with that of the item used last', async () => {
  const page = await makeDesk();
  const request = { type: 'items', owned: range(14), present: false, selected: 8 };
  const { screen, answers } = ask(page, EvidenceScreen, request);
  assert.deepEqual(page.shown(), [...items(7, 12), '戻る', '前へ', '次へ']);
  assert.deepEqual([screen.choice.index, lit(screen, 100), numbers(screen)], [0, true, [16, 17]]);
  page.tap('right');
  assert.deepEqual(page.shown(), [...items(13, 14), '戻る', '前へ', '次へ']);
  page.click('次へ');
  assert.deepEqual(page.shown().slice(0, 6), items(1, 6), 'it goes round');
  page.tap('down');
  page.tap('left');
  assert.deepEqual([page.shown()[0], screen.choice.index, page.told], ['item 13', 0, 'Page 3 of 3']);
  assert.deepEqual(page.takeSounds(), [SOUNDS.move, SOUNDS.move, SOUNDS.move, SOUNDS.move]);
  page.tap('cancel');
  assert.deepEqual([answers, page.takeSounds(), page.shown()], [[-1], [SOUNDS.cancel], []]);
});

test('a held key turns one page, whose arrow is lit until it is there', async () => {
  const page = await makeDesk({ isCalm: false });
  const { screen } = ask(page, EvidenceScreen, { type: 'items', owned: range(13), present: false, selected: 0 });
  assert.equal(lit(screen, 100), false, 'not before the page is in its place');
  page.run(SETTLED);
  assert.equal(lit(screen, 100), true);
  page.desk.press('right');
  page.run(5);
  assert.deepEqual([page.shown()[0], screen.settled], ['item 7', false]);
  const [arrows] = screen.windows.filter(({ n }) => n === 17);
  assert.deepEqual([...arrows.lit], [101]);
  page.run(3 * SETTLED);
  assert.deepEqual([page.shown()[0], screen.settled, [...arrows.lit]], ['item 7', true, []]);
  assert.equal(screen.windows.filter(({ gone }) => !gone).length, 2, 'the page before is gone');
  page.desk.release('right');
  page.desk.press('right');
  page.run(2);
  assert.equal(page.shown()[0], 'item 13');
});

test('a piece of evidence is read, asked for and used', async () => {
  const page = await makeDesk();
  const request = { type: 'items', owned: [2, 5, 9], present: false, selected: 0 };
  const { screen, answers } = ask(page, EvidenceScreen, request);
  assert.deepEqual(page.shown(), ['item 2', 'item 5', 'item 9', '戻る'], 'one page needs no arrows');
  page.click('item 5');
  page.run(20);
  assert.deepEqual([page.shown(), page.caption], [['item 5 one two', '戻る', '前へ', '次へ'], 'Use this']);
  assert.deepEqual(numbers(screen), [17, 18]);
  const picture = () => screen.windows.find(({ n, isOpen }) => n === 18 && isOpen).pictures[0].image.name;
  assert.equal(picture(), 'itm/005');
  page.tap('left');
  assert.deepEqual([page.shown()[0], picture()], ['item 2 one two', 'itm/000'], 'without a picture of its own');
  page.point('次へ');
  assert.deepEqual([page.caption, lit(screen, 101)], ['Next item', true]);
  page.takeSounds();

  page.tap('confirm');
  page.run(20);
  assert.deepEqual([page.shown(), page.caption], [['はい', 'いいえ'], 'Use this item? Yes']);
  page.tap('cancel');
  page.run(2);
  assert.deepEqual([page.shown()[0], answers], ['item 2 one two', []]);
  page.tap('cancel');
  assert.deepEqual([page.shown(), numbers(screen)], [['item 2', 'item 5', 'item 9', '戻る'], [16]]);
  assert.deepEqual(page.takeSounds(), [SOUNDS.confirm, SOUNDS.cancel, SOUNDS.cancel]);

  page.tap('down');
  page.tap('confirm');
  page.tap('confirm');
  page.run(20);
  page.click('はい');
  assert.deepEqual([answers, screen.isOpen, page.shown()], [[5], false, []]);
});

test('with `present` the evidence is only read', async () => {
  const page = await makeDesk();
  const { answers } = ask(page, EvidenceScreen, { type: 'items', owned: [2, 5], present: true, selected: 0 });
  page.tap('confirm');
  assert.equal(page.caption, 'Back to the list');
  page.tap('confirm');
  assert.deepEqual([page.shown(), answers], [['item 2', 'item 5', '戻る'], []]);
  assert.deepEqual(page.takeSounds(), [SOUNDS.confirm, SOUNDS.cancel]);
});

test('new evidence goes away with any press or click, and without a sound', async () => {
  const page = await makeDesk();
  const ways = [
    () => page.tap('confirm'),
    () => page.tap('cancel'),
    () => page.desk.click(3, 3),
    () => page.click('item 4 one two'),
  ];
  for (const leave of ways) {
    const { screen, answers } = ask(page, DetailScreen, { type: 'detail', item: 4 });
    assert.deepEqual(page.shown(), ['item 4 one two'], 'there is no way back to show');
    leave();
    assert.deepEqual([screen.isOpen, answers, page.takeSounds()], [false, [undefined], []]);
  }
});

test('a statement is cut where a row is full', () => {
  assert.deepEqual(cutRows('みじかい'), ['みじかい']);
  assert.deepEqual(cutRows('あ'.repeat(37)), ['あ'.repeat(18), 'あ'.repeat(18), 'あ']);
  assert.deepEqual(cutRows(`A${'あ'.repeat(18)}`), [`A${'あ'.repeat(17)}`, 'あ'], 'half a letter of room is not enough');
});

test('statements are turned, read to their end and questioned', async () => {
  const page = await makeDesk();
  const lines = [{ speaker: 'レイ', text: 'あ'.repeat(60) }, { speaker: 'アスカ', text: 'い' }, { speaker: 'シンジ', text: 'う' }];
  const { screen, answers } = ask(page, QuestioningScreen, { type: 'question', lines, selected: 2 });
  assert.deepEqual(page.shown(), ['シンジ「う」', '前へ', '次へ'], 'nothing to scroll, and no way back');
  assert.equal(page.tap('cancel'), false);
  page.tap('right');
  assert.deepEqual([page.shown()[0], page.takeSounds()], [`レイ「${'あ'.repeat(60)}」`, [SOUNDS.move]]);

  const rows = () => screen.windows.find(({ n, isOpen }) => n === 36 && isOpen).areas.get(300)
    .lines.map(({ text }) => text);
  const [full, last] = ['あ'.repeat(18), 'あ'.repeat(6)];
  assert.deepEqual(rows(), [full, full]);
  assert.ok(page.shown().includes('続き'));
  page.tap('up');
  page.tap('down');
  page.tap('down');
  assert.deepEqual([rows(), page.shown().includes('続き')], [[full, last], false]);
  page.tap('down');
  assert.deepEqual(rows(), [full, last], 'the keys stop at the end');
  page.click('最初から');
  assert.deepEqual([rows(), page.takeSounds()], [[full, full], []], 'the mark goes round, without a sound');
  page.click('続き');

  page.tap('left');
  page.tap('left');
  page.tap('confirm');
  assert.deepEqual([answers, screen.isOpen], [[1], false]);
});

test('a single statement has no arrows', async () => {
  const page = await makeDesk();
  const lines = [{ speaker: 'レイ', text: 'あ' }];
  const { screen } = ask(page, QuestioningScreen, { type: 'question', lines, selected: 0 });
  page.tap('right');
  assert.deepEqual([numbers(screen), page.shown(), page.takeSounds()], [[36, 37], ['レイ「あ」'], []]);
});

test('the loupe follows held keys and the mouse, and shows where there is something', async (t) => {
  const classes = new Set();
  const classList = { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)), remove: (name) => classes.delete(name) };
  globalThis.document = { getElementById: () => ({ classList }) };
  t.after(() => { delete globalThis.document; });
  const page = await makeDesk();
  const story = makeStory([{ id: 4, points: SQUARE }]);
  const open = () => ask(page, LoupeScreen, story.request, { story });
  let { screen, answers } = open();
  const [glass] = screen.windows;
  assert.deepEqual([classes.has('looking'), page.shown(), glass.lit.has(500)], [true, ['戻る'], true]);

  page.desk.press('right');
  page.desk.press('down');
  page.run(10);
  page.desk.release('right');
  page.run(5);
  page.desk.release('down');
  page.run(5);
  assert.deepEqual([glass.shift.x, glass.shift.y], [320 + 10 * LOOK_SPEED, 240 + 15 * LOOK_SPEED]);
  assert.deepEqual([glass.lit.has(500), page.caption], [false, 'Examine the picture']);
  page.desk.point(270, 190);
  page.run(1);
  assert.deepEqual([glass.lit.has(500), page.caption], [true, 'There is something here']);
  page.tap('confirm');
  assert.deepEqual([answers, screen.isOpen, classes.size], [[{ id: 4, x: 50, y: 50 }], false, 0]);

  ({ screen, answers } = open());
  const notice = page.desk.open(new ListScreen({ lines: ['a'], pick: () => {} }));
  page.run(20);
  assert.equal(classes.size, 0, 'a menu over the picture has its pointer');
  notice.close();
  page.run(20);
  assert.equal(classes.has('looking'), true);
  page.desk.click(600, 100);
  assert.deepEqual(answers, [{ id: 0, x: -280, y: 140 }]);
  ({ screen, answers } = open());
  page.point('戻る');
  assert.deepEqual([screen.windows[0].hidden, page.caption], [true, 'Back']);
  page.click('戻る');
  assert.deepEqual([answers, page.takeSounds()], [[{ id: -1, x: 0, y: 0 }], []]);
});
