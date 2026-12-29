// The gamepad in the menus, in the story and on the title. Over a fight every menu has a way out, and what is pressed there
// does nothing in the fight. And its buttons can be given other things to do.
// Run with: node --test test/
import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';

import { Input } from '../web/input.mjs';
import { OwnMenus } from '../web/own-menus.mjs';
import { actionOn, actionsOf, bind, buttonFor, forgetBindings, isUsual, resetBindings, signOf } from '../web/pad-bindings.mjs';
import { pauseWays } from '../web/pause-ways.mjs';
import { HelpScreen } from '../web/windows/help.mjs';
import { buttonName, hasOriginalButtons, nameOf } from '../web/windows/hud/names.mjs';
import { VolumePage } from '../web/windows/options.mjs';
import { FightPause } from '../web/windows/hud/pause.mjs';
import { wordingOf } from '../web/windows/hud/wordings.mjs';
import { PauseMenu } from '../web/windows/pause.mjs';
import { PLATE } from '../web/windows/plate.mjs';
import { makeDesk } from './bare-desk.mjs';
import { fakeFight } from './fake-fight.mjs';

// The page that the pad wants, with nothing on it

const element = () => Object.assign(new EventTarget(), {
  style: {}, classList: { add() {}, remove() {}, toggle() {} }, append() {}, replaceChildren() {}, setAttribute() {},
});
globalThis.document = { getElementById: element, createElement: element, querySelector: () => null, body: element() };
const kept = new Map();
globalThis.localStorage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) };
globalThis.matchMedia = () => ({ matches: false });
const listeners = []; // for a gamepad that goes, one for each pad
globalThis.addEventListener = (type, listener) => { if (type === 'gamepaddisconnected') listeners.push(listener); };

const NUMBERS = { cross: 0, circle: 1, square: 2, triangle: 3, l1: 4, r2: 7, select: 8, start: 9, l3: 10, up: 12, down: 13, left: 14, right: 15 }; // in the "standard" mapping
const gamepad = { id: 'Wireless Controller (Vendor: 054c)', index: 0, connected: true, axes: [0, 0, 0, 0], buttons: [] };
const hold = (...names) => {
  gamepad.buttons = Array.from({ length: 16 }, (_, i) => {
    const pressed = names.some((name) => NUMBERS[name] === i);
    return { pressed, value: Number(pressed) };
  });
};
const gamepads = [gamepad];
Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => gamepads }, configurable: true });
const { FightPad } = await import('../web/pad.mjs');

beforeEach(() => {
  hold();
  gamepad.axes = [0, 0, 0, 0];
  gamepads.splice(0, Infinity, gamepad);
  kept.clear();
  forgetBindings();
});

const SETTINGS = { textSpeed: 2, autoPause: 2, skip: 2, storyVoice: 9, storyMusic: 5, storyEffects: 5, fightVoice: 9, fightMusic: 5, fightEffects: 5 };

/** A game with a gamepad. `press(name)` holds a button and `tap(name)` lets it go again. `heard` is what reaches the story. */
async function makeGame({ story = null, more = {} } = {}) {
  const page = await makeDesk();
  const { desk } = page;
  const pad = new FightPad();
  const heard = [];
  const say = (name) => () => { heard.push(name); };
  const game = {
    desk, pad, story, plain: { key: () => false }, settings: SETTINGS, canSave: false, roll: null, problem: null, paused: false,
    fullScreen: { isPossible: false, isOn: false }, chart: { isEmpty: true }, title: { ready: true },
    get isFighting() { return Boolean(story?.battle) && !desk.active; },
    wake() {}, press: say('press'), toggleMode: (mode) => heard.push(mode), repeatVoice: say('voice'), quickSave: say('quickSave'),
    ...more,
  };
  game.menus = new OwnMenus(game);
  const input = new Input(game);
  const press = (...names) => {
    hold(...names);
    input.readGamepad();
    page.run(20);
  };
  const tap = (...names) => {
    press(...names);
    press();
  };
  return Object.assign(page, { game, pad, heard, input, press, tap });
}

/** A fight in its pause. `device`: what the player has in hand. */
async function makePause({ device = 'gamepad', help = [] } = {}) {
  const fight = Object.assign(fakeFight(), { help });
  const page = await makeGame({ story: { battle: fight, variables: { flag: () => false } }, more: { isFightPaused: true } });
  const { game, desk, pad, run } = page;
  if (device === 'gamepad') page.tap('l1');
  pad.step(fight);
  fight.pause();
  const pause = desk.open(new FightPause({ fight, device: () => pad.device, ways: () => pauseWays(game) }));
  game.pauseFight = () => pause.close();
  run(20);
  return Object.assign(page, { fight, pause });
}

/** The story at a line, with everything that it wants from the game. */
const atLine = () => ({ request: null, log: [{ speaker: 'a', lines: ['b'], voice: null }], window: { waiting: true, open: true }, mode: 'normal' });

test('a gamepad gets out of the options again, back to the pause and to the fight', async () => {
  const { desk, fight, pause, tap } = await makePause();
  tap('right');
  tap('right');
  assert.equal(pause.choice.caption, 'Settings');
  tap('circle');
  assert.equal(desk.active.constructor, VolumePage);
  tap('cross'); // to the tabs
  assert.notEqual(desk.active, pause);
  tap('cross');
  assert.equal(desk.active, pause);
  assert.equal(fight.paused, true);
  tap('cross');
  assert.deepEqual([pause.isOpen, fight.paused], [false, false]);
});

test('START ends the pause of a fight, and the buttons that mean something only in the story do nothing', async () => {
  const { pause, heard, tap } = await makePause();
  for (const button of ['square', 'triangle', 'l1', 'r2', 'l3']) tap(button);
  assert.deepEqual([pause.isOpen, heard], [true, []]);
  tap('start');
  assert.equal(pause.isOpen, false);
});

test('the button that ends the pause strikes no blow, but the next press of it does', async () => {
  for (const button of ['cross', 'circle']) { // back, and the first line, which leads back to the fight
    const { fight, pad, input, pause, press } = await makePause();
    press(button);
    assert.equal(pause.isOpen, false);
    for (let i = 0; i < 5; i += 1) {
      input.readGamepad();
      pad.step(fight);
      assert.equal(fight.arena.pad.state[button], 0, button);
    }
    hold();
    pad.step(fight);
    hold(button);
    pad.step(fight);
    assert.equal(fight.arena.pad.state[button], 1, button);
  }
});

test('what is held from before a menu goes on after it, and does nothing in it', async () => {
  const fight = fakeFight();
  const page = await makeGame({ story: { battle: fight, variables: { flag: () => false } } });
  page.press('square', 'circle');
  page.pad.step(fight);
  const pause = page.desk.open(new FightPause({ fight, device: () => page.pad.device, ways: () => pauseWays(page.game) }));
  page.run(20);
  page.press('square', 'circle');
  assert.equal(pause.isOpen, true);
  page.pad.step(fight);
  assert.deepEqual([fight.arena.pad.state.square, fight.arena.pad.state.circle], [1, 1]);
});

test('circle takes the big text of a fight away, and nothing else in the fight comes from the menus', async () => {
  const fight = Object.assign(fakeFight(), { frozen: true });
  const { pad, tap, press, heard } = await makeGame({ story: { battle: fight } });
  pad.step(fight);
  press('circle');
  pad.step(fight);
  assert.equal(fight.arena.pad.state.circle, 1);
  for (let i = 0; i < 5; i += 1) pad.step(fight);
  assert.equal(fight.arena.pad.state.circle, 0); // held on, it is no guard
  tap('select');
  assert.deepEqual(heard, []);
});

test('in the story every button does what it did in the original', async () => {
  const { desk, heard, tap } = await makeGame({ story: atLine() });
  tap('circle');
  tap('l1');
  tap('r2');
  tap('l3');
  assert.deepEqual(heard, ['press', 'voice', 'skip', 'quickSave']);
  tap('start');
  assert.equal(desk.active.constructor, PauseMenu);
  tap('start');
  assert.equal(desk.active, null);
  tap('cross'); // where there is nothing to leave, like Escape
  assert.equal(desk.active.constructor, PauseMenu);
  tap('cross');
  tap('select');
  assert.equal(desk.active.constructor, HelpScreen);
  tap('select');
  assert.equal(desk.active, null);
});

const REPEATS = 90; // steps in which a held key moves the cursor again and again

test('the cross and the stick move the cursor, and a held one goes on', async () => {
  const { desk, input, run, tap, press } = await makeGame({ story: atLine() });
  tap('start');
  tap('down');
  assert.equal(desk.active.choice.index, 1);
  gamepad.axes = [0.2, 0.9, 0, 0];
  input.readGamepad();
  run(1);
  assert.equal(desk.active.choice.index, 2);
  run(REPEATS);
  assert.ok(desk.active.choice.index > 3);
  gamepad.axes = [0, 0.3, 0, 0];
  press();
  const { index } = desk.active.choice;
  run(REPEATS);
  assert.equal(desk.active.choice.index, index);
});

test('START and circle end the logos, and a stopped page hears nothing', async () => {
  const { game, heard, tap } = await makeGame();
  tap('start');
  tap('circle');
  game.paused = true;
  tap('circle');
  assert.deepEqual(heard, ['press', 'press']);
});

test('a button can be given something else to do, and what had it gets the old one', () => {
  assert.equal(isUsual('story'), true);
  assert.equal(bind('story', 'confirm', NUMBERS.cross), null);
  assert.deepEqual([actionOn('story', NUMBERS.cross), actionOn('story', NUMBERS.circle)], ['confirm', 'cancel']);
  assert.equal(isUsual('story'), false);
  assert.equal(isUsual('fight'), true);
  assert.equal(bind('story', 'hint', NUMBERS.l3), null);
  assert.equal(buttonFor('story', 'quickSave'), null);
  assert.equal(bind('story', 'chart', NUMBERS.start), 'pause'); // or there would be none for the pause menu
  assert.deepEqual([buttonFor('story', 'chart'), buttonFor('story', 'pause')], [null, NUMBERS.start]);
  forgetBindings(); // the page is loaded again
  assert.equal(actionOn('story', NUMBERS.cross), 'confirm');
  resetBindings('story');
  forgetBindings();
  assert.equal(isUsual('story'), true);
});

test('what is kept wrong is not used', () => {
  const fight = actionsOf('fight').map((action) => buttonFor('fight', action));
  for (const wrong of [[1, 2], fight.map(() => 1), fight.map((button) => (button === 9 ? null : button)), fight.map((button) => (button === 9 ? 12 : button))]) {
    kept.set('detective-evangelion.gamepad', JSON.stringify({ story: [], fight: wrong }));
    forgetBindings();
    assert.equal(isUsual('fight'), true, `${wrong}`);
  }
});

test('the menus and the fights go by the changed buttons, and everything names them', async () => {
  bind('story', 'confirm', NUMBERS.cross);
  bind('fight', 'punch', NUMBERS.r2);
  const { heard, tap } = await makeGame({ story: atLine() });
  tap('cross');
  assert.deepEqual(heard, ['press']);
  const fight = fakeFight();
  const pad = new FightPad();
  hold('r2');
  pad.step(fight);
  assert.deepEqual([fight.arena.pad.state.square, fight.arena.pad.state.r2], [1, 0]);
  assert.deepEqual(['punch', 'grab', 'confirm'].map((name) => nameOf(name, 'gamepad')), ['R2', 'L2 or □', '×']);
  assert.deepEqual(['punch', 'grab', 'confirm'].map((name) => nameOf(name, 'xbox')), ['RT', 'LT or X', 'A']);
  assert.equal(buttonName('square', 'gamepad'), 'R2');
  assert.equal(hasOriginalButtons('gamepad'), false); // the pictures and texts of the original are wrong now
  assert.match(wordingOf('次は攻撃、パンチ系の攻撃は□ボタン', 'gamepad'), /Ｒ２ボタン/);
  assert.equal(signOf('story', 'hint', 'xbox'), '—');
});

test('the help opens with the buttons of the gamepad, and a line of it takes the next one that is pressed', async () => {
  const { desk, tap } = await makeGame({ story: atLine() });
  tap('select');
  const help = desk.active;
  assert.equal(desk.caption, 'Circle: confirm or advance to the next line');
  tap('down');
  tap('down');
  assert.equal(desk.caption, 'Triangle: open the log to reread or replay earlier lines');
  tap('circle');
  assert.match(desk.caption, /^Press a button/);
  tap('l1');
  assert.equal(desk.caption, 'L1: open the log to reread or replay earlier lines');
  assert.deepEqual([actionOn('story', NUMBERS.l1), actionOn('story', NUMBERS.triangle)], ['log', 'voice']);
  tap('circle');
  tap('down'); // leaves it as it is, and moves on
  assert.equal(desk.caption, 'Square: open files and options');
  tap('cross');
  assert.equal(help.isOpen, false);
});

test('a button that is needed is not given away, and the usual ones come back', async () => {
  const page = await makeGame({ story: atLine() });
  const { desk, tap } = page;
  tap('select');
  tap('left'); // back to the page with more for the keys
  tap('left');
  tap('left');
  tap('left');
  assert.equal(desk.caption, 'L3: quick save without confirmation');
  tap('down');
  tap('down');
  assert.equal(desk.caption, 'No button: get a hint about what to do next');
  tap('circle');
  tap('cross');
  assert.match(desk.caption, /^Press a button/);
  assert.equal(buttonFor('story', 'hint'), null);
  tap('l3');
  assert.equal(desk.caption, 'L3: get a hint about what to do next');
  page.click('初期設定');
  assert.equal(isUsual('story'), true);
  assert.equal(desk.active.constructor, HelpScreen);
});

test('from the pause of a fight its buttons can be changed, and the pause shows them', async () => {
  const { desk, pause, tap, game } = await makePause();
  tap('left');
  tap('left');
  assert.match(pause.choice.caption, /how to change them/);
  tap('circle');
  assert.equal(desk.active.constructor, HelpScreen);
  assert.equal(desk.caption, 'Square: punch or throw what you’re holding');
  tap('circle');
  tap('triangle');
  tap('cross');
  assert.equal(desk.active, pause);
  const texts = pause.windows.flatMap(({ areas }) => [...areas.values()].flatMap(({ lines }) => lines.map(({ text }) => text)));
  assert.ok(texts.includes('△'));
  assert.equal(nameOf('punch', 'gamepad'), '△');
  assert.equal(game.pad.asks, null);
});

test('the line for the buttons comes and goes with the gamepad, also in the middle of the pause, and the help names them', async () => {
  const text = '次は攻撃、パンチ系の攻撃は□ボタン';
  const { pause, pad, tap, run, shown } = await makePause({ device: 'keys', help: [text] });
  const help = () => pause.windows.find(({ n }) => n === 59).areas.get(300).lines.map((line) => line.text).join('/');
  const usual = ['戦闘に戻る', '戦闘をスキップ', 'オプション', 'タイトルに戻る'];
  const plates = () => pause.windows.filter(({ n }) => n === PLATE).length;
  assert.deepEqual([pad.device, shown(), plates(), help()], ['keys', usual, 4, wordingOf(text, 'keys')]);
  tap('left');
  assert.equal(pad.device, 'gamepad');
  assert.deepEqual([shown(), plates(), help()], [usual.toSpliced(3, 0, 'ボタン確認'), 5, text]);
  assert.equal(pause.choice.caption, 'Back to the title', 'the cursor stays on its line');
  tap('left');
  assert.match(pause.choice.caption, /how to change them/);
  pad.takeKeys();
  run(20);
  assert.deepEqual([shown(), plates()], [usual, 4]);
  assert.match(pause.caption, /goes on/, 'or goes back to the first one');
});

test('a gamepad that goes pauses the fight, but no press is kept for one that stands already or is not to be paused', () => {
  const goes = (prepare) => {
    const fight = fakeFight();
    const pad = new FightPad();
    hold('square');
    pad.step(fight);
    hold();
    prepare(fight);
    listeners.at(-1)({ gamepad });
    fight.paused = false;
    fight.frozen = false;
    for (let i = 0; i < 5 && !fight.paused; i += 1) pad.step(fight);
    return fight.paused;
  };
  assert.equal(goes(() => {}), true);
  assert.equal(goes((fight) => { fight.paused = true; }), false);
  assert.equal(goes((fight) => { fight.frozen = true; }), false);
});

test('a gamepad that goes with START down pauses the fight, too', () => {
  const fight = fakeFight();
  const pad = new FightPad();
  fight.frozen = true;
  hold('start');
  pad.step(fight); // nothing can be paused yet
  fight.frozen = false;
  pad.step(fight);
  assert.equal(fight.paused, false);
  gamepads.length = 0;
  listeners.at(-1)({ gamepad });
  pad.step(fight);
  assert.equal(fight.paused, true);
});

test('a second gamepad that lies there takes nothing from the first, until something is pressed on it', () => {
  const buttons = (...down) => Array.from({ length: 16 }, (_, i) => ({ pressed: down.includes(i), value: Number(down.includes(i)) }));
  const other = { id: 'Xbox 360 Controller', index: 1, connected: true, axes: [0, 0, 0, 0], buttons: buttons() };
  gamepads.push(other);
  // Its stick rests badly, or it is no gamepad at all: pedals at their end, or a switch that is on.
  for (const lying of [{ axes: [0.2, 0, 0, 0] }, { axes: [0, -1, 0, 0] }, { buttons: buttons(NUMBERS.l3) }]) {
    Object.assign(other, { axes: [0, 0, 0, 0], buttons: buttons() }, lying);
    const fight = fakeFight();
    const pad = new FightPad();
    const read = () => {
      pad.step(fight);
      const { square, triangle, lx, ly } = fight.arena.pad.state;
      return { square, triangle, lx, ly };
    };
    hold();
    read();
    hold('square');
    assert.deepEqual(read(), { square: 1, triangle: 0, lx: 0, ly: 0 });
    assert.deepEqual([pad.device, [...pad.held()]], ['gamepad', [NUMBERS.square]]);
    hold();
    assert.deepEqual(read(), { square: 0, triangle: 0, lx: 0, ly: 0 });
    gamepad.axes = [0.4, 0, 0, 0]; // walks
    assert.equal(read().lx, 0.4);
    gamepad.axes = [0, 0, 0, 0];

    other.buttons = buttons(NUMBERS.triangle);
    assert.equal(read().triangle, 1);
    assert.equal(pad.device, 'xbox');
  }
});
