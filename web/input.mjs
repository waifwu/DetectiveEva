// The player's keys and clicks. What is open gets them first: a drawn screen, or a plain menu. The rest goes to the story,
// or to a fight, which has keys of its own: see pad-keys.mjs. Nothing of the following counts in a fight but the pause.
//
// Enter and Space confirm, arrows move. Escape or the right button of the mouse goes back, and where there is no way back
// it opens the pause menu, like P. In the story: Ctrl skips while it is down, A automatic text, S skip, L log, F files,
// V voice again, W hide the windows, H help, T a hint, Q quick save, and R back to it. C opens the flowchart, on the title,
// too. In the options V plays a sample, and at the files E and I take all saves into
// a file and back. Scrolling up opens the log, too. The buttons of a gamepad do the same, see menu-pad.mjs.
// Everywhere, also in a fight, Alt and Enter lead to the full screen and back. What fingers do stands in gestures.mjs.

import { followBack } from './app.mjs';
import { byId, placeOf } from './dom.mjs';
import { Gestures } from './gestures.mjs';
import { MenuPad } from './menu-pad.mjs';
import { FilePage } from './windows/files.mjs';
import { VolumePage } from './windows/options.mjs';

const KEYS = {
  Enter: 'confirm', ' ': 'confirm', Escape: 'cancel', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
};

/** The keys for what a gamepad can do besides, by the names in pad-bindings.mjs. */
const KEYS_FOR = {
  log: 'l', files: 'f', voice: 'v', hide: 'w', auto: 'a', skip: 's', pause: 'p', help: 'h',
  quickSave: 'q', quickLoad: 'r', hint: 't', chart: 'c',
};

const SKIP = 'Control';
const HOLD = 200; // ms until it counts as held, and not as the beginning of a shortcut of the browser
/** `least`: CSS pixels up until the log opens, a slow notch of a wheel. `line`: pixels of one. `lull`: ms that end a swing. */
const SCROLL = { least: 4, line: 40, lull: 150 };

export class Input {
  #game;
  #gamepad;
  #holding = null; // the timer of the key for Skip
  #swing = { at: -Infinity }; // the scrolling without a pause: `{ at, up, isFree, hasOpened }`

  constructor(game) {
    this.#game = game;
    new Gestures(game, (target) => this.#goBack(target)); // before all others: what it has used is no tap
    this.#gamepad = new MenuPad(game, { press: (action) => this.#take(action), release: (action) => game.desk.release(action) });
    byId('screen').addEventListener('pointermove', (event) => {
      const { x, y } = placeOf(event);
      game.desk.point(x, y);
      game.plain.point(x, y);
    });
    byId('screen').addEventListener('click', (event) => this.#click(event));
    byId('screen').addEventListener('contextmenu', (event) => this.#clickRight(event));
    byId('menu').addEventListener('contextmenu', (event) => { if (!game.problem) this.#clickRight(event); }); // the words of an error can be copied
    // It comes before the log's own listener, which has the wheel while the log is open.
    byId('screen').addEventListener('wheel', (event) => this.#scroll(event), { capture: true, passive: false });
    for (const type of ['click', 'keydown']) addEventListener(type, () => game.wake(), { capture: true });
    addEventListener('keydown', (event) => this.#press(event), { capture: true });
    addEventListener('keyup', ({ key, code }) => {
      game.pad.release(code);
      game.plain.release(key);
      if (key in KEYS) game.desk.release(KEYS[key]);
      if (key === SKIP) this.#letGoOfSkip();
    });
    followBack(() => this.#leave());
    addEventListener('blur', () => {
      game.pad.letGo();
      game.plain.releaseAll();
      game.desk.releaseAll();
      this.#letGoOfSkip();
    });
  }

  /** Once for every picture: a gamepad sends no events. The plain menus don't know it. */
  readGamepad() {
    this.#gamepad.step();
  }

  /** What a button of the gamepad does outside of a fight. */
  #take(action) {
    const game = this.#game;
    const { desk } = game;
    if (!desk.working || game.paused || document.querySelector('dialog[open]')) return;
    game.wake(); // some browsers allow sound from here on
    const isDrawn = desk.active !== null || desk.hidden;
    if (action === 'cancel') this.#goBack(document.body);
    else if (action === 'confirm' || (action === 'pause' && !isDrawn && !game.story && !game.roll)) { // START ends the logos, too
      if (isDrawn) desk.press('confirm');
      else game.press();
    } else if (action in KEYS_FOR) this.#shortcut(KEYS_FOR[action]);
    else if (isDrawn) desk.press(action);
  }

  #click(event) {
    const { desk, plain, paused } = this.#game;
    // Buttons know themselves what to do. The one that was clicked may be gone by now, but it is still on the path.
    if (paused || event.composedPath().some((node) => node.matches?.('.hotspots'))) return;
    const { x, y } = placeOf(event);
    if (!desk.click(x, y) && !plain.click(x, y)) this.#game.press();
  }

  /** A finger that is held does it in its own way, see gestures.mjs. Only with the plain menus it is the browser's. */
  #clickRight(event) {
    if (event.pointerType && event.pointerType !== 'mouse') {
      if (this.#game.desk.working) event.preventDefault();
      return;
    }
    event.preventDefault();
    if (event.ctrlKey || document.querySelector('dialog[open]')) return; // on a Mac that is a click while Skip is held
    if (this.#game.isFighting) this.#game.pauseFight();
    else this.#goBack(event.target);
  }

  /**
   * Scrolling up opens the log. A trackpad goes on sending for a while after the fingers have left it: that neither runs
   * through the log that it has just opened, nor opens one again that was closed meanwhile.
   */
  #scroll(event) {
    const { ctrlKey, deltaX, deltaY, deltaMode, timeStamp } = event;
    if (ctrlKey) return; // zooms the page
    const { menus, paused } = this.#game;
    const isFree = menus.scrollsToLog && !paused;
    if (timeStamp - this.#swing.at > SCROLL.lull) this.#swing = { up: 0, isFree, hasOpened: false };
    const swing = this.#swing;
    swing.at = timeStamp;
    if (!swing.hasOpened) {
      if (!swing.isFree || !isFree) return;
      const isUp = -deltaY > Math.abs(deltaX);
      swing.up = isUp ? swing.up - deltaY * (deltaMode ? SCROLL.line : 1) : 0;
      if (swing.up < SCROLL.least) return;
      swing.hasOpened = true;
      menus.openLog();
    }
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  /** The Back of a phone, from everywhere. Gives false on the title screen, where nothing is left to close. */
  #leave() {
    const dialog = document.querySelector('dialog[open]');
    if (dialog) dialog.close();
    else if (this.#game.isFighting) this.#game.pauseFight();
    else return this.#goBack(document.body);
    return true;
  }

  /** The way back, and where there is none the pause menu. Gives false if there is neither. */
  #goBack(target) {
    const { desk, plain, menus } = this.#game;
    const isDrawn = desk.active !== null || desk.hidden;
    const isUsed = isDrawn ? desk.press('cancel') : plain.key({ key: 'Escape', target });
    desk.release('cancel');
    const { canPause } = menus;
    if (!isUsed) menus.openPause();
    return isUsed || canPause;
  }

  #holdSkip() {
    this.#letGoOfSkip();
    this.#holding = setTimeout(() => this.#game.holdSkip(true), HOLD);
  }

  #letGoOfSkip() {
    if (this.#holding === null) return;
    clearTimeout(this.#holding);
    this.#holding = null;
    this.#game.holdSkip(false);
  }

  #press(event) {
    const game = this.#game;
    if (event.key === 'Enter' && event.altKey && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      if (!event.repeat) game.fullScreen.toggle();
      return;
    }
    if (event.key !== SKIP) this.#letGoOfSkip(); // together with another key it means something else
    else if (!event.repeat) this.#holdSkip();
    const { key, target, repeat } = event;
    const onButton = Boolean(target.closest?.('button'));
    const role = KEYS[key];
    // A key still held from the last line must not press the next menu's button.
    if (role === 'confirm' && repeat) event.preventDefault();
    const isArrow = key.startsWith('Arrow');
    if ((repeat && !isArrow) || event.metaKey || event.ctrlKey || event.altKey) return;
    if (document.querySelector('dialog[open]')) return;
    if (isArrow && target.closest?.('.text')) return; // scrolls a long description
    if (role === 'confirm' && onButton) return; // the browser makes a click of it
    game.pad.takeKeys();
    if (game.isFighting) {
      this.#fight(event);
      return;
    }

    const isDrawn = game.desk.active !== null || game.desk.hidden;
    if (role === 'cancel') {
      event.preventDefault(); // or it closes the plain pause menu, which it has just opened
      this.#goBack(target);
    } else if (isDrawn && role) {
      if (target.type === 'range' && (role === 'left' || role === 'right')) return; // moves the slider
      event.preventDefault();
      if (!repeat) game.desk.press(role);
    } else if (!isDrawn && game.plain.key(event)) {
      event.preventDefault();
    } else if (role === 'confirm') {
      event.preventDefault();
      if (!game.paused && !game.plain.press()) game.press();
    } else if (!repeat) this.#shortcut(key.toLowerCase());
  }

  /** In a fight, space and the like also take away the big text, whether or not they mean something in it. */
  #fight(event) {
    const { pad, story } = this.#game;
    const { code, key, repeat } = event;
    const isKnown = pad.knows(code);
    const isAnswer = story.battle.frozen && KEYS[key] === 'confirm';
    if (!isKnown && !isAnswer) return;
    event.preventDefault();
    if (repeat) return;
    if (isAnswer) pad.tap('circle');
    if (isKnown) pad.type(code);
  }

  /** The same as the lines of the pause menu, without it. */
  #shortcut(key) {
    const game = this.#game;
    switch (key) {
      case 'a': game.toggleMode('auto'); break;
      case 's':
        if (game.canSkipScene) game.skipScene();
        else game.toggleMode('skip');
        break;
      case 'l': game.menus.openLog(); break;
      case 'h': game.menus.openHelp(); break;
      case 'f': game.menus.openFiles(); break;
      case 'v':
        if (game.desk.active instanceof VolumePage) game.desk.active.listen();
        else game.repeatVoice();
        break;
      case 'w': game.menus.toggleWindows(); break;
      case 'e':
      case 'i':
        if (game.desk.active instanceof FilePage) game.desk.active.exchange(key === 'e' ? 'export' : 'import');
        break;
      case 'p': game.menus.openPause(); break;
      case 'q': if (game.story) game.quickSave(); break;
      case 'r': if (game.desk.working) game.menus.askToQuickLoad(); break;
      case 't': game.menus.openHint(); break;
      case 'c': game.menus.openChart(); break;
      default:
    }
  }
}
