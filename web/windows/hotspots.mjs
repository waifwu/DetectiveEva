// Real buttons over the drawn windows, so that everything in them works with mouse, touch, keyboard and
// screen reader. They can't be seen, not even with the focus: what is selected shows in the game's own drawing.
// Their English help is for screen readers.
//
// Every place is a box `[left, top, right, bottom]` in pixels of the 640x480 picture. The element given to
// `Hotspots` has to cover exactly this picture. Several groups can share it, like tabs and the page below.

import { language, t } from '../../engine/translation.mjs';
import { el } from '../dom.mjs';

const SCREEN = { width: 640, height: 480 };
const FINGER = 44; // CSS pixels
const TOUCH = '(pointer: coarse)';

/** Which attribute says that something is the current one, by role. */
const CURRENT = { tab: 'aria-selected', option: 'aria-selected', radio: 'aria-checked', menuitemradio: 'aria-checked' };

const groupsIn = new WeakMap(); // by element: the groups over the same picture must not cover each other
let touched = null; // where the finger came down: `{ group, node, finger }`, or null beside all of them

const overlap = (a, b, side) => a[side] < b[side + 2] && b[side] < a[side + 2];

/**
 * Makes a box big enough for a finger, but at most half the way to its neighbours, and not over the edge.
 * Sideways first: lists have room there. `least` is the size it wants, `[width, height]`.
 */
export function growBox(box, others, least) {
  const grown = [...box];
  const edge = [SCREEN.width, SCREEN.height];
  for (const side of [0, 1]) {
    const across = 1 - side;
    const wanted = Math.max(0, (least[side] - (box[side + 2] - box[side])) / 2);
    const near = others.filter((other) => overlap(grown, other, across));
    const before = near.filter((other) => other[side + 2] <= box[side]).map((other) => (box[side] - other[side + 2]) / 2);
    const after = near.filter((other) => other[side] >= box[side + 2]).map((other) => (other[side] - box[side + 2]) / 2);
    grown[side] -= Math.min(wanted, box[side], ...before);
    grown[side + 2] += Math.min(wanted, edge[side] - box[side + 2], ...after);
  }
  return grown;
}

function setAttribute(node, name, value) {
  if (value === null || value === undefined) node.removeAttribute(name);
  else if (node.getAttribute(name) !== String(value)) node.setAttribute(name, value);
}

function setText(node, text = '') {
  if (node.textContent !== text) node.textContent = text;
}

/**
 * A group of things to pick. `element` covers the picture.
 *
 * - `onpoint(id, item)`: the mouse moved onto it, a finger touched it, or the keyboard went there. Move the cursor
 * - `onleave(id, item)`: the mouse or the focus has left it
 * - `onpick(id, item)`: click, tap, Enter or Space
 * - `onslide(id, value, item)`: a slider was moved
 */
export class Hotspots {
  #parent;
  #group = el('div', { class: 'hotspots' }); // on the page only while there is something in it
  #spots = new Map(); // by id: `{ item, node, control, label, gloss }`
  #quiet = false; // while the focus is moved from here, and not by the player
  #on;

  constructor(element, { onpoint = () => {}, onleave = () => {}, onpick = () => {}, onslide = () => {} } = {}) {
    this.#parent = element;
    this.#on = { point: onpoint, leave: onleave, pick: onpick, slide: onslide };
    if (groupsIn.has(element)) return;
    groupsIn.set(element, new Set());
    const place = () => groupsIn.get(element).forEach((group) => group.#place());
    new ResizeObserver(place).observe(element);
    matchMedia(TOUCH).addEventListener('change', place);
    // It comes before the spot's own listener. Of the finger before this one nobody may have seen where it lifted.
    addEventListener('pointerdown', ({ isPrimary }) => { if (isPrimary) touched = null; }, { capture: true });
  }

  /**
   * Shows these and no others. An `id` that was there before keeps its button, and with it the focus. The Tab key goes
   * through groups in the order in which they were first shown. Items:
   *
   * - `id`, `label` (in the game's words, Japanese or translated), `gloss` (English help), `box`
   * - `current`: the cursor is here. If the focus is in this group, it follows
   * - `disabled`: can be reached, but not picked. `pressed`: true or false for a switch
   * - `role`: of the button, like `tab`, `radio` or `menuitem`
   * - `range`: `{ min, max, value }` makes it a slider. The box is then that of all its steps, each as wide as the others
   *
   * For the group: `name` for screen readers, `role` like `tablist`, `radiogroup` or `menu`. `focus` puts the
   * focus on the current one, for a menu that has just opened.
   */
  show(items, { name, role = 'group', focus = false } = {}) {
    const focused = document.activeElement;
    const hadFocus = this.#group.contains(focused);
    this.#quiet = true;
    const spots = items.map((item) => {
      const known = this.#spots.get(item.id);
      const spot = known && !known.item.range === !item.range ? known : this.#create(item);
      spot.item = item;
      this.#update(spot);
      return spot;
    });
    const nodes = spots.map(({ node }) => node);
    for (const node of [...this.#group.children]) if (!nodes.includes(node)) node.remove();
    // Moving an element would lose the focus, so only those that are not in order are touched.
    nodes.forEach((node, i) => {
      if (this.#group.children[i] !== node) this.#group.insertBefore(node, this.#group.children[i] ?? null);
    });
    this.#spots = new Map(spots.map((spot) => [spot.item.id, spot]));
    setAttribute(this.#group, 'role', role);
    setAttribute(this.#group, 'aria-label', name);
    const groups = groupsIn.get(this.#parent);
    if (!items.length) {
      groups.delete(this);
      this.#group.remove();
    } else if (!groups.has(this)) {
      groups.add(this);
      this.#parent.append(this.#group);
    }
    groups.forEach((group) => group.#place());
    if (focus || hadFocus) this.#focus(spots, focused);
    this.#quiet = false;
  }

  hide() {
    this.show([]);
  }

  /** The id of the one that the keyboard is on, or null. After a click there is none. */
  get focusedId() {
    for (const [id, { control }] of this.#spots) if (control.matches(':focus-visible')) return id;
    return null;
  }

  /** Without a current one it stays where it is. */
  #focus(spots, focused) {
    const goal = spots.find(({ item }) => item.current) ?? spots.find(({ control }) => control === focused) ?? spots[0];
    if (goal) goal.control.focus({ preventScroll: true });
    else this.#parent.focus({ preventScroll: true }); // the picture itself holds it until something else opens
  }

  #create({ id, range }) {
    const label = el('span', { class: 'unseen', lang: language() });
    const gloss = el('span', { class: 'unseen' });
    const control = range ? el('input', { type: 'range' }) : el('button', { type: 'button' }, label, ' ', gloss);
    const node = range ? el('label', {}, label, ' ', gloss, control) : control;
    node.classList.add('hotspot');
    const spot = { node, control, label, gloss };
    const point = () => this.#on.point(id, spot.item);
    // A window that opens under a mouse that lies still doesn't take the cursor.
    node.addEventListener('pointermove', (event) => {
      const moved = event.pointerType === 'mouse' ? event.movementX || event.movementY : event.buttons;
      if (moved && !spot.item.current) point();
    });
    const leave = () => this.#on.leave(id, spot.item);
    node.addEventListener('pointerleave', leave);
    control.addEventListener('blur', leave);
    control.addEventListener('focus', () => {
      if (!this.#quiet && !spot.item.current) point();
    });
    if (range) {
      control.addEventListener('input', () => this.#on.slide(id, control.valueAsNumber, spot.item));
      control.addEventListener('keydown', (event) => {
        if (['ArrowUp', 'ArrowDown'].includes(event.key)) event.preventDefault(); // they go to the next row
      });
    } else {
      this.#followFinger(node, spot, point);
      control.addEventListener('click', () => {
        if (!spot.item.disabled) this.#on.pick(id, spot.item);
      });
      control.addEventListener('keydown', (event) => {
        if (event.repeat && event.key === 'Enter') event.preventDefault(); // held down, it would pick again and again
      });
    }
    return spot;
  }

  /**
   * On a small screen the lines of a list are thinner than a finger. So it may slide on to the right one, which
   * is lit, and picks it when it lifts. Lifted beside all of them, it picks nothing.
   */
  #followFinger(node, spot, point) {
    node.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse') return;
      node.releasePointerCapture(event.pointerId); // or all that follows would come to this one
      touched = { group: this, node, finger: event.pointerId };
      point();
    });
    node.addEventListener('pointerup', (event) => {
      // Where it started, the browser makes a click of it.
      if (event.pointerId !== touched?.finger) return; // a mouse has none, and a second finger is beside the list
      const slid = touched.group === this && touched.node !== node;
      touched = null;
      if (slid && !spot.item.disabled) this.#on.pick(spot.item.id, spot.item);
    });
  }

  #update({ item, node, control, label, gloss }) {
    const words = t(item.label);
    setText(label, words);
    setText(gloss, item.gloss === words ? '' : item.gloss); // the help may say no more than the game's own English
    setAttribute(control, 'aria-disabled', item.disabled ? true : null);
    if (item.range) {
      const { min, max, value } = item.range;
      Object.assign(control, { min, max, step: 1 });
      if (control.valueAsNumber !== value) control.value = value;
      return;
    }
    setAttribute(control, 'role', item.role);
    setAttribute(control, 'aria-pressed', item.pressed);
    const state = CURRENT[item.role];
    if (state) setAttribute(control, state, Boolean(item.current));
    else setAttribute(control, 'aria-current', item.current ? true : null);
  }

  #place() {
    const { clientWidth: width, clientHeight: height } = this.#parent;
    if (!width || !height) return;
    const least = matchMedia(TOUCH).matches ? [(FINGER / width) * SCREEN.width, (FINGER / height) * SCREEN.height] : [0, 0];
    const boxes = [...groupsIn.get(this.#parent)].flatMap((group) => [...group.#spots.values()].map(({ item }) => item.box));
    for (const { item, node, control } of this.#spots.values()) {
      const { box, range } = item;
      const others = boxes.filter((other) => other !== box);
      const hit = growBox(box, others, range ? [0, least[1]] : least); // wider, a slider would not fit its steps
      const { style } = node;
      style.left = `${(hit[0] / SCREEN.width) * 100}%`;
      style.top = `${(hit[1] / SCREEN.height) * 100}%`;
      style.width = `${((hit[2] - hit[0]) / SCREEN.width) * 100}%`;
      style.height = `${((hit[3] - hit[1]) / SCREEN.height) * 100}%`;
      if (range) {
        const step = ((box[2] - box[0]) * (width / SCREEN.width)) / (range.max - range.min + 1);
        control.style.setProperty('--step', `${step}px`); // the handle is one step wide, so that a click lands on its step
      }
    }
  }
}
