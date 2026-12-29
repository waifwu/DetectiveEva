// The wheel and the trackpad on the page: scrolling up opens the log. And the keys that take a big text of a fight away.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Input } from '../web/input.mjs';
import { OwnMenus } from '../web/own-menus.mjs';
import { Keys } from '../web/pad-keys.mjs';
import { HelpScreen } from '../web/windows/help.mjs';
import { LogScreen } from '../web/windows/log.mjs';
import { makeDesk } from './bare-desk.mjs';

let pressKey = null; // of the `Input` made last
globalThis.addEventListener = (type, listener) => { if (type === 'keydown') pressKey = listener; };

/** A story that waits at a line, after eight others. `scroll(deltaY, more)` turns the wheel 10 ms after the last time. */
async function makePage({ story = {}, isAtTitle = false } = {}) {
  const screen = Object.assign(new EventTarget(), {
    style: {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 480 }),
  });
  globalThis.document = { getElementById: () => screen, querySelector: () => null };
  const page = await makeDesk();
  const { desk } = page;
  const log = Array.from({ length: 8 }, (_, i) => ({ speaker: `${i}`, lines: ['a', 'b'], voice: null }));
  const game = {
    desk, roll: null, problem: null, paused: false, sound: { stopVoice() {} },
    story: isAtTitle ? null : { request: null, log, window: { waiting: true, open: true }, ...story },
  };
  game.menus = new OwnMenus(game);
  new Input(game);
  let now = 1000;
  const scroll = (deltaY, { deltaX = 0, deltaMode = 0, ctrlKey = false, after = 10 } = {}) => {
    now += after;
    const event = Object.assign(new Event('wheel', { cancelable: true }), { deltaX, deltaY, deltaMode, ctrlKey });
    Object.defineProperty(event, 'timeStamp', { value: now });
    screen.dispatchEvent(event);
    page.run(1);
    return event.defaultPrevented;
  };
  const isLogOpen = () => desk.active instanceof LogScreen;
  return Object.assign(page, { game, scroll, isLogOpen, first: () => page.shown()[0][0] });
}

const LATER = { after: 400 };

test('scrolling up opens the log, by wheel and by trackpad', async () => {
  for (const [name, turns] of Object.entries({
    'a notch': [[-100]], 'a slow notch on a Mac': [[-4.000244140625]], 'a notch in lines': [[-1, { deltaMode: 1 }]], 'a trackpad': [[-1], [-2], [-3]],
  })) {
    const { scroll, isLogOpen } = await makePage();
    assert.equal(turns.map((turn) => scroll(...turn)).at(-1), true, name);
    assert.ok(isLogOpen(), name);
  }
});

test('other scrolling leaves the log closed', async () => {
  for (const [name, turns] of Object.entries({
    down: [[100], [100]], sideways: [[-20, { deltaX: 90 }]], 'a zoom': [[-100, { ctrlKey: true }]],
    'a touch that trembles': [[-1], [-1], [1], [-1], [-1], [-1, LATER]],
  })) {
    const { scroll, isLogOpen } = await makePage();
    assert.ok(turns.every((turn) => !scroll(...turn)), name);
    assert.equal(isLogOpen(), false, name);
  }
});

test('the swing that opens the log ends there, and the next one scrolls it', async () => {
  const { scroll, first, run, isLogOpen } = await makePage();
  scroll(-60);
  run(40);
  assert.equal(first(), '4');
  for (let i = 0; i < 50; i += 1) assert.equal(scroll(-60), true);
  assert.equal(first(), '4');
  scroll(-100, LATER);
  assert.equal(first(), '3');
  scroll(100, LATER);
  assert.equal(first(), '4');
  assert.ok(isLogOpen());
});

test('what is left of a swing does not open the log again', async () => {
  const { scroll, tap, run, isLogOpen } = await makePage();
  const close = () => {
    tap('cancel');
    run(40);
  };
  scroll(-60);
  run(40);
  close();
  scroll(-60);
  assert.equal(isLogOpen(), false, 'of the one that has opened it');
  scroll(-60, LATER);
  run(40);
  scroll(-60, LATER);
  close();
  scroll(-60);
  assert.equal(isLogOpen(), false, 'of one in the log');
  scroll(-60, LATER);
  assert.ok(isLogOpen());
});

test('it opens the log only where its key does, and not over another menu', async () => {
  for (const type of ['choice', 'command']) {
    const { scroll, isLogOpen } = await makePage({ story: { request: { type } } });
    scroll(-100);
    assert.ok(isLogOpen(), type);
  }
  for (const [name, options] of Object.entries({
    title: { isAtTitle: true }, cutscene: { story: { inCutscene: 101 } }, fight: { story: { battle: {} } },
    'a picture in use': { story: { request: { type: 'look' } } }, 'the question for a save': { story: { request: { type: 'save' } } },
  })) {
    const { scroll, desk } = await makePage(options);
    assert.equal(scroll(-100), false, name);
    assert.equal(desk.active, null, name);
  }
  const { game, scroll, desk, run } = await makePage();
  game.menus.openHelp();
  run(40);
  assert.equal(scroll(-100), false);
  assert.ok(desk.active instanceof HelpScreen);
});

/** Presses a key in a fight, in one of the modes of its keys. Gives what reaches the pad, and whether the page is kept from it. */
async function pressInFight(mode, { key, code }, { frozen = true, repeat = false } = {}) {
  const { game } = await makePage();
  const keys = new Keys();
  keys.mode = mode;
  const heard = [];
  Object.assign(game, {
    isFighting: true,
    pad: { knows: (one) => keys.knows(one), tap: (button) => heard.push(['tap', button]), type: (one) => heard.push(['type', one]), takeKeys() {} },
  });
  game.story.battle = { frozen };
  let isKept = false;
  pressKey({ key, code, repeat, target: {}, preventDefault() { isKept = true; } });
  return { heard, isKept };
}

const SPACE = { key: ' ', code: 'Space' };
const ENTER = { key: 'Enter', code: 'Enter' };

test('Space and Enter take the big text of a fight away, whatever its keys are', async () => {
  for (const mode of ['fight', 'bow', 'shake', 'stamp']) {
    for (const key of [SPACE, ENTER]) {
      const { heard, isKept } = await pressInFight(mode, key);
      assert.deepEqual([heard[0], isKept], [['tap', 'circle'], true], `${key.code} in ${mode}`);
      assert.deepEqual((await pressInFight(mode, key, { repeat: true })).heard, [], 'not while it is held');
    }
  }
});

test('Alt and Enter change to the full screen and back, in a fight as well, and pick nothing', async () => {
  for (const isFighting of [false, true]) {
    const { game } = await makePage();
    const heard = [];
    Object.assign(game, { isFighting, fullScreen: { toggle: () => heard.push('full') }, press: () => heard.push('press') });
    const press = (more) => pressKey({ ...ENTER, altKey: true, target: {}, preventDefault: () => heard.push('kept'), ...more });
    press();
    assert.deepEqual(heard.splice(0), ['kept', 'full']);
    press({ repeat: true });
    assert.deepEqual(heard.splice(0), ['kept']);
    press({ ctrlKey: true });
    assert.deepEqual(heard, []);
  }
});

test('without a big text a key that means nothing in the fight is left to the page', async () => {
  assert.deepEqual(await pressInFight('bow', SPACE, { frozen: false }), { heard: [], isKept: false });
  assert.deepEqual(await pressInFight('bow', { key: 'x', code: 'KeyX' }), { heard: [], isKept: false });
  assert.deepEqual(await pressInFight('fight', SPACE, { frozen: false }), { heard: [['type', 'Space']], isKept: true });
});

test('the right button of the mouse goes back over a plain menu, too, but leaves the words of an error alone', async () => {
  const elements = {};
  globalThis.document = { getElementById: (id) => (elements[id] ??= new EventTarget()), querySelector: () => null };
  const { desk } = await makeDesk();
  const keys = [];
  const game = { desk, problem: null, isFighting: false, menus: {}, plain: { key: ({ key }) => keys.push(key) } };
  new Input(game);
  const clickRight = (id) => !elements[id].dispatchEvent(Object.assign(new Event('contextmenu', { cancelable: true }), { pointerType: 'mouse' }));
  assert.deepEqual([clickRight('screen'), clickRight('menu')], [true, true]);
  assert.deepEqual(keys, ['Escape', 'Escape']);
  game.problem = 'The game stopped.';
  assert.equal(clickRight('menu'), false);
  assert.equal(keys.length, 2);
});
