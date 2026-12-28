// What keys and a gamepad mean in a fight, as the state of the original's controller: the sticks from -1 to 1, right and
// down positive, and the buttons from 0 to 1. Nothing here knows the page, so it runs in tests.
//
// The place of a key counts and not its letter (`event.code`), see the table in specs/control.md 12.

import { actionsOf, buttonFor } from './pad-bindings.mjs';

const STICKS = ['lx', 'ly', 'rx', 'ry'];
const BUTTONS = ['square', 'cross', 'circle', 'triangle', 'l1', 'r1', 'l2', 'r2', 'start'];

/** The buttons of the right hand, everywhere the same. */
const HAND = { KeyJ: 'square', KeyK: 'cross', KeyL: 'circle', KeyI: 'triangle' };
const USUAL = { ...HAND, Space: 'l2', KeyE: 'l2', KeyU: 'r2', KeyO: 'r1', Enter: 'circle' };
const START = { KeyP: 'start', Escape: 'start' };

const WASD = { KeyW: [0, -1], KeyA: [-1, 0], KeyS: [0, 1], KeyD: [1, 0] };
const IJKL = { KeyI: [0, -1], KeyJ: [-1, 0], KeyK: [0, 1], KeyL: [1, 0] };
const ARROWS = { ArrowUp: [0, -1], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowRight: [1, 0] };
const NEXT_TARGET = { ...ARROWS, Comma: [-1, 0], Period: [1, 0] };
/** The bow of the cello, by the right stick: two keys a little, two all the way. */
const BOW = { KeyA: [-1, 0], KeyS: [-0.6, 0], KeyK: [0.6, 0], KeyL: [1, 0] };

const FULL = 1;
const SLOW = 0.6; // walks. From 0.9 on everybody runs
/** With the hammer the stick turns her by up to 2 degrees in a step (0x33b740), far too many for a tap on a key. */
const LEAN = { first: 0.1, step: 1 / 60 };

/**
 * The modes. `left` and `right` are the sticks, `buttons` the rest. 'fight' is the usual one, 'bow' plays the cello of
 * fight 4, 'shake' and 'stamp' are the two games of fight 13.
 */
const MODES = {
  fight: { left: WASD, right: NEXT_TARGET, buttons: USUAL },
  bow: { left: ARROWS, right: BOW, buttons: { Enter: 'circle' } },
  shake: { left: WASD, right: IJKL, buttons: {} },
  stamp: { left: {}, right: {}, buttons: { ...USUAL, KeyQ: 'l1' } },
};

const LOCK = 'KeyQ';
const SHORT = 20; // steps. A longer press of the lock is one that holds it, as on the original's pad

export const atRest = () => Object.fromEntries([...STICKS, ...BUTTONS].map((name) => [name, 0]));

/** Of several devices the one counts that is moved furthest. */
export function merge(...states) {
  const all = atRest();
  for (const state of states) {
    for (const [name, value] of Object.entries(state)) if (Math.abs(value) > Math.abs(all[name] ?? 0)) all[name] = value;
  }
  return all;
}

export class Keys {
  #down = new Set();
  #fresh = new Set(); // no step has seen them yet
  #ended = new Set(); // let go before a step has seen them: down for one step more
  #lock = { on: false, isDown: false, age: 0, wait: 0 };
  #lean = { side: 0, steps: 0 };

  mode = 'fight';
  aims = false; // with the hammer. Then the left stick goes out bit by bit for as long as its key is down

  /** Whether the key means something in a fight. Then the page must do nothing else with it. */
  knows(code) {
    const { left, right, buttons } = MODES[this.mode];
    return code in left || code in right || code in buttons || code in START || code === LOCK || code.startsWith('Shift');
  }

  /** `hasTarget`: somebody is locked on to. Then the key for it lets go. If not, it looks for somebody again. */
  press(code, { hasTarget = false } = {}) {
    this.#ended.delete(code);
    if (this.#down.has(code)) return;
    this.#down.add(code);
    this.#fresh.add(code);
    if (code === LOCK && this.mode !== 'stamp') this.#pressLock(hasTarget);
  }

  #pressLock(hasTarget) {
    const { on } = this.#lock;
    const lets = on && hasTarget;
    this.#lock = { on: !lets, isDown: true, age: 0, wait: on && !lets ? 1 : 0 }; // the button has to come up in between
  }

  release(code) {
    if (this.#fresh.has(code) && code !== LOCK) {
      this.#ended.add(code);
      return;
    }
    this.#down.delete(code);
    if (code !== LOCK) return;
    if (this.#lock.age > SHORT) this.#lock.on = false;
    this.#lock.isDown = false;
  }

  /** Lets go of everything, the lock too. */
  releaseAll() {
    for (const codes of [this.#down, this.#fresh, this.#ended]) codes.clear();
    this.#lock = { on: false, isDown: false, age: 0, wait: 0 };
  }

  /** Once in every step of the fight, before `read()`. */
  step() {
    for (const code of this.#ended) {
      if (this.#fresh.has(code)) continue;
      this.#down.delete(code);
      this.#ended.delete(code);
    }
    this.#fresh.clear();
    if (this.#lock.isDown) this.#lock.age += 1;
    if (this.#lock.wait > 0) this.#lock.wait -= 1;
    const side = Math.sign(this.#stick(MODES[this.mode].left, FULL)[0]);
    this.#lean = { side, steps: this.aims && side === this.#lean.side ? this.#lean.steps + 1 : 0 };
  }

  read() {
    const { left, right, buttons } = MODES[this.mode];
    const state = atRest();
    const isSlow = this.#down.has('ShiftLeft') || this.#down.has('ShiftRight');
    const lean = this.aims ? Math.min(1, LEAN.first + LEAN.step * this.#lean.steps) : 1;
    [state.lx, state.ly] = this.#stick(left, (isSlow ? SLOW : FULL) * lean);
    [state.rx, state.ry] = this.#stick(right, FULL);
    for (const [code, button] of Object.entries({ ...buttons, ...START })) if (this.#down.has(code)) state[button] = 1;
    if (this.#lock.on && !this.#lock.wait && this.mode === 'fight') state.l1 = 1;
    return state;
  }

  /** Two directions at once are no further out than one. */
  #stick(keys, length) {
    let [x, y] = [0, 0];
    for (const [code, [right, down]] of Object.entries(keys)) {
      if (this.#down.has(code)) [x, y] = [x + right, y + down];
    }
    const out = Math.max(1, Math.hypot(x, y));
    return [(x / out) * length, (y / out) * length];
  }
}

/**
 * For fingers, a button that stays down by itself as long as she carries something, until it is pressed again: the same
 * thumb has to press others in between.
 */
export class Latch {
  #carries = false;
  #isKept = false;
  #isSecond = false; // the press that is on now is the one that lets go

  press() {
    this.#isSecond = this.#isKept;
    this.#isKept = false;
  }

  /** The finger is off it. Gives whether the button comes up. */
  release() {
    if (this.#carries && !this.#isSecond) this.#isKept = true;
    return !this.#isKept;
  }

  /** Once in every step. Gives whether the button comes up now, because she carries nothing any more. */
  step(carries) {
    this.#carries = carries;
    const comesUp = this.#isKept && !carries;
    if (comesUp) this.#isKept = false;
    return comesUp;
  }
}

/** The buttons of the original for the actions of a fight, see pad-bindings.mjs. */
export const ORIGINALS = {
  punch: 'square', kick: 'cross', guard: 'circle', jump: 'triangle', lock: 'l1', lock2: 'r1', grab: 'l2', grab2: 'r2', pause: 'start',
};
/** By number in the "standard" mapping of the browsers. */
const CROSS_KEYS = { 12: ['ly', -1], 13: ['ly', 1], 14: ['lx', -1], 15: ['lx', 1] };
const CROSS_NAMES = { 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
const HELD = 0.5; // the shoulder buttons L2 and R2 give every value
const DRIFT = 0.12; // a stick at rest is never quite in the middle
const TILT = { least: 0.5, slant: 0.7 }; // for the menus: how far out it counts, and how much of it a second direction needs

const isDown = ({ value = 0, pressed = false } = {}) => pressed || value >= HELD;

/** Whose signs stand on a gamepad, by its `id`: 'gamepad' for a PlayStation's (its maker is 054c), or 'xbox'. As in DEVICES of names.mjs. */
export const signsOf = (id = '') => (/\b0?54c\b|playstation|dualshock|dualsense/i.test(id) ? 'gamepad' : 'xbox');

/** `gamepad` from `navigator.getGamepads()`, or null. In 'bow' its right stick is the bow, as in the original. */
export function readGamepad(gamepad) {
  const state = atRest();
  if (!gamepad?.connected) return state;
  STICKS.forEach((name, i) => {
    const value = gamepad.axes[i] ?? 0;
    if (Math.abs(value) > DRIFT) state[name] = value;
  });
  for (const action of actionsOf('fight')) state[ORIGINALS[action]] = Number(isDown(gamepad.buttons[buttonFor('fight', action)]));
  for (const [i, [name, way]] of Object.entries(CROSS_KEYS)) if (gamepad.buttons[i]?.pressed) state[name] = way;
  return state;
}

/** The same for everything but a fight: the numbers of the buttons that are down, and 'up', 'down', 'left' and 'right'. */
export function heldOf(gamepad) {
  const held = new Set();
  if (!gamepad?.connected) return held;
  gamepad.buttons.forEach((button, i) => { if (isDown(button)) held.add(CROSS_NAMES[i] ?? i); });
  const [x = 0, y = 0] = gamepad.axes;
  const least = Math.max(TILT.least, TILT.slant * Math.max(Math.abs(x), Math.abs(y)));
  if (Math.abs(x) > least) held.add(x < 0 ? 'left' : 'right');
  if (Math.abs(y) > least) held.add(y < 0 ? 'up' : 'down');
  return held;
}

/** Which of the MODES a fight is in. */
export function modeOf(fight) {
  if (fight.id === 4) return 'bow';
  const { hud } = fight;
  if (hud.some(({ kind, isShown }) => kind.startsWith('AnalogStick') && isShown)) return 'shake';
  return hud.some(({ kind, button, isComing }) => kind === 'Continuation' && (button || isComing)) ? 'stamp' : 'fight';
}
