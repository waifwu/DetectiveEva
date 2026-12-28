// The title: when its picture, its menu and its music come, and what the menu offers.
// Run with: node --test rewrite/test/
import assert from 'node:assert/strict';
import test from 'node:test';

import { Stage } from '../engine/stage.mjs';
import { TITLE_MUSIC, TitleScreen } from '../engine/title.mjs';
import { TitleMenu } from '../web/windows/title.mjs';
import { makeDesk } from './bare-desk.mjs';
import { blankPicture } from './files.mjs';

const LOGOS = 600; // steps until the title picture comes out of the black
const FADE = 60;
const OPENING = 250;

const NAMES = ['第零章', '第壱章', '第弐章', '第参章', '第四章', '第伍章', '最終章', 'サブタイトル'];

/** The title on a desk, with `log` for what the menu does to the game. */
async function openTitle({ finished = false, reached = finished ? 6 : 0, hasChart = false, resumes = false, isCalm = false, atMenu = false } = {}) {
  const page = await makeDesk({ isCalm });
  const log = [];
  const note = (name) => (...args) => { log.push([name, ...args]); };
  const game = {
    title: new TitleScreen(new Stage(blankPicture)), finished, reached, chart: { isEmpty: !hasChart }, extras: { chapters: NAMES },
    canResume: () => resumes, resume: () => { log.push(['resume']); return resumes; },
    playTune: note('tune'), start: note('start'), toTitle: note('title'),
    menus: { openFiles: note('files'), openExtra: note('extra'), openChart: note('chart') },
  };
  const menu = page.desk.open(new TitleMenu({ game }));
  page.before = () => game.title.update();
  Object.assign(page, { game, menu, log });
  if (atMenu) {
    game.title.skip();
    page.run(1);
    page.tap('confirm');
    page.run(20);
  }
  return page;
}

const HELP = {
  resume: 'Back to your last choice', start: 'Start the story', choose: 'Choose where to start', load: 'Load a save',
  extra: 'Pictures, music and cut content', options: 'Sound and text',
};

test('the picture opens after 600 steps and is up 60 later; it sinks as long before a game', () => {
  const title = new TitleScreen(new Stage(blankPicture));
  const at = {};
  for (let step = 1; !title.ready && step < 1000; step += 1) {
    title.update();
    if (title.opening) at.opening ??= step;
    if (title.ready) at.ready = step;
  }
  assert.ok(Math.abs(at.opening - LOGOS) < 12, `opens at ${at.opening}`);
  assert.ok(Math.abs(at.ready - at.opening - FADE) < 3, `up at ${at.ready}`);
  assert.equal(title.gone, false);
  title.leave();
  assert.equal(title.gone, false);
  let steps = 0;
  for (; !title.gone && steps < 100; steps += 1) title.update();
  assert.ok(Math.abs(steps - FADE) < 3, `gone after ${steps}`);
});

test('who skips the logos sees the picture at once, and the menu opens from there', () => {
  const title = new TitleScreen(new Stage(blankPicture));
  assert.equal(title.opening, false);
  title.skip();
  assert.deepEqual([title.opening, title.ready, title.gone], [true, true, false]);
});

test('the menu opens with the picture, and at its end comes the music', async () => {
  const page = await openTitle();
  page.run(LOGOS - 20);
  assert.deepEqual([page.menu.windows.length, page.menu.wantsInput], [0, false]);
  page.run(40);
  assert.equal(page.menu.windows.length, 1);
  page.run(OPENING - 40);
  assert.deepEqual([page.menu.wantsInput, page.log, page.spots().size], [true, [], 0]);
  page.run(60);
  assert.deepEqual(page.log, [['tune', TITLE_MUSIC]]);
  assert.deepEqual([...page.spots().keys()], [HELP.start, HELP.load, HELP.extra, HELP.options]);
  assert.deepEqual([page.caption, [...page.menu.windows[0].lit]], [HELP.start, [100]]);
});

test('a press ends the opening, and picks nothing', async () => {
  const page = await openTitle();
  page.game.title.skip();
  page.run(10);
  assert.deepEqual(page.log, []);
  page.tap('confirm');
  assert.deepEqual(page.log, [['tune', TITLE_MUSIC]]);
  page.tap('confirm');
  page.run(3);
  assert.equal(page.log.length, 1);
});

test('EXTRA is there from the start, and CONTINUE comes with something to go back to', async () => {
  const offers = async (how) => [...(await openTitle({ ...how, atMenu: true })).spots().keys()];
  const { resume, start, choose, load, extra, options } = HELP;
  assert.deepEqual(await offers({}), [start, load, extra, options]);
  assert.deepEqual(await offers({ resumes: true }), [resume, start, load, extra, options]);
  assert.deepEqual(await offers({ finished: true, resumes: true }), [resume, choose, load, extra, options]);

  const page = await openTitle({ finished: true, resumes: true, atMenu: true });
  const boxes = [...page.spots().values()].map(({ box }) => box);
  boxes.slice(1).forEach((box, i) => assert.ok(box[1] > boxes[i][3] - 0.1, 'no line covers the next one'));
  assert.ok(boxes[0][1] > 250 && boxes.at(-1)[3] < 480);
});

test('the menu leads to the other screens and stays open below them', async () => {
  const page = await openTitle({ atMenu: true });
  page.tap('up', 'confirm', 'up', 'confirm', 'up', 'confirm');
  assert.deepEqual(page.log.slice(1), [['files', 'options', { inside: false }], ['extra'], ['files', 'load']]);
  assert.deepEqual(page.takeSounds(), [77, 78, 77, 78, 77, 78]);
  page.tap('cancel');
  assert.deepEqual([page.takeSounds(), page.menu.isOpen, page.log.length], [[], true, 4]);
});

test('a new game starts once the picture is black, or with the next press', async () => {
  const page = await openTitle({ atMenu: true });
  page.takeSounds();
  page.click(HELP.start);
  assert.deepEqual([page.takeSounds(), page.spots().size, page.menu.windows[0].gone], [[78], 0, true]);
  page.run(FADE - 5);
  assert.equal(page.log.length, 1);
  page.run(10);
  assert.deepEqual(page.log[1], ['start']);

  const hasty = await openTitle({ atMenu: true });
  hasty.tap('confirm');
  assert.equal(hasty.log.length, 1);
  hasty.menu.click();
  assert.deepEqual(hasty.log[1], ['start']);
});

test('CONTINUE goes back into the story, or to the title if the save has gone', async () => {
  const page = await openTitle({ resumes: true, atMenu: true });
  const [window] = page.menu.windows;
  const lit = () => window.labels.filter((label) => window.labelPlace(label).isLit).map(({ word }) => word);
  const heightOf = (word) => window.labelPlace(window.labels.find((label) => label.word === word)).y;
  assert.deepEqual(lit(), ['CONTINUE']);
  assert.equal(Math.round(heightOf('DATA LOAD') - heightOf('NEW GAME')), Math.round(heightOf('NEW GAME') - heightOf('CONTINUE')));
  page.tap('down');
  assert.deepEqual(lit(), ['NEW GAME']);
  page.tap('up');
  page.tap('confirm');
  page.run(FADE);
  assert.deepEqual(page.log.slice(1), [['resume']]);

  const other = await openTitle({ resumes: true, atMenu: true });
  other.game.resume = () => false;
  other.tap('confirm');
  other.menu.click();
  assert.deepEqual(other.log.slice(1), [['title']]);
});

test('once the story is finished, a new game begins at any chapter', async () => {
  const page = await openTitle({ finished: true, atMenu: true });
  page.tap('confirm');
  page.run(40);
  assert.deepEqual([...page.spots().keys()].slice(0, 3), ['From the beginning', 'Chapter 1', 'Chapter 2']);
  assert.equal(page.spots().size, 8); // with the way back
  page.tap('cancel');
  page.run(20);
  assert.deepEqual([page.spots().size, page.log.length], [4, 1]);

  page.tap('confirm');
  page.run(40);
  page.tap('up', 'confirm');
  page.run(FADE + 5);
  assert.deepEqual(page.log[1], ['start', { chapter: 6 }]);
});

test('before that it begins at any chapter that was reached, and the flowchart stands below them', async () => {
  assert.equal((await openTitle({ reached: 1, hasChart: true, atMenu: true })).spots().has(HELP.start), true);
  const page = await openTitle({ reached: 3, hasChart: true, atMenu: true });
  page.tap('confirm');
  page.run(40);
  assert.deepEqual([...page.spots().keys()], [
    'From the beginning', 'Chapter 1', 'Chapter 2', 'Chapter 3', 'Any point of your way through the story', 'Back',
  ]);
  page.tap('up', 'confirm');
  assert.deepEqual(page.log.slice(1), [['chart']]);
});

test('with less motion the menu is there with the picture', async () => {
  const page = await openTitle({ isCalm: true });
  page.game.title.skip();
  page.run(20);
  assert.equal(page.spots().size, 4);
});
