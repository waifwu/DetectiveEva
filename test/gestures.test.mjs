// What a finger does on the picture, and where it is when the page of a phone lies on its side.
import assert from 'node:assert/strict';
import test from 'node:test';

import { placeOf, pointOf } from '../web/dom.mjs';
import { Gestures } from '../web/gestures.mjs';

globalThis.window = globalThis;
const world = new EventTarget();
globalThis.addEventListener = world.addEventListener.bind(world);

const HOTSPOT = '.hotspots';

/** A page whose picture begins at 100, 50 and is as large as the game's. Turned, it stands on its side. */
function setUp(t, { isTurned = false, game = {} } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const rect = isTurned ? { left: 100, top: 50, width: 480, height: 640 } : { left: 100, top: 50, width: 640, height: 480 };
  const screen = Object.assign(new EventTarget(), { getBoundingClientRect: () => rect });
  globalThis.document = {
    getElementById: () => screen,
    documentElement: { classList: { contains: (name) => isTurned && name === 'turned' } },
  };
  const calls = [];
  new Gestures({
    paused: false, isFighting: false, canPauseFight: false, story: {}, roll: null,
    desk: { working: true, active: null, hidden: false },
    menus: { offersPause: true, openPause: () => calls.push('pause') },
    holdSkip: (on) => calls.push(on ? 'skip' : 'read'),
    ...game,
  }, () => calls.push('back'));
  for (const type of ['pointerup', 'click']) screen.addEventListener(type, () => calls.push(type)); // comes after
  let now = 0;
  const send = (type, [x, y] = [0, 0], { on = null, detail = 1, ...more } = {}) => {
    const event = Object.assign(new Event(type, { cancelable: true }), {
      pointerId: 1, isPrimary: true, pointerType: 'touch', clientX: x, clientY: y, ...more,
    });
    Object.defineProperties(event, {
      target: { value: { closest: (names) => (on && names.includes(on) ? {} : null) } },
      timeStamp: { value: now },
      detail: { value: detail },
    });
    screen.dispatchEvent(event);
  };
  const wait = (ms) => {
    now += ms;
    t.mock.timers.tick(ms);
  };
  const lift = () => {
    send('pointerup');
    send('click');
  };
  return { calls, send, wait, lift };
}

test('a tap goes through as it is', (t) => {
  const { calls, send, wait, lift } = setUp(t);
  send('pointerdown', [200, 200]);
  wait(200);
  send('pointermove', [205, 203]);
  lift();
  wait(1000);
  assert.deepEqual(calls, ['pointerup', 'click']);
});

test('a stroke down opens the pause menu once, and is no tap', (t) => {
  const { calls, send, wait, lift } = setUp(t);
  const stroke = (from, to, options) => {
    send('pointerdown', from, options);
    wait(100);
    send('pointermove', to, options);
    send('pointermove', [to[0], to[1] + 80], options);
    lift();
    return calls.splice(0);
  };
  assert.deepEqual(stroke([200, 100], [210, 180]), ['pause']);
  assert.deepEqual(stroke([200, 100], [280, 170]), ['pointerup', 'click']); // too much to the side
  assert.deepEqual(stroke([200, 300], [200, 200]), ['pointerup', 'click']); // up
  assert.deepEqual(stroke([200, 100], [210, 180], { on: HOTSPOT }), ['pointerup', 'click']); // slides along a list
  assert.deepEqual(stroke([200, 100], [210, 180], { pointerType: 'mouse' }), ['pointerup', 'click']);
});

test('nothing opens where the button for it would not stand either', (t) => {
  const { calls, send, lift } = setUp(t, { game: { menus: { offersPause: false, openPause: () => assert.fail() } } });
  send('pointerdown', [200, 100]);
  send('pointermove', [200, 200]);
  lift();
  assert.deepEqual(calls, ['pointerup', 'click']);
});

test('a finger that is held skips the text until it lifts', (t) => {
  const { calls, send, wait, lift } = setUp(t);
  send('pointerdown', [200, 200]);
  wait(499);
  assert.deepEqual(calls, []);
  wait(1);
  assert.deepEqual(calls, ['skip']);
  lift();
  assert.deepEqual(calls, ['skip', 'read']);
  send('pointerdown', [200, 200]); // the next one is a tap again
  lift();
  assert.deepEqual(calls.slice(2), ['pointerup', 'click']);
});

test('in a menu it leads back, but not from a slider', (t) => {
  const { calls, send, wait, lift } = setUp(t, { game: { desk: { working: true, active: {}, hidden: false } } });
  for (const [on, expected] of [[HOTSPOT, ['back']], ['input', ['pointerup', 'click']]]) {
    send('pointerdown', [200, 200], { on });
    wait(600);
    lift();
    assert.deepEqual(calls.splice(0), expected, on);
  }
  send('pointerdown', [200, 200]);
  send('pointermove', [200, 215]); // it scrolls, or looks for its line
  wait(600);
  lift();
  assert.deepEqual(calls.splice(0), ['pointerup', 'click']);
  send('pointerdown', [200, 200]);
  send('pointerdown', [300, 300], { pointerId: 2, isPrimary: false }); // two zoom the page
  wait(600);
  assert.deepEqual(calls, []);
});

test('in a fight only the stroke counts, and with the plain menus nothing', (t) => {
  const fight = setUp(t, { game: { isFighting: true, canPauseFight: true } });
  fight.send('pointerdown', [200, 100]);
  fight.wait(600);
  fight.lift();
  fight.send('pointerdown', [200, 100]);
  fight.send('pointermove', [200, 170]);
  fight.lift();
  assert.deepEqual(fight.calls, ['pointerup', 'click', 'pause']);
  t.mock.timers.reset();
  const plain = setUp(t, { game: { desk: { working: false, active: null, hidden: false } } });
  plain.send('pointerdown', [200, 200]);
  plain.wait(600);
  plain.lift();
  assert.deepEqual(plain.calls, ['pointerup', 'click']);
});

test('on a page that lies on its side everything goes by the picture', (t) => {
  const { calls, send, lift } = setUp(t, { isTurned: true });
  // Its upper left corner is at the right above, and down is to the left.
  assert.deepEqual(placeOf({ clientX: 580, clientY: 50 }), { x: 0, y: 0 });
  assert.deepEqual(placeOf({ clientX: 340, clientY: 690 }), { x: 640, y: 240 });
  const [a, b] = [pointOf({ clientX: 500, clientY: 100 }), pointOf({ clientX: 420, clientY: 110 })];
  assert.deepEqual([b.x - a.x, b.y - a.y], [10, 80]);
  send('pointerdown', [500, 300]);
  send('pointermove', [420, 305]);
  lift();
  assert.deepEqual(calls, ['pause']);
});

test('a finger that has been held makes no stroke any more', (t) => {
  const { calls, send, wait, lift } = setUp(t);
  send('pointerdown', [200, 100]);
  wait(500);
  send('pointermove', [205, 180]);
  lift();
  assert.deepEqual(calls, ['skip', 'read']);
});

test('the mouse clicks at once after a finger whose click never came', (t) => {
  const { calls, send, lift } = setUp(t);
  send('pointerdown', [200, 100]);
  send('pointermove', [205, 180]);
  send('pointercancel');
  send('pointerdown', [200, 100], { pointerType: 'mouse' });
  lift();
  assert.deepEqual(calls, ['pause', 'pointerup', 'click']);
});

test('a finger that lifted beside the picture is not held when the next one comes', (t) => {
  const { calls, send, wait, lift } = setUp(t);
  send('pointerdown', [200, 100]);
  wait(300);
  send('pointerdown', [200, 100], { pointerId: 2 });
  wait(300);
  assert.deepEqual(calls, []);
  send('pointerup', [200, 100], { pointerId: 2 });
  send('click');
  wait(1000);
  assert.deepEqual(calls, ['pointerup', 'click']);
});
