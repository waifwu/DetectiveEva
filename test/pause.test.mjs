// The log of the story, and the screens for pause, log, help and game over.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { textWidth } from '../engine/letters.mjs';
import { Stage } from '../engine/stage.mjs';
import { Silence, Story } from '../engine/story.mjs';
import { CHOSEN, Window } from '../engine/windows.mjs';
import { SOUNDS } from '../web/windows/choice.mjs';
import { GameOverScreen } from '../web/windows/game-over.mjs';
import { HelpScreen } from '../web/windows/help.mjs';
import { LogScreen, LogView } from '../web/windows/log.mjs';
import { PauseMenu } from '../web/windows/pause.mjs';
import { Question } from '../web/windows/prompts.mjs';
import { createAssets } from './assets.mjs';
import { makeDesk } from './bare-desk.mjs';
import { blankPicture } from './files.mjs';

// The log of the story

function makeStory(text) {
  const spoken = [];
  const audio = Object.assign(new Silence(), { voice: (name) => spoken.push(name) });
  const story = new Story({
    script: (path) => (path === 'adv/t' ? text : null), stage: new Stage(blankPicture), audio, random: () => 0.5,
  });
  story.start({ name: 't' });
  /** Until a line is complete and waits for a key, or something is asked, or it is over. */
  const read = () => {
    for (let i = 0; i < 2000 && !story.window.waiting && !story.request && !story.over; i += 1) story.update();
  };
  const next = () => {
    story.press();
    story.update();
    read();
  };
  return { story, spoken, read, next };
}

test('the log has a line once it is complete, with its speaker, its rows and its voice', () => {
  const { story, spoken, read, next } = makeStory(
    'シンジ：<v snj0010100 vol=60>\n「一二三四五六七八九十一二三四五六七八九十一二「三」」\n<v mst0010100>\nミサト：\n「は<pause 5>い」\n「……」\n<end>',
  );
  for (let i = 0; i < 20; i += 1) story.update();
  assert.deepEqual(story.log, []);
  read();
  assert.deepEqual(story.log, [{
    speaker: 'シンジ', lines: ['一二三四五六七八九十一二三四五六七八九十', '一二「三」'], voice: { name: 'snj0010100', volume: 0.6 },
    at: story.window.at,
  }]);
  assert.deepEqual(story.log[0].lines, story.window.lines);
  next();
  next();
  assert.deepEqual(story.log.slice(1).map(({ lines, voice }) => [lines, voice]), [
    [['はい'], { name: 'mst0010100', volume: 1 }], [['……'], null],
  ]);
  assert.deepEqual(spoken, ['snj0010100', 'mst0010100']);
});

test('Skip leaves a voice out, but the log can say it', () => {
  const { story, spoken } = makeStory('シンジ：<v snj0010100>「あ」\n「い」\n<end>');
  story.setMode('skip');
  while (!story.over) story.update();
  assert.deepEqual(spoken, []);
  assert.deepEqual(story.log.map(({ voice }) => voice?.name), ['snj0010100', undefined]);
});

test('the log keeps the last 256 lines', () => {
  const { story } = makeStory(`${Array.from({ length: 300 }, (_, i) => `「${i}」`).join('\n')}\n<end>`);
  story.instant = true;
  while (!story.over) story.update();
  assert.equal(story.log.length, 256);
  assert.deepEqual([story.log[0].lines, story.log.at(-1).lines], [['44'], ['299']]);
});

test('no save has the log, and it is empty after loading one', () => {
  const { story, read } = makeStory('「あ」\n<sel 2 1>\n「い」\n「う」\n<end>');
  read();
  const { log } = story;
  assert.equal(log.length, 1);
  while (!story.request) {
    story.press();
    story.update();
  }
  const save = JSON.parse(JSON.stringify(story.save()));
  assert.equal('log' in save, false);
  story.load(save);
  assert.deepEqual(story.log, []);
});

// Which lines of it are on the panel

/** Entries with so many lines each. A name and a free row come to them. */
const entriesOf = (...counts) => counts.map((count, i) => ({
  speaker: `${i}`, lines: Array.from({ length: count }, (_, k) => `${i}.${k}`), voice: i % 2 ? null : { name: `v${i}`, volume: 1 },
}));
const placesOf = ({ first, end, chosen }) => [first, end, chosen];

test('the log starts at the newest line and shows whole ones only', () => {
  assert.deepEqual(placesOf(new LogView([])), [0, 0, 0]);
  assert.deepEqual(placesOf(new LogView(entriesOf(1))), [0, 1, 0]);
  // 3 + 1 + 3 + 1 + 3 + 1 + 3 is 15 of 17 rows, and the free row below the last one needs no room.
  assert.deepEqual(placesOf(new LogView(entriesOf(2, 2, 2, 2, 2, 2))), [2, 6, 5]);
  assert.deepEqual(placesOf(new LogView(entriesOf(1, 1, 1, 1, 1, 1))), [0, 6, 5]);
  assert.deepEqual(placesOf(new LogView(entriesOf(1, 2, 1, 1, 1, 1, 1))), [2, 7, 6]);
});

test('with the keys the line behind the chosen one comes into view as well', () => {
  const view = new LogView(entriesOf(2, 2, 2, 2, 2, 2, 2, 2));
  const goTo = (chosen) => {
    view.moveTo(chosen);
    return placesOf(view);
  };
  assert.deepEqual(placesOf(view), [4, 8, 7]);
  assert.deepEqual([6, 5, 4, 3].map(goTo), [[4, 8, 6], [4, 8, 5], [3, 7, 4], [2, 6, 3]]);
  assert.deepEqual([4, 5, 6, 7].map(goTo), [[2, 6, 4], [3, 7, 5], [4, 8, 6], [4, 8, 7]]);
  assert.deepEqual([6, 5, 4, 3, 2, 1, 0].map(goTo).at(-1), [0, 4, 0]);
});

test('scrolling takes the cursor along, and stops at the ends', () => {
  const view = new LogView(entriesOf(2, 2, 2, 2, 2, 2, 2, 2));
  view.scrollTo(1);
  assert.deepEqual(placesOf(view), [1, 5, 4]);
  view.scrollTo(-3);
  assert.deepEqual(placesOf(view), [0, 4, 3]);
  view.scrollTo(99);
  assert.deepEqual(placesOf(view), [4, 8, 4]);
});

// The screens

const screen = Object.assign(new EventTarget(), {
  style: {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 480 }), setPointerCapture() {},
});
globalThis.document = { getElementById: () => screen }; // the log listens to the wheel and to fingers

/** A desk without a page, and a game. `calls` has what is asked of the game, and the sounds. */
async function makeGame({ story = {}, resumes = true, isCalm = true } = {}) {
  const calls = [];
  const note = (name) => (...values) => { calls.push([name, ...values]); };
  const page = await makeDesk({ isCalm, sounds: calls });
  const { desk } = page;
  page.game = {
    desk,
    story: { request: null, canSkip: true, setMode: note('mode'), log: [], ...story },
    sound: { voiceAgain: ({ name }) => calls.push(['voice', name]), stopVoice: note('silence') },
    canResume: () => resumes,
    menus: { hasLog: true, askToLeave: note('askToLeave'), openFiles: note('openFiles'), openHint: note('openHint'), openChart: note('openChart') },
    canSave: true,
    canQuickSave: true,
    hasQuickSave: true,
    hasHint: true,
    chart: { isEmpty: false },
    quickSave: note('quickSave'),
    toTitle: note('toTitle'),
    resume: note('resume'),
  };
  page.open = (Type) => {
    const opened = desk.open(new Type({ game: page.game }));
    page.run(20);
    return opened;
  };
  return page;
}

test('the pause menu goes back, on to the next choice, or to the title', async () => {
  const page = await makeGame();
  let menu = page.open(PauseMenu);
  assert.equal(page.game.desk.holds, true);
  assert.deepEqual(page.shown(), [
    'ゲームに戻る', '次の選択肢までスキップ', 'オートテキスト', '読み返しモード', 'セーブ', 'ロード', 'オプション', 'ボタン確認', 'タイトルに戻る',
    'クイックセーブ', 'クイックロード', 'ヒント', 'フローチャート',
  ]);
  assert.equal(page.caption, 'Back to the game');
  page.tap('confirm');
  assert.equal(menu.isOpen, false);
  assert.deepEqual(page.takeSounds(), [SOUNDS.confirm]);

  menu = page.open(PauseMenu);
  page.tap('down');
  page.tap('confirm');
  assert.equal(menu.isOpen, false);
  assert.deepEqual(page.takeSounds(), [SOUNDS.move, ['mode', 'skip', { evenNew: true }], SOUNDS.confirm]);

  menu = page.open(PauseMenu);
  page.click('タイトルに戻る');
  assert.equal(menu.isOpen, true); // for the no to the question that comes
  page.tap('cancel');
  assert.equal(menu.isOpen, false);
  assert.deepEqual(page.takeSounds(), [['askToLeave'], SOUNDS.confirm, SOUNDS.cancel]);
});

test('below the pause menu stand the quick ways, in a row that the arrows go through', async () => {
  const page = await makeGame();
  const menu = page.open(PauseMenu);
  page.tap('up'); // from the first line to the last plate
  assert.equal(page.caption, 'Your way through the story, and back to any point of it');
  page.tap('right');
  assert.match(page.caption, /^Your way/); // there it ends
  page.tap('left');
  assert.equal(page.caption, 'What to do next');
  page.tap('confirm');
  assert.equal(menu.isOpen, true); // it comes over the menu
  for (const key of ['left', 'left', 'left']) page.tap(key);
  assert.equal(page.caption, 'Save this moment, without a question');
  page.takeSounds();
  page.tap('confirm');
  assert.equal(menu.isOpen, false);
  assert.deepEqual(page.takeSounds(), [['quickSave'], SOUNDS.confirm]);

  Object.assign(page.game, { canQuickSave: false, hasQuickSave: false, hasHint: false });
  page.open(PauseMenu);
  assert.deepEqual(page.shown().slice(-3), ['クイックセーブ', 'クイックロード', 'フローチャート']);
  page.point('クイックセーブ');
  assert.equal(page.caption, "You can't save here");
  page.game.story.inCutscene = 101;
  page.tap('cancel');
  page.open(PauseMenu);
  assert.deepEqual(page.shown().slice(-2), ['クイックロード', 'フローチャート']);
});

test('the pause menu ends above the commands of the story, and begins under the plate with the place', async () => {
  const PLATE_END = 40; // of window 014
  const commands = new Window(15, createAssets(), { instant: true }).open();
  commands.update();
  const barTop = Math.min(...[100, 101, 102, 103].map((id) => commands.box(id)[1]));
  const page = await makeGame();
  const [, word, list] = page.open(PauseMenu).windows;
  const [, wordTop, , wordEnd] = word.box(100);
  assert.ok(wordTop > PLATE_END && wordEnd < list.box(100)[1], `${wordTop} to ${wordEnd}`);
  assert.ok(list.box(108)[3] < barTop - 5, `${list.box(108)[3]} and ${barTop}`);
  const [left, right] = [list.box(100)[0], list.box(102)[2]];
  assert.ok(Math.abs((left + right) / 2 - 320) < 6, 'in the middle');
  const { lines, size } = list.areas.get(300);
  assert.equal(lines.length, 9);
  for (let i = 0; i < 9; i += 1) {
    const [x, top, end, bottom] = list.rowBox(i); // where it is clicked is where it is read
    const y = list.textPlace(300).y + i * list.areas.get(300).line;
    assert.ok(top <= y && y + size <= bottom, `line ${i}`);
    assert.ok(list.textPlace(300).x > x && list.textPlace(300).x + textWidth(lines[i].text, size) < end, lines[i].text);
  }
});

test('the sounds of the menus are soft, the cursor most of all', async () => {
  const page = await makeGame();
  page.open(PauseMenu);
  page.point('ロード');
  assert.deepEqual(page.takeSounds(), [SOUNDS.move]);
  page.tap('cancel');
  page.open(PauseMenu);
  page.tap('confirm');
  const [cursor, back, picked] = ['move', 'cancel', 'confirm'].map((name) => page.volumes.get(SOUNDS[name]));
  assert.equal(back, picked);
  assert.ok(cursor > 0 && cursor < picked && picked <= 0.5, `${cursor} and ${picked}`);
});

test('the pause menu turns automatic text on and off', async () => {
  const page = await makeGame();
  page.open(PauseMenu);
  page.click('オートテキスト');
  page.game.story.mode = 'auto';
  page.open(PauseMenu);
  page.click('オートテキスト解除');
  assert.deepEqual(page.takeSounds().filter(Array.isArray), [['mode', 'auto'], ['mode', 'normal']]);
  assert.equal(page.desk.active, null);
});

test('what is selected shows in the drawing, and never as a frame of the page', () => {
  const [game, plain] = ['style', 'plain'].map((name) => readFileSync(new URL(`../web/${name}.css`, import.meta.url), 'utf8'));
  assert.match(game, /\.hotspot:focus-visible \{ outline: 0; \}/);
  assert.doesNotMatch(game, /\.hotspot[^{]*::after/);
  for (const style of [game, plain]) assert.doesNotMatch(style, /outline[a-z-]*: [^;]*--ice/);
});

test('the pause menu says why there is nothing to skip', async () => {
  const page = await makeGame({ story: { request: { type: 'choice' } } });
  const menu = page.open(PauseMenu);
  page.tap('down');
  assert.match(page.caption, /something to choose/);
  page.tap('confirm');
  assert.equal(menu.isOpen, true);
  assert.deepEqual(page.takeSounds(), [SOUNDS.move]);
});

test('the help has ten lines, and nothing in it can be picked', async () => {
  const page = await makeGame();
  const help = page.open(HelpScreen);
  assert.equal(page.shown().length, 12); // with the way back, and the one to the keys of the fights
  assert.equal(page.caption, 'Enter or Space: confirm or advance to the next line');
  page.tap('down');
  page.tap('down');
  assert.equal(page.caption, 'L: open the log to reread or replay earlier lines');
  page.tap('confirm');
  assert.equal(help.isOpen, true);
  page.tap('cancel');
  assert.equal(help.isOpen, false);
  assert.deepEqual(page.takeSounds(), [SOUNDS.move, SOUNDS.move]);
});

test('the help has a second page with the keys of the fights, a third with what else there is, and three for a gamepad', async () => {
  const page = await makeGame();
  const help = page.open(HelpScreen);
  page.tap('down');
  page.tap('right');
  assert.equal(page.caption, 'WASD: run or hold Shift to walk');
  assert.deepEqual([page.shown().length, page.shown().includes('ほか')], [12, true]);
  page.click('ほか');
  assert.equal(page.caption, 'Q: quick save without confirmation');
  page.point('早送り／戻る');
  assert.equal(page.caption, 'Touch and hold: fast-forward until you lift your finger or go back in a menu');
  page.tap('right');
  assert.equal(page.caption, 'B: confirm or advance to the next line');
  for (let i = 0; i < 3; i += 1) page.tap('right');
  assert.equal(page.caption, 'Enter or Space: confirm or advance to the next line');
  page.click('戦闘');
  assert.match(page.shown()[1], /^パンチ/);
  page.tap('cancel');
  assert.equal(help.isOpen, false);
});

/** The lines of the log that are green. */
const chosenIn = ({ windows: [window] }) => (
  window.areas.get(300).lines.filter(({ color, text }) => color === CHOSEN && text).map(({ text }) => text));

test('the log says a line again, and closes without a sound', async () => {
  const page = await makeGame({ story: { log: entriesOf(1, 2, 1) } });
  let log = page.open(LogScreen);
  assert.deepEqual(chosenIn(log), ['2', '2.0']);
  assert.equal(log.windows[0].hiddenNodes.has(500), true); // no knob, for there is nothing to scroll
  page.tap('confirm');
  assert.deepEqual(page.takeSounds(), [['voice', 'v2']]);
  page.tap('up');
  assert.deepEqual(chosenIn(log), ['1', '1.0', '1.1']);
  assert.equal(page.caption, '');
  page.tap('confirm'); // has no voice
  page.tap('cancel');
  assert.equal(log.isOpen, false);
  assert.deepEqual(page.takeSounds(), [SOUNDS.move, ['silence']]);

  log = page.open(LogScreen);
  page.tap('cancel');
  assert.deepEqual(page.takeSounds(), []); // a voice that was interrupted goes on
});

test('keys and wheel scroll the log', async () => {
  const page = await makeGame({ story: { log: entriesOf(...Array(8).fill(2)) } });
  const log = page.open(LogScreen);
  const speakers = () => page.shown().map((label) => label[0]);
  assert.deepEqual(speakers(), ['4', '5', '6', '7', '戻']);
  for (let i = 0; i < 3; i += 1) page.tap('up');
  page.run(1);
  assert.deepEqual(speakers(), ['3', '4', '5', '6', '戻']);
  assert.deepEqual(chosenIn(log), ['4', '4.0', '4.1']);
  page.takeSounds();

  const turn = (deltaY) => {
    const event = Object.assign(new Event('wheel', { cancelable: true }), { deltaY, deltaMode: 0 });
    screen.dispatchEvent(event);
    page.run(1);
    return event.defaultPrevented;
  };
  assert.equal(turn(-100), true);
  assert.deepEqual(speakers(), ['2', '3', '4', '5', '戻']);
  assert.deepEqual(chosenIn(log), ['4', '4.0', '4.1']);
  for (let i = 0; i < 9; i += 1) turn(-100);
  assert.deepEqual(speakers(), ['0', '1', '2', '3', '戻']);
  assert.deepEqual(chosenIn(log), ['3', '3.0', '3.1']);
  assert.deepEqual(page.takeSounds(), []);
  page.tap('cancel');
  assert.equal(turn(100), false); // the page scrolls again
});

const pointer = (type, x, y, more) => screen.dispatchEvent(Object.assign(new Event(type), {
  pointerId: 1, isPrimary: true, pointerType: 'mouse', button: 0, buttons: 1, clientX: x, clientY: y, ...more,
}));

test('the knob goes with the mouse, and stays where it is once the button has come up out of sight', async () => {
  const page = await makeGame({ story: { log: entriesOf(...Array(8).fill(2)) } });
  page.open(LogScreen);
  const first = () => {
    page.run(1);
    return page.shown()[0][0];
  };
  pointer('pointerdown', 590, 420);
  pointer('pointermove', 590, 240);
  assert.equal(first(), '2');
  pointer('pointermove', 590, 60, { buttons: 0 });
  pointer('pointermove', 590, 60);
  assert.equal(first(), '2');
});

test('under a question the log stands still', async () => {
  const page = await makeGame({ story: { log: entriesOf(...Array(8).fill(2)) } });
  page.open(LogScreen);
  page.desk.open(new Question({ text: 'クイックセーブをロードしますか？', about: 'Load?', start: 'yes', answer() {} }));
  page.run(20);
  screen.dispatchEvent(Object.assign(new Event('wheel'), { deltaY: -300, deltaMode: 0 }));
  pointer('pointerdown', 590, 60);
  pointer('pointerup', 590, 60, { buttons: 0 });
  page.tap('cancel');
  page.run(20);
  assert.equal(page.shown()[0][0], '4');
});

test('a question that opens while the knob is held takes it out of the hand', async () => {
  const page = await makeGame({ story: { log: entriesOf(...Array(8).fill(2)) } });
  page.open(LogScreen);
  pointer('pointerdown', 590, 420);
  page.desk.open(new Question({ text: 'クイックセーブをロードしますか？', about: 'Load?', start: 'yes', answer() {} }));
  page.run(20);
  pointer('pointermove', 590, 60);
  page.tap('cancel');
  page.run(20);
  pointer('pointermove', 590, 60);
  page.run(1);
  assert.equal(page.shown()[0][0], '4');
});

test('an empty log says so', async () => {
  const page = await makeGame();
  const log = page.open(LogScreen);
  assert.equal(page.caption, 'Nothing has been said yet');
  for (const key of ['up', 'down', 'confirm']) page.tap(key);
  assert.equal(log.isOpen, true);
  page.tap('cancel');
  assert.equal(log.isOpen, false);
  assert.deepEqual(page.takeSounds(), []);
});

test('after GAME OVER there are three ways out, and no key picks one before they are there', async () => {
  const page = await makeGame({ isCalm: false });
  page.open(GameOverScreen);
  for (let i = 0; i < 13; i += 1) {
    page.tap('confirm');
    page.run(9);
  }
  assert.deepEqual(page.takeSounds(), []);
  assert.deepEqual(page.shown(), []);
  page.run(60);
  assert.deepEqual(page.shown(), ['最後の選択肢に戻る', 'ロード', 'タイトルに戻る']);
  page.tap('cancel');
  for (let i = 0; i < 3; i += 1) {
    page.tap('confirm');
    page.tap('down');
  }
  assert.deepEqual(page.takeSounds().filter(Array.isArray), [['resume'], ['openFiles', 'load'], ['toTitle']]);
});

test('without a choice to go back to there are two', async () => {
  const page = await makeGame({ resumes: false });
  page.open(GameOverScreen);
  page.run(80);
  assert.deepEqual(page.shown(), ['ロード', 'タイトルに戻る']);
});
