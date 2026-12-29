// The controls of a fight for fingers: a stick and buttons beside or below the picture. They press keys (see pad-keys.mjs),
// so that what a button does is written down only once. The stick gives its own two numbers.

import { language } from '../engine/translation.mjs';
import { byId, el, placeIn } from './dom.mjs';
import { Latch } from './pad-keys.mjs';
import { onButton } from './windows/hud/names.mjs';

/**
 * What stands on a button in English, the key that it presses, and an arrow for those that have a direction. The game's texts
 * name them so, and names.mjs has the Spanish. `says` is for a screen reader, where the name alone says too little.
 */
const BUTTONS = [
  { name: 'Lock', code: 'KeyQ', place: 'lock' },
  { name: 'Grab', code: 'KeyE', place: 'grab' },
  { name: 'Next', code: 'Period', sign: '→', place: 'next', says: { en: 'Lock on to another one', es: 'Cambiar de blanco' } },
  { name: 'Jump', code: 'KeyI', place: 'top' },
  { name: 'Punch', code: 'KeyJ', place: 'left' },
  { name: 'Guard', code: 'KeyL', place: 'right' },
  { name: 'Kick', code: 'KeyK', place: 'bottom' },
];
/** The two that only the stamping of fight 13 asks for: R1 and R2 of the original. */
const SHOULDERS = [
  { name: 'A', code: 'KeyO', place: 'r1' },
  { name: 'B', code: 'KeyU', place: 'r2' },
];
/** The bow of the cello in fight 4: how far, and which way. They have the colours of the arrows that ask for them. */
const BOW = [
  { name: 'Far left', code: 'KeyA', sign: '←', place: 'far' },
  { name: 'Far right', code: 'KeyL', sign: '→', place: 'far' },
  { name: 'Left', code: 'KeyS', sign: '←', place: 'near' },
  { name: 'Right', code: 'KeyK', sign: '→', place: 'near' },
];

const REACH = 0.36; // of the ring, from its middle: there the stick is fully out
const GROUPS = { pad: { en: 'Fight controls', es: 'Controles del combate' }, bow: { en: 'The bow', es: 'El arco' } };
const inWords = (words) => words[language()] ?? words.en;
const GRAB = 'KeyE';
const DUCKS = 1; // Shinji fights this one himself, and covers his head instead (0x33a2e0)

export class TouchPad {
  #keys;
  #stick;
  #knob;
  #finger = null; // the pointer on the stick
  #tilt = [0, 0];
  #latch = new Latch(); // of the button Grab
  #grab;
  #write = []; // for each button and each group: puts its words on it
  #written = null; // the language, and whether there is something to duck
  #isDucking = false;
  #root = byId('touch');

  /** `keys`: the `Keys` to press. `press(code)` and `release(code)`: through the pad, which knows who is locked on to. */
  constructor({ press, release }) {
    this.#keys = { press, release };
    this.#knob = el('span', { class: 'knob' });
    this.#stick = el('div', { class: 'stick', 'aria-hidden': 'true' }, this.#knob);
    const right = this.#makeGroup('pad-buttons', GROUPS.pad, [...BUTTONS, ...SHOULDERS]);
    const bow = this.#makeGroup('pad-buttons pad-bow', GROUPS.bow, BOW);
    this.#root.replaceChildren(this.#stick, right, bow);
    this.#listenToStick();
    this.#root.addEventListener('contextmenu', (event) => event.preventDefault()); // from a long press
  }

  #makeGroup(name, words, buttons) {
    const group = el('div', { class: name, role: 'group' }, ...buttons.map((button) => this.#makeButton(button)));
    this.#write.push(() => group.setAttribute('aria-label', inWords(words)));
    return group;
  }

  #makeButton({ name, code, sign = null, place, says }) {
    const label = el('span');
    const button = el('button', { type: 'button', class: `plate pad-${place}` },
      label, sign && el('span', { class: 'sign', 'aria-hidden': 'true' }, sign));
    this.#write.push(() => {
      const word = onButton(place === 'top' && this.#isDucking ? 'Duck' : name);
      label.textContent = word;
      button.setAttribute('aria-label', says ? inWords(says) : word);
    });
    const letGo = () => {
      button.classList.remove('down');
      this.#keys.release(code);
    };
    const release = () => {
      if (code !== GRAB || this.#latch.release()) letGo();
    };
    const press = () => {
      if (code === GRAB) this.#latch.press();
      button.classList.add('down');
      this.#keys.press(code);
    };
    if (code === GRAB) this.#grab = letGo;
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId); // or a finger that slides off would never let go
      press();
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(type, release);
    button.addEventListener('click', ({ detail }) => { // from the keyboard or a screen reader: a short press
      if (detail) return;
      press();
      setTimeout(release, 100);
    });
    return button;
  }

  #listenToStick() {
    const stick = this.#stick;
    stick.addEventListener('pointerdown', (event) => {
      if (this.#finger !== null) return;
      event.preventDefault();
      this.#finger = event.pointerId;
      stick.setPointerCapture(event.pointerId);
      this.#lean(event);
    });
    stick.addEventListener('pointermove', (event) => {
      if (event.pointerId === this.#finger) this.#lean(event);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      stick.addEventListener(type, ({ pointerId }) => {
        if (pointerId === this.#finger) this.#letGoOfStick();
      });
    }
  }

  /** The finger may leave the ring: the stick stays fully out, and follows its direction. */
  #lean(event) {
    const { x, y } = placeIn(this.#stick, event);
    this.#set(tiltOf((x - 0.5) / REACH, (y - 0.5) / REACH));
  }

  #set([x, y]) {
    this.#tilt = [x, y];
    this.#knob.style.translate = `${x * 36}cqw ${y * 36}cqw`;
  }

  letGo() {
    this.#letGoOfStick();
    this.carry(false);
  }

  #letGoOfStick() {
    this.#finger = null;
    this.#set([0, 0]);
  }

  /** Once in every step: whether she has something in her hands that she carries for long. Then Grab stays pressed. */
  carry(carries) {
    if (this.#latch.step(carries)) this.#grab();
  }

  /** Shows what fight `id` needs in this mode. Null: no fight. */
  show(mode, id = null) {
    if (this.#root.dataset.mode === (mode ?? '')) return;
    this.#root.dataset.mode = mode ?? '';
    this.#root.hidden = mode === null;
    if (mode === null) this.#letGoOfStick();
    else this.#writeWords(id === DUCKS);
  }

  #writeWords(isDucking) {
    const wanted = `${language()} ${isDucking}`;
    if (wanted === this.#written) return;
    this.#written = wanted;
    this.#isDucking = isDucking;
    this.#root.lang = language() === 'es' ? 'es' : 'en';
    for (const write of this.#write) write();
  }

  read() {
    const [lx, ly] = this.#tilt;
    return { lx, ly };
  }
}

/** No further out than 1, in any direction. */
export function tiltOf(x, y) {
  const out = Math.max(1, Math.hypot(x, y));
  return [x / out, y / out];
}
