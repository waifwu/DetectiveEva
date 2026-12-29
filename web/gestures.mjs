// What a finger does on the picture besides tapping:
//
// - down across the picture: the pause menu, or that of a fight
// - held on the picture: the story runs ahead until it lifts, and a scene can be skipped, like the Ctrl key
// - held in a menu: the way back, like the right button of the mouse
//
// A list lets a finger slide from line to line, the log scrolls, a slider moves, and the loupe follows the finger. So the
// stroke begins beside all these, and a finger that has moved is not held any more.

import { byId, pointOf } from './dom.mjs';

const HOLD = 500; // ms until it counts as held, as long as for a phone's own menus
const TREMBLE = 10; // CSS pixels that a finger moves while it is held
const STROKE = { way: 60, slant: 0.6, time: 800 }; // CSS pixels down, how much of that to a side, and ms

export class Gestures {
  #game;
  #goBack;
  #finger = null; // `{ id, x, y, at, isFree, timer }`
  #skips = false; // the story runs as long as the finger is down
  #isSpent = false; // the finger has done something. What follows of it is no tap

  /** `goBack(target)`: what the right button of the mouse does. */
  constructor(game, goBack) {
    this.#game = game;
    this.#goBack = goBack;
    const on = (type, act) => byId('screen').addEventListener(type, act, { capture: true });
    on('pointerdown', (event) => this.#down(event));
    on('pointermove', (event) => this.#move(event));
    for (const type of ['pointerup', 'pointercancel']) on(type, (event) => this.#up(event));
    on('click', (event) => {
      if (!this.#isSpent || !event.detail) return; // with the keys a click has no `detail`
      this.#isSpent = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    });
    addEventListener('blur', () => this.#letGo());
  }

  #down(event) {
    this.#letGo(); // it may have lifted beside the picture
    if (event.isPrimary) this.#isSpent = false;
    if (event.pointerType === 'mouse' || !event.isPrimary) return; // two fingers zoom the page
    const { desk } = this.#game;
    const { target, pointerId: id, timeStamp: at } = event;
    if (!desk.working || target.closest?.('input')) return;
    this.#finger = {
      id, at, ...pointOf(event),
      isFree: !target.closest?.('.hotspots'),
      timer: setTimeout(() => this.#hold(target), HOLD),
    };
  }

  #move(event) {
    const finger = this.#finger;
    if (event.pointerId !== finger?.id) return;
    const { x, y } = pointOf(event);
    const [side, down] = [Math.abs(x - finger.x), y - finger.y];
    if (Math.hypot(side, down) > TREMBLE) clearTimeout(finger.timer);
    if (!finger.isFree || down < STROKE.way) return;
    finger.isFree = false; // it counts once
    if (side < down * STROKE.slant && event.timeStamp - finger.at < STROKE.time) this.#pause();
  }

  #up(event) {
    if (event.pointerId !== this.#finger?.id) return;
    this.#letGo();
    if (this.#isSpent) event.stopImmediatePropagation(); // or a line that has come under it would be picked
  }

  #letGo() {
    clearTimeout(this.#finger?.timer);
    this.#finger = null;
    if (this.#skips) this.#game.holdSkip(false);
    this.#skips = false;
  }

  /** Where the button for it would be offered as well. */
  #pause() {
    const { menus, canPauseFight } = this.#game;
    if (!canPauseFight && !menus.offersPause) return;
    this.#isSpent = true;
    menus.openPause();
  }

  #hold(target) {
    const game = this.#game;
    if (game.paused || game.isFighting) return;
    if (game.desk.active !== null || game.desk.hidden) this.#goBack(target);
    else if (game.story || game.roll) {
      this.#skips = true;
      game.holdSkip(true);
    } else return;
    this.#isSpent = true;
    this.#finger.isFree = false; // no stroke comes after it
  }
}
