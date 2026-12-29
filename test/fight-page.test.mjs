// The page's part of a fight: what keys, gamepads and fingers do, the numbers of the windows, what is heard from where,
// what is loaded, and the windows themselves over a fight that a test moves.
// Run with: node --test test/
import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';

import { textWidth } from '../engine/letters.mjs';
import { useTexts } from '../engine/translation.mjs';
import { readTexts } from '../text/texts.mjs';
import { clipsIn, textOfFight } from '../web/fight-files.mjs';
import { hearFrom } from '../web/hearing.mjs';
import { Keys, Latch, atRest, merge, modeOf, readGamepad } from '../web/pad-keys.mjs';
import { levelsOf, partOf } from '../web/settings.mjs';
import { tiltOf } from '../web/touch-pad.mjs';
import { Frame, Page } from '../web/windows/frame.mjs';
import { FightHud } from '../web/windows/hud/fight-hud.mjs';
import { ContinueQuestion } from '../web/windows/hud/continue.mjs';
import { aimOf, captionOf, controlsOf, controlsShown, glossOf } from '../web/windows/hud/glosses.mjs';
import { DEVICES } from '../web/windows/hud/names.mjs';
import {
  HealthBar, SyncBlade, arrowTurn, markedPoint, onRadar, pinPlace, projectPoint, syncDigits,
} from '../web/windows/hud/numbers.mjs';
import { FightPause, SkipFightQuestion } from '../web/windows/hud/pause.mjs';
import { makeDesk } from './bare-desk.mjs';
import { fakeFight } from './fake-fight.mjs';

const spanish = readTexts('es');
afterEach(() => useTexts(null));

const near = (value, wanted, by = 1e-6) => assert.ok(Math.abs(value - wanted) <= by, `${value} is not ${wanted}`);
const allNear = (values, wanted, by) => wanted.forEach((one, i) => near(values[i], one, by));

/** What isn't at rest. */
const moved = (state) => Object.fromEntries(Object.entries(state).filter(([, value]) => value));

// Keys

/** Presses keys in a mode, and gives what the pad has then. */
function press(mode, ...codes) {
  const keys = new Keys();
  keys.mode = mode;
  for (const code of codes) keys.press(code);
  keys.step();
  return moved(keys.read());
}

test('keys stand for the sticks and buttons of the original', () => {
  assert.deepEqual(press('fight', 'KeyW'), { ly: -1 });
  assert.deepEqual(press('fight', 'KeyA', 'KeyD', 'KeyJ', 'Space'), { square: 1, l2: 1 });
  assert.deepEqual(press('fight', 'KeyK', 'KeyL', 'KeyI', 'KeyU', 'KeyO'), { cross: 1, circle: 1, triangle: 1, r2: 1, r1: 1 });
  assert.deepEqual(press('fight', 'ArrowRight'), { rx: 1 });
  assert.deepEqual(press('fight', 'Comma'), { rx: -1 });
  assert.deepEqual([press('fight', 'KeyP'), press('bow', 'Escape')], [{ start: 1 }, { start: 1 }]);
});

test('two directions are as far out as one, and Shift walks', () => {
  const { lx, ly } = press('fight', 'KeyW', 'KeyD');
  allNear([lx, ly], [Math.SQRT1_2, -Math.SQRT1_2]);
  const slow = press('fight', 'KeyW', 'KeyD', 'ShiftLeft');
  near(Math.hypot(slow.lx, slow.ly), 0.6);
});

test('the cello has two keys for a little and two for far', () => {
  assert.deepEqual(['KeyA', 'KeyS', 'KeyK', 'KeyL'].map((code) => press('bow', code).rx), [-1, -0.6, 0.6, 1]);
  assert.deepEqual(press('bow', 'KeyJ'), {});
});

test('fight 13 shakes both sticks, and stamps with eight buttons', () => {
  assert.deepEqual(press('shake', 'KeyA', 'KeyL'), { lx: -1, rx: 1 });
  assert.deepEqual(press('stamp', 'KeyQ', 'KeyE', 'KeyW'), { l1: 1, l2: 1 });
});

test('the key for the lock switches it, and holds it if it is pressed for long', () => {
  const keys = new Keys();
  const isOn = () => Boolean(keys.read().l1);
  const wait = (steps) => { for (let i = 0; i < steps; i += 1) keys.step(); };
  const tap = (hasTarget, steps = 5) => {
    keys.press('KeyQ', { hasTarget });
    wait(steps);
    keys.release('KeyQ');
    wait(1);
  };
  tap(false);
  assert.equal(isOn(), true);
  tap(true);
  assert.equal(isOn(), false);
  tap(false, 30);
  assert.equal(isOn(), false); // it was held, and let go

  tap(false);
  keys.press('KeyQ', { hasTarget: false }); // nobody was found: it looks again
  assert.equal(isOn(), false); // comes up for one step
  wait(1);
  assert.equal(isOn(), true);
});

test('a key that was up again before anybody looked still counts for one step', () => {
  const keys = new Keys();
  const steps = [];
  const next = () => {
    keys.step();
    steps.push(Object.keys(moved(keys.read())).join());
  };
  keys.press('KeyJ');
  keys.release('KeyJ');
  next();
  next();
  keys.press('KeyK');
  next();
  keys.release('KeyK');
  next();
  keys.press('KeyL');
  keys.release('KeyL');
  keys.press('KeyL'); // twice at once: it is held
  next();
  next();
  assert.deepEqual(steps, ['square', '', 'cross', '', 'circle', 'circle']);
});

test('with the hammer a tap on a key turns her a little, and holding it down further and further', () => {
  const keys = new Keys();
  keys.aims = true;
  const lean = (steps) => {
    let sum = 0;
    for (let i = 0; i < steps; i += 1) {
      keys.step();
      sum += keys.read().lx * 2; // degrees (0x33b740)
    }
    return sum;
  };
  keys.press('KeyA');
  assert.ok(Math.abs(lean(6) + 1.7) < 1e-9, 'a tenth of a second');
  keys.release('KeyA');
  assert.equal(lean(3), 0);
  keys.press('KeyD');
  assert.ok(lean(60) > 60, 'a second');
  assert.equal(keys.read().lx, 1);
  keys.release('KeyD');
  keys.press('KeyA');
  assert.ok(lean(1) > -0.21, 'the other way it begins anew');
  keys.aims = false;
  assert.equal(lean(1), -2, 'else she just runs');
});

test('nothing is held any more once the page has lost the keyboard', () => {
  const keys = new Keys();
  for (const code of ['KeyW', 'KeyJ', 'KeyQ', 'Space']) keys.press(code);
  keys.step();
  assert.deepEqual(moved(keys.read()), { ly: -1, square: 1, l1: 1, l2: 1 });
  keys.releaseAll();
  assert.deepEqual(keys.read(), atRest());
});

test('keys that mean nothing in a fight are left to the page', () => {
  const keys = new Keys();
  assert.deepEqual(['KeyW', 'KeyQ', 'Space', 'ShiftRight', 'KeyP', 'KeyF', 'Tab', 'F5'].map((code) => keys.knows(code)),
    [true, true, true, true, true, false, false, false]);
  keys.mode = 'bow';
  assert.deepEqual([keys.knows('KeyJ'), keys.knows('ArrowUp')], [false, true]);
});

// Gamepads and fingers

/** A gamepad in the "standard" mapping, with these buttons pressed. */
const gamepad = ({ axes = [0, 0, 0, 0], pressed = [], values = {} } = {}) => ({
  connected: true, index: 0, axes,
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: values[i] ?? Number(pressed.includes(i)) })),
});

test('a gamepad is read in the standard mapping', () => {
  assert.deepEqual(readGamepad(null), atRest());
  assert.deepEqual(moved(readGamepad(gamepad({ pressed: [0, 1, 2, 3, 4, 5, 9] }))),
    { cross: 1, circle: 1, square: 1, triangle: 1, l1: 1, r1: 1, start: 1 });
  assert.deepEqual(moved(readGamepad(gamepad({ axes: [0.05, -0.8, 0.3, 0.1] }))), { ly: -0.8, rx: 0.3 }); // it drifts
  assert.deepEqual(moved(readGamepad(gamepad({ values: { 6: 0.3, 7: 0.7 } }))), { r2: 1 });
  assert.deepEqual(moved(readGamepad(gamepad({ pressed: [12, 15] }))), { ly: -1, lx: 1 });
  assert.deepEqual(readGamepad({ ...gamepad({ pressed: [0] }), connected: false }), atRest());
});

test('of several devices the one counts that is moved furthest', () => {
  const both = merge({ lx: 0.4, square: 1 }, { lx: -0.9, l2: 1 }, {});
  assert.deepEqual(moved(both), { lx: -0.9, square: 1, l2: 1 });
  assert.equal(Object.keys(both).length, 13);
});

test('a finger can go past the edge of the stick, the stick can not', () => {
  assert.deepEqual(tiltOf(0.3, -0.4), [0.3, -0.4]);
  allNear(tiltOf(3, 4), [0.6, 0.8]);
});

test('for fingers Grab stays pressed while she carries the hammer, until the next press or the throw', () => {
  const latch = new Latch();
  latch.press();
  assert.equal(latch.step(false), false);
  assert.equal(latch.release(), true, 'with nothing in her hands it comes up');
  latch.press();
  latch.step(true);
  assert.deepEqual([latch.release(), latch.release()], [false, false], 'the browser says so twice');
  assert.equal(latch.step(true), false);
  latch.press();
  assert.deepEqual([latch.release(), latch.release()], [true, true]);
  latch.press();
  latch.release();
  assert.equal(latch.step(false), true, 'she has thrown it');
  assert.equal(latch.step(false), false);
});

test('what the fight asks for decides what the keys mean', () => {
  const hud = (...entries) => ({ id: 13, hud: entries });
  assert.equal(modeOf(hud({ kind: 'Gauge' })), 'fight');
  assert.equal(modeOf(hud({ kind: 'AnalogStick', isShown: false })), 'fight');
  assert.equal(modeOf(hud({ kind: 'AnalogStick2', isShown: true })), 'shake');
  assert.equal(modeOf(hud({ kind: 'Continuation', button: null })), 'fight');
  assert.equal(modeOf(hud({ kind: 'Continuation', button: 'l1' })), 'stamp');
  assert.equal(modeOf({ id: 4, hud: [] }), 'bow');
});

// Numbers

test('a hit cuts the bar at once and leaves a red piece, a heal takes ten steps', () => {
  const bar = new HealthBar();
  assert.equal(bar.step(1), false);
  assert.equal(bar.step(0.75), true);
  assert.equal(bar.green, 0.75);
  assert.deepEqual(bar.pieces[0], { from: 0.75, to: 1, alpha: 0.99 });
  assert.equal(bar.step(0.5), true);
  assert.deepEqual([bar.pieces[1].from, bar.pieces[1].to], [0.5, 0.75]);
  for (let i = 0; i < 100; i += 1) bar.step(0.5);
  assert.deepEqual(bar.pieces.map(({ alpha }) => alpha), [0, 0, 0, 0]);

  bar.step(0.7);
  near(bar.green, 0.52);
  for (let i = 0; i < 4; i += 1) bar.step(0.7);
  near(bar.green, 0.6);
  for (let i = 0; i < 5; i += 1) bar.step(0.7);
  near(bar.green, 0.7);
});

test('the fifth hit takes the place of the first', () => {
  const bar = new HealthBar();
  for (const ratio of [1, 0.9, 0.8, 0.7, 0.6, 0.5]) bar.step(ratio);
  assert.deepEqual(bar.pieces.map(({ from }) => from), [0.5, 0.8, 0.7, 0.6]);
});

test('the sync rate has five digits', () => {
  assert.deepEqual(syncDigits(0.431), [0, 4, 3, 1, 0]);
  assert.deepEqual(syncDigits(0), [0, 0, 0, 0, 0]);
  assert.deepEqual(syncDigits(1.6), [1, 6, 0, 0, 0]);
  assert.deepEqual(syncDigits(4), [4, 0, 0, 0, 0]);
});

test('above 100 % the blade opens slowly and closes at once', () => {
  const blade = new SyncBlade();
  assert.equal(blade.step(0.9, true), null);
  assert.equal(blade.step(1.6, false), null); // its window is still opening
  near(blade.step(1.6, true), 0.01 * (Math.PI / 2));
  for (let i = 0; i < 80; i += 1) blade.step(1.6, true);
  near(blade.step(1.6, true), 0.6 * (Math.PI / 2));
  near(blade.step(1.2, true), 0.2 * (Math.PI / 2));
});

const CAMERA = { eye: [0, 0, 100], target: [0, 0, 0], roll: 0, fov: 36 };

test('a point of the world is found in the picture', () => {
  allNear(projectPoint(CAMERA, [0, 0, 0]), [320, 240]);
  assert.equal(projectPoint(CAMERA, [0, 0, 200]), null);
  const edge = Math.atan((36 * Math.PI) / 180) * 100;
  allNear(projectPoint(CAMERA, [edge, 0, 0]), [640, 240]);
  allNear(projectPoint(CAMERA, [0, edge * 0.75, 0]), [320, 0]);
  const [x, y] = projectPoint({ ...CAMERA, roll: 0.2 }, [edge / 2, 0, 0]);
  near(Math.hypot(x - 320, y - 240), 160);
});

test('the lock hangs over the chest of a fighter and the middle of a thing', () => {
  assert.deepEqual(markedPoint({ position: [1, 2, 3], height: 10, type: 5 }), [1, 9, 3]);
  assert.deepEqual(markedPoint({ position: [1, 2, 3], height: 10, type: 3 }), [1, 7, 3]);
});

test('up on the radar is where the camera looks', () => {
  const unit = 17.391304;
  allNear(onRadar(CAMERA, [0, 0, 0], [0, 0, -10 * unit]), [0, -10]);
  allNear(onRadar(CAMERA, [0, 0, 0], [10 * unit, 0, 0]), [10, 0]);
  const east = { eye: [0, 0, 0], target: [1, 0, 0] };
  allNear(onRadar(east, [0, 0, 0], [10 * unit, 0, 0]), [0, -10]);
  allNear(onRadar(CAMERA, [0, 0, 0], [1e5, 0, -5e4]), [112.5, -56.25]); // the edge
  near(arrowTurn(CAMERA, 0), 0);
  near(Math.abs(arrowTurn(CAMERA, Math.PI)), Math.PI);
});

test('the pin goes from right to left, and it gets late after nine tenths', () => {
  assert.deepEqual(pinPlace(0, 100), { x: 116, isLate: false });
  assert.deepEqual(pinPlace(90, 100).isLate, false);
  assert.deepEqual(pinPlace(200, 100), { x: -116, isLate: true });
});

// Sound and files

test('a sound is as loud as it is near, and comes from its side', () => {
  assert.deepEqual(hearFrom(CAMERA, [0, 0, 0]), { gain: 1, pan: 0 });
  near(hearFrom(CAMERA, [0, 0, -2900]).gain, 0.5);
  assert.equal(hearFrom(CAMERA, [0, 0, -4900]).gain, 0);
  near(hearFrom(CAMERA, [500, 0, 100]).pan, 1);
  near(hearFrom(CAMERA, [-500, 0, 100]).pan, -1);
  assert.deepEqual(hearFrom(CAMERA, [0, 0, 100]), { gain: 1, pan: 0 });
});

test('a fight has volumes of its own', () => {
  const settings = { storyVoice: 9, storyMusic: 3, storyEffects: 0, fightVoice: 0, fightMusic: 9, fightEffects: 6 };
  assert.deepEqual([partOf(null), partOf({ battle: null }), partOf({ battle: {} })], ['story', 'story', 'fight']);
  assert.deepEqual(levelsOf(settings, 'fight'), { voice: 0, music: 1, effects: 6 / 9 });
});

test('a fight needs all its scripts, and all clips of whoever is in it', () => {
  const files = ['chr/101/a01/101_001.rp2', 'chr/101/a01/101_020.rp2', 'chr/101/a02/101_003.rp2', 'chr/101/a01/x.txt'];
  assert.deepEqual(clipsIn(files, 101, 1), [1, 20]);
  const scripts = {
    'btl/001/start': '<chrmake n=101 anm=1 player>\n<chrmake n=214>', 'btl/001/end': '<chrmake n=101 anm=1>', 'btl/002/start': 'no',
  };
  const lines = textOfFight(1, scripts, files).split('\n');
  assert.deepEqual(lines.slice(3), ['<chrmake n=101 anm=1 id=-2>', '<chranm n=1>', '<chranm n=20>']);
  assert.ok(!lines.includes('no'));
});

// Words

test('every device has words of its own for every fight', () => {
  for (const device of DEVICES) {
    for (let id = 1; id <= 21; id += 1) {
      const texts = [
        captionOf(id, device), aimOf(id, device) ?? '', glossOf(['死徒を倒せ'], id, device), glossOf(['？'], id, device),
        ...controlsOf(id, device).flatMap(({ control, does }) => [control, does]),
      ];
      for (const text of texts) assert.doesNotMatch(text, /[{}]|undefined|null/, `${device} ${id}: ${text}`);
      assert.ok(controlsOf(id, device).length > 0);
    }
  }
  assert.equal(glossOf(['　死徒を倒せ！'], 1), 'Defeat the Angel. Enter goes on');
});

test('the bowling says that the hammer is disguised and where Unit 02 is', () => {
  for (const device of DEVICES) {
    assert.match(captionOf(10, device), /disguised.*suspicious/);
    assert.match(captionOf(21, device), /red Unit 02 at the station, where the pins came from/);
    assert.match(captionOf(11, device), /two throws/i);
  }
});

// The windows

/** A desk without a page, and `windows(n)`: all that it would draw now, or those with that number. */
async function openDesk({ isCalm } = {}) {
  let drawn = [];
  const page = await makeDesk({ isCalm, draw: (windows) => { drawn = [...windows]; } });
  page.windows = (n = null) => {
    page.desk.draw();
    return drawn.filter((window) => n === null || window.n === n);
  };
  return page;
}

/** A fight with its windows on such a desk. */
async function openFight(options, { isCalm } = {}) {
  const page = await openDesk({ isCalm });
  const fight = fakeFight(options);
  const hud = page.desk.open(new FightHud({ fight }));
  page.before = () => fight.update();
  page.run(2);
  const numbers = () => page.windows().map(({ n }) => n).filter((n) => n !== null).sort((a, b) => a - b);
  return { page, fight, hud, numbers };
}

test('a fight opens the windows that its script made, and closes them at the end', async () => {
  const { page, fight, hud, numbers } = await openFight({ kinds: ['Gauge', 'Talk'] });
  assert.deepEqual(numbers(), [1, 9]);
  fight.talk.call(1);
  fight.talk.show();
  page.run(2);
  assert.deepEqual(numbers(), [1, 8, 9]); // only once somebody speaks
  fight.hud.push({ kind: 'Radar', closing: false }, { kind: 'Unknown', closing: false });
  page.run(2);
  assert.deepEqual(numbers(), [1, 2, 8, 9]);
  assert.match(hud.hint, /^WASD run/);

  fight.result = 1;
  fight.phase = 'end';
  for (const part of fight.hud) part.closing = true;
  page.run(5);
  assert.deepEqual(numbers(), []);
  assert.equal(hud.hint, null);
  hud.close();
  page.run(2);
  assert.deepEqual(page.windows(), []);
  assert.equal(page.desk.soft, null);
});

test('the radar shows an angel only while it is there, or else where its answer to the wave stands', async () => {
  const { page, fight, numbers } = await openFight({ kinds: ['Radar'] }, { isCalm: false });
  const { arena } = fight;
  const angel = arena.find(214);
  angel.away = true; // as at the beginning of fight 5
  const clip = () => page.windows(2)[0].clip.slot;
  page.run(400);
  assert.equal(clip(), 2);
  arena.effects.push({ n: 415, position: [500, 197, -300], clip: { slot: 1, frame: 0, speed: 1, over: false } });
  page.run(2);
  assert.equal(clip(), 4);
  arena.effects.pop();
  page.run(2);
  assert.equal(clip(), 5);
  page.run(400);
  assert.equal(clip(), 2);
  angel.away = false;
  page.run(2);
  assert.equal(clip(), 4);

  assert.deepEqual(numbers(), [2]);
  const wave = { n: 403, position: [0, 0, 0], clip: { slot: 1, frame: 0, speed: 1, over: false } };
  arena.effects.push({ n: 402, position: [0, 0, 0], clip: { slot: 0, over: true } }, wave);
  page.run(2);
  assert.deepEqual(numbers(), [2, 7]);
});

test('only Unit 01 has a sync rate', async () => {
  assert.deepEqual((await openFight({ kinds: ['Gauge'], player: 1 })).numbers(), [1]);
  assert.deepEqual((await openFight({ kinds: ['Gauge'], player: 102 })).numbers(), [1]);
});

test('the lock shows its rings over whom it holds', async () => {
  const { page, fight, numbers } = await openFight({ kinds: [] });
  assert.deepEqual(numbers(), []);
  const [, angel] = fight.arena.fighters;
  fight.arena.camera.lockTarget = angel;
  page.run(3);
  assert.deepEqual(numbers(), [55]);
  const { x, y } = page.windows(55)[0].shift;
  assert.deepEqual([x, y], projectPoint(fight.arena.camera, markedPoint(angel)));
  fight.arena.camera.lockTarget = null;
  page.run(5);
  assert.deepEqual(numbers(), []);
});

test('the pause holds everything, and only START ends it, once it has opened', async () => {
  const { page, fight, hud, numbers } = await openFight({ kinds: ['Gauge'], help: ['１', '２'] }, { isCalm: false });
  page.run(80);
  fight.pause();
  page.run(1);
  assert.deepEqual(numbers(), [1, 9, 58, 59]);
  assert.equal(hud.isPaused, true);
  assert.match(page.told, /^Paused\. .*WASD: Run/);
  hud.resume();
  assert.equal(fight.paused, true); // too early
  const [gauge] = page.windows(1);
  const { frame } = gauge.clip;
  page.run(60);
  assert.equal(gauge.clip.frame, frame);
  assert.ok(page.desk.soft.level > 0);

  page.tap('confirm');
  assert.equal(fight.paused, true);
  page.tap('cancel');
  assert.equal(fight.paused, false);
  page.run(60);
  assert.deepEqual(numbers(), [1, 9]);
  assert.equal(hud.focus, null);
});

test('the pause has a row of its own: on with the fight, give up, options, title', async () => {
  const page = await openDesk();
  const calls = [];
  const way = (label, closes) => ({ label, gloss: label, closes, go: () => { calls.push(label); } });
  const open = () => {
    const fight = { id: 1, help: [], resume: () => calls.push('resume') };
    const pause = page.desk.open(new FightPause({ fight, ways: () => [way('a', true), way('b', false)] }));
    page.run(20);
    return pause;
  };
  let pause = open();
  assert.match(page.caption, /goes on/);
  page.tap('right');
  assert.equal(page.caption, 'b');
  page.tap('confirm');
  assert.deepEqual([calls, pause.isOpen], [['b'], true]);
  page.tap('left');
  page.tap('confirm');
  assert.deepEqual([calls, pause.isOpen], [['b', 'resume', 'a'], false]);
  pause = open();
  page.tap('cancel');
  assert.equal(pause.isOpen, false);
});

for (const language of ['Japanese', 'Spanish']) test(`${language}: on a phone the controls in the pause keep clear of the buttons over the picture`, async () => {
  if (language === 'Spanish') useTexts(spanish);
  const GO_ON = { left: 426, bottom: 76 }; // measured in a window of 390 x 844, where it takes the most of the picture
  for (let id = 1; id <= 21; id += 1) {
    const page = await openDesk();
    page.desk.open(new FightPause({ fight: { id, help: [], resume() {} }, device: () => 'touch' }));
    page.run(2);
    const [{ areas }] = page.windows().filter((window) => window.areas.has('does 0'));
    const seen = [];
    for (const { x, y, size, line, lines } of areas.values()) {
      lines.forEach(({ text }, row) => {
        if (!text) return;
        seen.push(text);
        assert.ok(y + row * line >= GO_ON.bottom || x + textWidth(text, size) <= GO_ON.left, `fight ${id}: ${text}`);
      });
    }
    const wanted = controlsShown(id, 'touch').flatMap(({ control, does }) => [control, does]);
    assert.deepEqual(seen.sort(), wanted.sort());
  }
});

for (const language of ['Japanese', 'Spanish']) test(`${language}: the list of the controls fits into the picture, and its columns stand apart`, async () => {
  if (language === 'Spanish') useTexts(spanish);
  for (const device of DEVICES) {
    for (const id of [1, 2, 3, 4, 5, 6, 8, 10, 11, 12, 13, 14, 15, 16, 19, 20, 21]) {
      const page = await openDesk();
      page.desk.open(new FightPause({ fight: { id, help: [], resume() {} }, device: () => device }));
      page.run(2);
      const [{ areas }] = page.windows().filter((window) => window.areas.has('does 0'));
      const texts = [...areas.values()].flatMap(({ x, y, size, line, lines }) => lines
        .map(({ text }, row) => ({ text, x, y: y + row * line, end: x + textWidth(text, size) })).filter(({ text }) => text));
      for (const one of texts) {
        assert.ok(one.end <= 634, `fight ${id}, ${device}: ${one.text}`);
        for (const other of texts) {
          const isBeside = other !== one && other.y === one.y && other.x >= one.x;
          assert.ok(!isBeside || other.x > one.end, `fight ${id}, ${device}: ${one.text} runs into ${other.text}`);
        }
      }
    }
  }
});

test('in Spanish no line of that list is still English', () => {
  useTexts(spanish);
  for (const device of DEVICES) {
    for (let id = 1; id <= 21; id += 1) {
      const [shown, usual] = [controlsShown(id, device), controlsOf(id, device)];
      assert.equal(shown.length, usual.length);
      shown.forEach(({ control, does }, i) => {
        assert.notEqual(does, usual[i].does);
        assert.doesNotMatch(`${control} ${does}`, /undefined|\b(?:or|and|the|to|up|half|way|Space|Both|All|Buttons)\b/);
      });
    }
  }
});

test('a question over the pause has the picture for itself', async () => {
  const { page, fight, hud } = await openFight({ kinds: ['Gauge'] });
  fight.pause();
  page.run(5);
  const answers = [];
  page.desk.open(new SkipFightQuestion({ answer: (yes) => answers.push(yes) }));
  page.run(5);
  const [word] = page.windows(58);
  assert.deepEqual([hud.isPaused, word.hidden], [false, true]);
  page.run(30);
  page.tap('confirm');
  page.run(5);
  assert.deepEqual([answers, hud.isPaused, word.hidden, fight.paused], [[false], true, false, true]);
});

test('the pause goes with a fight that is given up', async () => {
  const { page, fight, hud, numbers } = await openFight({ kinds: ['Gauge'], help: ['１'] });
  fight.pause();
  page.run(5);
  assert.equal(hud.isPaused, true);
  Object.assign(fight, { paused: false, result: 1, phase: 'end' }); // what `giveUp` does
  page.run(5);
  assert.deepEqual([hud.isPaused, page.desk.holds, numbers()], [false, false, [1, 9]]);
});

test('the options have the picture for themselves, and the fight is as it was after them', async () => {
  const { page, numbers } = await openFight({ kinds: ['Gauge'], player: 1 }, { isCalm: false });
  page.run(20);
  class Plain extends Page {
    static tab = { window: 22, label: '音量調節', gloss: 'Volume' };
  }
  const [gauge] = page.windows(1);
  const options = page.desk.open(new Frame({ name: 'Options', pages: [new Plain()] }));
  page.run(1);
  const { frame } = gauge.clip;
  page.run(10);
  assert.deepEqual([gauge.hidden, gauge.clip.frame], [true, frame]);
  options.close({ atOnce: true });
  page.run(2);
  assert.equal(gauge.hidden, false);
  assert.ok(gauge.clip.frame > frame && gauge.clip.frame <= frame + 2);
  assert.deepEqual(numbers(), [1]);
});

test('a screen reader hears of a big text what to press here', async () => {
  const { page, fight } = await openFight({ kinds: ['Talk'] });
  fight.talk.tell('Ｌ２ボタン・Ｒ２ボタンで「触手をつかむ」ことができます');
  page.run(2);
  assert.equal(page.told, 'You can take hold of the tentacles with Space. Enter goes on');
});

test('a lost fight asks whether to go on, and not before the letters are there', async () => {
  const answers = [];
  const page = await openDesk({ isCalm: false });
  const fades = [];
  const sound = { fadeEffects: (steps) => fades.push(steps) };
  page.desk.open(new ContinueQuestion({ game: { sound }, answer: (yes) => answers.push(yes) }));
  page.run(100);
  page.tap('confirm');
  assert.deepEqual([answers, page.shown(), page.told, fades], [[], [], 'Game over', [100]]);
  page.run(140);
  assert.equal(page.shown().length, 2);
  assert.match(page.caption, /Try this fight again\? Yes/);
  page.tap('confirm');
  assert.deepEqual(answers, [true]);
  page.run(200);
  assert.deepEqual(page.windows(), []);
});

test('the question after a lost fight waits until nothing lies over it', async () => {
  const answers = [];
  const page = await openDesk();
  page.desk.open(new ContinueQuestion({ game: { sound: null }, answer: (yes) => answers.push(yes) }));
  page.run(5);
  page.desk.open(new SkipFightQuestion({ answer: (yes) => answers.push(['skip', yes]) }));
  page.run(100);
  assert.match(page.caption, /^Skip this fight/);
  page.tap('confirm');
  page.run(20);
  assert.match(page.caption, /Try this fight again\? Yes/);
  page.tap('confirm');
  page.run(5);
  assert.deepEqual([answers, page.desk.active], [[['skip', false], true], null]);
});

test('the words of the bowling follow what the player does', async () => {
  const bowling = { way: 0, limit: 100, isAiming: false };
  const { page, fight, hud, numbers } = await openFight({ id: 11, kinds: ['BowlingWindow'], bowling });
  assert.deepEqual(numbers(), [6]);
  fight.arena.player.held = { n: 302 };
  page.run(2);
  assert.deepEqual(numbers(), [6, 11, 53]); // 11: our key on it
  const carry = hud.hint;
  bowling.isAiming = true;
  page.run(5);
  assert.deepEqual(numbers(), [6, 11, 53]);
  assert.notEqual(hud.hint, carry);
});

test('the arrows of the music game come and go with its list', async () => {
  const music = { arrows: [{ lever: 1, x: 277, glows: false }], words: [] };
  const { page, numbers } = await openFight({ id: 4, kinds: ['MusicGameManager'], music });
  assert.deepEqual(numbers(), [3, 5]);
  music.arrows = [];
  music.words = [{ judgement: 2, z: 1000 }];
  page.run(5);
  assert.deepEqual(numbers(), [3, 4]);
});
