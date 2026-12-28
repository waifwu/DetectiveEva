// Which button of a gamepad does what, in the story with all menus and in the fights. The player can change it on the pages
// for the controller in the help (windows/help.mjs), and it is kept in this browser. As long as nobody has, it is as in the
// original. The keys of the keyboard are fixed: see input.mjs and pad-keys.mjs. Nothing here knows the page.
//
// A button has its number in the "standard" mapping of the browsers. The cross and the left stick always move.

import { read, write } from './storage.mjs';

const [BOTTOM, RIGHT, LEFT, TOP, L1, R1, L2, R2, SELECT, START, L3, R3] = Array.from({ length: 12 }, (_, i) => i);
const CROSS = [12, 13, 14, 15];

/** By group, in the order of the pages. Two actions of the original have no button but the ones that are given to them. */
const USUAL = {
  story: {
    confirm: RIGHT, cancel: BOTTOM, log: TOP, files: LEFT, voice: L1, hide: L2, auto: R1, skip: R2, pause: START, help: SELECT,
    quickSave: L3, quickLoad: R3, hint: null, chart: null,
  },
  fight: { punch: LEFT, kick: BOTTOM, guard: RIGHT, jump: TOP, lock: L1, lock2: R1, grab: L2, grab2: R2, pause: START },
};
/** Without these the player couldn't go on, or get back here. */
const NEEDED = new Set(['confirm', 'cancel', 'pause']);

/** What stands on the buttons: on those of a PlayStation, and on any other as on one for the Xbox. */
const SIGNS = {
  gamepad: { ...['×', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3'], 16: 'PS', 17: 'Touchpad' },
  xbox: { ...['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS'], 16: 'Guide', 17: 'Share' },
};
const NONE = '—';

export const canBind = (button) => Number.isInteger(button) && button >= 0 && !CROSS.includes(button);

/** One number for every action, or null, and none twice. */
function isWhole(group, buttons) {
  const names = Object.keys(USUAL[group]);
  const used = buttons.filter((button) => button !== null);
  return buttons.length === names.length && used.every(canBind) && new Set(used).size === used.length
    && names.every((name, i) => buttons[i] !== null || (group === 'story' && !NEEDED.has(name)));
}

function readBindings() {
  const kept = read('gamepad', { story: [], fight: [] });
  return Object.fromEntries(Object.entries(USUAL).map(([group, usual]) => [
    group,
    isWhole(group, kept[group]) ? Object.fromEntries(Object.keys(usual).map((name, i) => [name, kept[group][i]])) : { ...usual },
  ]));
}

let bindings = null;
const all = () => {
  bindings ??= readBindings();
  return bindings;
};
const keep = () => write('gamepad', Object.fromEntries(Object.entries(all()).map(([group, names]) => [group, Object.values(names)])));

/** The names of what can be done, 'story' or 'fight'. */
export const actionsOf = (group) => Object.keys(USUAL[group]);

/** The number of its button, or null. */
export const buttonFor = (group, action) => all()[group][action];

/** What a button does, or null. */
export const actionOn = (group, button) => Object.keys(all()[group]).find((action) => all()[group][action] === button) ?? null;

/**
 * Gives a button to an action. What had it gets the one that is free now. Null if that is done, or the name of an action
 * that would be left without any and needs one: then nothing has changed.
 */
export function bind(group, action, button) {
  const names = all()[group];
  const other = actionOn(group, button);
  const free = names[action];
  if (other && other !== action) {
    if (free === null && NEEDED.has(other)) return other;
    names[other] = free;
  }
  names[action] = button;
  keep();
  return null;
}

export function resetBindings(group) {
  all()[group] = { ...USUAL[group] };
  keep();
}

/** As in the original. */
export const isUsual = (group) => Object.entries(USUAL[group]).every(([action, button]) => all()[group][action] === button);

/** What stands on the button for an action. `device`: 'gamepad' or 'xbox', as in names.mjs. */
export function signOf(group, action, device) {
  const button = buttonFor(group, action);
  return button === null ? NONE : SIGNS[device][button] ?? `${button + 1}`;
}

/** For tests: reads what is kept again. */
export function forgetBindings() {
  bindings = null;
}
