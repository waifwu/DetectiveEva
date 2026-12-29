// The player's hands in a fight: brings keys, a gamepad and fingers together into `arena.pad`, and shakes the gamepad.
// What each of them means stands in pad-keys.mjs. For the gamepad everywhere else see menu-pad.mjs.

import { byId } from './dom.mjs';
import { actionOn } from './pad-bindings.mjs';
import { Keys, ORIGINALS, atRest, heldOf, merge, modeOf, readGamepad, signsOf } from './pad-keys.mjs';
import { TouchPad } from './touch-pad.mjs';

const HAMMER = 302; // of fight 11
const GRABS = 12; // her state for the half second in which she reaches out, see engine/battle/states.mjs
const TAP = 3; // steps that a press lasts which is over before anybody could see it
const coarse = matchMedia('(pointer: coarse)');
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export class FightPad {
  #keys = new Keys();
  #touch;
  #taps = new Map(); // by button: steps left
  #fight = null;
  #mode = 'fight';
  #device = coarse.matches ? 'touch' : 'keys';
  #gamepad = null; // its number
  #down = new Map(); // by the number of each gamepad: what was down on it the last time, see `heldOf`
  #shaken = null; // what the motors were told last
  #spent = new Set(); // the numbers of its buttons that a menu has taken, until they come up
  #start = 0; // START in the step before

  /** Gets the number of the next button of a gamepad that is pressed, instead of what it does otherwise. Or null. */
  asks = null;

  constructor() {
    this.#touch = new TouchPad({ press: (code) => this.press(code), release: (code) => this.release(code) });
    addEventListener('pointerdown', ({ pointerType }) => {
      if (pointerType === 'touch') this.#device = 'touch';
    }, { capture: true });
    addEventListener('gamepaddisconnected', ({ gamepad }) => {
      if (gamepad.index !== this.#gamepad) return;
      this.#gamepad = null;
      this.#start = 0; // it may have gone with START down
      this.#device = 'keys';
      if (this.#fight?.canPause) this.tap('start'); // the player can't go on without it
    });
  }

  /** What the player plays with now, one of DEVICES in windows/hud/names.mjs, for the words on the page. */
  get device() {
    return this.#device;
  }

  // Keys

  /** Whether a key belongs to the fight. */
  knows(code) {
    return this.#keys.knows(code);
  }

  /** By `event.code`. */
  press(code) {
    this.#keys.press(code, { hasTarget: Boolean(this.#fight?.arena.camera?.lockTarget) });
  }

  /** From the keyboard itself, and not by a finger. */
  type(code) {
    this.takeKeys();
    this.press(code);
  }

  /** The player has the keyboard under the hands. */
  takeKeys() {
    this.#device = 'keys';
  }

  release(code) {
    this.#keys.release(code);
  }

  /** A short press of one button, for a click on the picture or on the page. */
  tap(button) {
    this.#taps.set(button, TAP);
  }

  /** The page has lost the keyboard: whatever was held is not any more. */
  letGo() {
    this.#keys.releaseAll();
    this.#touch.letGo();
  }

  // The fight

  /** Before every step of the story. `fight`: story.battle, or null. */
  step(fight) {
    if (fight !== this.#fight) {
      this.letGo();
      this.#fight = fight;
    }
    if (!fight) {
      this.#taps.clear();
      return;
    }
    this.#mode = modeOf(fight);
    this.#keys.mode = this.#mode;
    this.#keys.aims = Boolean(fight.bowling?.isAiming);
    const { held, state: does } = fight.arena.player ?? {};
    this.#touch.carry(held?.n === HAMMER || (does === GRABS && Boolean(fight.bowling))); // so a tap takes the hammer up
    this.#keys.step();
    const state = merge(this.#keys.read(), this.#touch.read(), this.#readForFight(), this.#takeTaps());
    fight.arena.pad?.set?.(state);
    // In the original it is the player's mind that sees START, so there is no pause while a script has the word.
    if (state.start > this.#start) fight.pause();
    this.#start = state.start;
    this.#shake(fight.arena.pad?.rumble);
  }

  #takeTaps() {
    const state = {};
    for (const [button, left] of this.#taps) {
      state[button] = 1;
      if (left > 1) this.#taps.set(button, left - 1);
      else this.#taps.delete(button);
    }
    return state;
  }

  /**
   * The one on which something went down last. What is always down on another one doesn't count, nor a stick that only rests
   * badly. The browser shows a gamepad only once a button has been pressed. Null if there is none.
   */
  #findGamepad() {
    const gamepads = [...navigator.getGamepads?.() ?? []].filter((gamepad) => gamepad?.connected);
    const down = new Map(gamepads.map((gamepad) => [gamepad.index, heldOf(gamepad)]));
    for (const [index, held] of down) {
      if ([...held].some((one) => !this.#down.get(index)?.has(one))) this.#gamepad = index;
    }
    this.#down = down;
    const gamepad = gamepads.find(({ index }) => index === this.#gamepad) ?? gamepads.at(-1) ?? null;
    if (down.get(gamepad?.index)?.size) this.#device = signsOf(gamepad.id);
    return gamepad;
  }

  /** What a gamepad does in the fight, without the button that has just ended the pause: it would strike a blow. */
  #readForFight() {
    const gamepad = this.#findGamepad();
    const state = readGamepad(gamepad);
    const held = heldOf(gamepad);
    for (const button of this.#spent) {
      if (!held.has(button)) this.#spent.delete(button);
      else if (actionOn('fight', button)) state[ORIGINALS[actionOn('fight', button)]] = 0;
    }
    return state;
  }

  /** For the menus and the story: what is down on it now, see `heldOf`. */
  held() {
    const held = heldOf(this.#findGamepad());
    for (const button of this.#spent) if (!held.has(button)) this.#spent.delete(button);
    return held;
  }

  /** A menu has used a button, by its number. Until it comes up it does nothing in the fight. */
  spend(button) {
    this.#spent.add(button);
  }

  /** Whose signs stand on the gamepad: the one in use, or one that is there. As in DEVICES of names.mjs, 'xbox' if there is none. */
  get signs() {
    if (!['keys', 'touch'].includes(this.#device)) return this.#device;
    return signsOf([...navigator.getGamepads?.() ?? []].find((gamepad) => gamepad?.connected)?.id);
  }

  /** `{ large, small, frames }`, strengths from 0 to 1 (0x339f00). */
  #shake(rumble) {
    if (!rumble?.frames || calm.matches || rumble === this.#shaken) return;
    this.#shaken = rumble;
    const motors = navigator.getGamepads?.()[this.#gamepad]?.vibrationActuator;
    motors?.playEffect?.('dual-rumble', {
      strongMagnitude: rumble.large, weakMagnitude: rumble.small, duration: (rumble.frames / 60) * 1000,
    })?.catch?.(() => {}); // not every one can
  }

  /** Once for every picture. The touch controls are there only for who uses them, and never over a menu. */
  draw({ isFree }) {
    const isShown = Boolean(this.#fight) && isFree && this.#device === 'touch';
    byId('game').classList.toggle('touching', Boolean(this.#fight) && this.#device === 'touch');
    this.#touch.show(isShown ? this.#mode : null, this.#fight?.id);
  }
}
