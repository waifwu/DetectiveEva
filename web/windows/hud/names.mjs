// What the controls of a fight are called, by what the player has in hand. All words of the page about them take the names
// from here, so that they say what has to be pressed and not what a PlayStation 2 had. The keys themselves stand in
// pad-keys.mjs.

import { language } from '../../../engine/translation.mjs';
import { isUsual, signOf } from '../../pad-bindings.mjs';
import { ORIGINALS } from '../../pad-keys.mjs';

const NAMES = {
  keys: {
    shown: 'key',
    run: 'hold W, A, S or D', steer: 'press W, A, S or D',
    move: 'WASD', walk: 'Shift', punch: 'J', kick: 'K', guard: 'L', jump: 'I', grab: 'Space', lock: 'Q', next: '← →',
    pause: 'Esc', confirm: 'Enter', special: 'W + L + Space', aim: 'A, D', shake: 'WASD and IJKL',
    stamp: 'QEUO, IJKL', farLeft: 'A', left: 'S', right: 'K', farRight: 'L', walkAside: '← ↑ ↓ →',
  },
  touch: {
    shown: 'button',
    run: 'push the stick', steer: 'push the stick',
    move: 'Stick', walk: 'half way', punch: 'Punch', kick: 'Kick', guard: 'Guard', jump: 'Jump', grab: 'Grab', lock: 'Lock',
    next: 'Next', pause: 'Pause', confirm: 'A tap', special: 'Stick up + Guard + Grab', aim: 'Stick', shake: 'Stick and buttons',
    stamp: 'Buttons', farLeft: 'Far left', left: 'Left', right: 'Right', farRight: 'Far right', walkAside: 'Stick',
  },
  /** For any gamepad. What its buttons are called stands below. */
  gamepad: {
    shown: 'button',
    run: 'push the left stick', steer: 'push the left stick',
    move: 'Left stick', walk: 'half way', next: 'Right stick', aim: 'Left stick',
    shake: 'Both sticks', stamp: 'All eight buttons', farLeft: 'Right stick left', left: 'a little', right: 'a little',
    farRight: 'Right stick right', walkAside: 'Left stick',
  },
};

/** What stands on the buttons for fingers, by the English. In Japanese it is English, like all that the page itself says. */
const SPANISH_BUTTONS = {
  Punch: 'Puño', Kick: 'Patada', Guard: 'Defensa', Jump: 'Salto', Duck: 'Agacharse', Grab: 'Agarrar', Lock: 'Fijar', Next: 'Otro',
  Left: 'Izquierda', Right: 'Derecha', 'Far left': 'Izquierda a fondo', 'Far right': 'Derecha a fondo', Pause: 'Pausa',
};
export const onButton = (english) => (language() === 'es' && SPANISH_BUTTONS[english]) || english;
const onButtons = (names) => names.split(' + ').map(onButton).join(' + ');

/** What the player may have in hand. 'gamepad' is one with the signs of a PlayStation, 'xbox' any other. */
export const DEVICES = ['keys', 'touch', 'gamepad', 'xbox'];

export const isGamepad = (device) => device === 'gamepad' || device === 'xbox';

/** By the button that the player has given it, see pad-bindings.mjs. */
function nameOnGamepad(control, device) {
  const sign = (action) => signOf('fight', action, device);
  switch (control) {
    case 'punch': case 'kick': case 'guard': case 'jump': case 'lock': case 'pause': return sign(control);
    case 'grab': return `${sign('grab')} or ${sign('grab2')}`;
    case 'confirm': return signOf('story', 'confirm', device);
    case 'special': return `Left stick up + ${sign('guard')} + ${sign('grab')}`;
    default: return NAMES.gamepad[control];
  }
}

export function nameOf(control, device = 'keys') {
  if (isGamepad(device)) return nameOnGamepad(control, device);
  return device === 'touch' ? onButtons(NAMES.touch[control]) : NAMES[device][control];
}

/** Puts the names in: `{punch}` becomes J. */
export const fill = (text, device) => text.replace(/\{(\w+)\}/g, (_, name) => nameOf(name, device));

/** What there is for a device, out of one thing for all or one for each. Both kinds of gamepad share theirs. */
export const forDevice = (things, device) => things[device] ?? (device === 'xbox' ? things.gamepad : null) ?? things;

/** Each button of the original, as the player has it. */
const BUTTONS = {
  keys: { square: 'J', cross: 'K', circle: 'L', triangle: 'I', l1: 'Q', l2: 'E', r1: 'O', r2: 'U' },
  touch: { square: 'Punch', cross: 'Kick', circle: 'Guard', triangle: 'Jump', l1: 'Lock', l2: 'Grab', r1: 'A', r2: 'B' },
};
const ACTIONS = Object.fromEntries(Object.entries(ORIGINALS).map(([action, button]) => [button, action]));
export const buttonName = (button, device = 'keys') => (
  isGamepad(device) ? signOf('fight', ACTIONS[button], device) : onButton(BUTTONS[device][button]));

/** Whether the pictures of buttons in the game's windows are right for the player. */
export const hasOriginalButtons = (device) => device === 'gamepad' && isUsual('fight');
