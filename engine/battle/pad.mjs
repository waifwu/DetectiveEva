// The controller as the fights read it (0x271b20, 0x272c20): sticks and buttons become a few actions, each with a
// value, "held" and "pressed". Whoever has the controller calls `set` before a step, and the fight calls `step`.
// Addresses are the original's, SLPM_665.74.

const FULL = 10000; // the original counts in whole numbers up to here
const HELD = 8000; // it takes a firm press
const BUTTON = 3000; // lighter ones are none at all

/** What a controller has. Sticks go from -1 to 1, right and down are positive. Buttons go from 0 to 1. */
export const CONTROLS = `lx ly rx ry left right up down triangle circle cross square l1 r1 l2 r2 l3 r3 start select`.split(' ');

const STICKS = new Set(['lx', 'ly', 'rx', 'ry']);
const alone = (names) => Object.fromEntries(names.map((name) => [name, [[name, 1]]]));

/** `[control, sign]` for each action (0x268860). The one that is out the farthest counts, among equals the first. */
const ACTIONS = {
  moveX: [['lx', 1], ['left', -1], ['right', 1]],
  moveY: [['ly', 1], ['up', -1], ['down', 1]],
  lookX: [['rx', 1]],
  lookY: [['ry', 1]],
  lock: [['l1', 1], ['r1', 1]],
  grab: [['l2', 1], ['r2', 1]],
  ...alone(CONTROLS.slice(CONTROLS.indexOf('triangle'))),
};

const AT_REST = Object.freeze({ value: 0, held: 0, pressed: false });

export class Pad {
  #raw = {};
  #actions = {};
  #shaking = 0; // steps left

  /** How the motors run, `{ large, small, frames }` with strengths from 0 to 1, or null. A new blow is a new object. */
  rumble = null;

  /** All that is held now. What isn't mentioned is let go. */
  set(state) {
    this.#raw = {};
    for (const [name, value] of Object.entries(state)) this.#raw[name.toLowerCase()] = Math.trunc(value * FULL);
  }

  /** Once a step. "Pressed" is true only in the step in which it begins. */
  step() {
    const before = this.#actions;
    this.#actions = Object.fromEntries(Object.entries(ACTIONS).map(([name, controls]) => {
      const value = this.#read(controls);
      const held = Math.abs(value) > HELD ? Math.sign(value) : 0;
      return [name, { value, held, pressed: held !== 0 && held !== (before[name]?.held ?? 0) }];
    }));
    if (this.#shaking > 0) this.#shaking -= 1;
    else this.rumble = null;
  }

  #read(controls) {
    let farthest = 0;
    for (const [name, sign] of controls) {
      const value = this.#raw[name] ?? 0;
      if (!STICKS.has(name) && Math.abs(value) < BUTTON) continue;
      if (Math.abs(value) > Math.abs(farthest)) farthest = value * sign;
    }
    return farthest;
  }

  #get(name) { return this.#actions[name] ?? AT_REST; }

  /** The left stick or the cross of arrows, `[right, down]`. Not shortened: arrows give 1.41 in a corner. */
  get stick() { return [this.value('moveX'), this.value('moveY')]; }

  get rightStick() { return [this.value('lookX'), this.value('lookY')]; }

  /** 0 to 1, how firmly it is pressed. */
  value(name) { return this.#get(name).value / FULL; }

  held(name) { return this.#get(name).held !== 0; }

  pressed(name) { return this.#get(name).pressed; }

  shake(rumble) {
    this.rumble = rumble;
    this.#shaking = rumble.frames;
  }
}

/**
 * Input for a test run, as text, in the form of the tool that runs the original. One rule per line, later ones win:
 *   1-60 ly=-1          the left stick up in steps 1 to 60
 *   70 square           a full press for one step
 *   80-85 cross=0.8 L1  # and a comment
 * "2:" before the names means the second controller.
 */
export function parseInput(text) {
  const rules = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.replace(/#.*/, '').trim();
    if (!line) return;
    const found = /^(-?\d+)(?:-(\d+))?\s+(?:(2):\s*)?(.+)$/.exec(line);
    if (!found) throw new Error(`input line ${i + 1}: ${raw}`);
    const [, from, to = from, second, words] = found;
    const state = {};
    for (const word of words.split(/\s+/)) {
      const [name, value = '1'] = word.split('=');
      if (!CONTROLS.includes(name.toLowerCase()) || !Number.isFinite(Number(value))) throw new Error(`input line ${i + 1}: ${word}`);
      state[name.toLowerCase()] = Number(value);
    }
    rules.push({ from: Number(from), to: Number(to), pad: second ? 1 : 0, state });
  });
  return rules;
}

/** What a controller holds in step `t`, for `Pad.set`. */
export function padAt(rules, t, pad = 0) {
  const now = rules.filter((rule) => rule.pad === pad && t >= rule.from && t <= rule.to);
  return Object.assign({}, ...now.map(({ state }) => state));
}
