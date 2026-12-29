// The menus as plain HTML in `#menu`, and the dialogs: for a browser that can't draw the game's windows, for `?plain`
// in the address, and for what has no window, such as the notice of an error.

import { READY } from '../engine/battle/fight.mjs';
import { language, t } from '../engine/translation.mjs';
import { byId, el, placeOf } from './dom.mjs';
import { ExtraPanel } from './extra-panel.mjs';
import { LOOK_SPEED, Look } from './look.mjs';
import { MENUS, chapters, gameOver, notice, title } from './menus.mjs';
import { pauseWays, quickWays } from './pause-ways.mjs';
import { SavePanel } from './save-panel.mjs';
import { SettingsPanel } from './settings-panel.mjs';
import { TITLE_MUSIC } from '../engine/title.mjs';

const MENU_GUARD = 250; // ms in which a click meant for the last line can't pick from a new menu
const GAME_OVER_GUARD = 1900; // until its lettering is half there; the original waits 6 seconds
/** A button that can get the focus: those of the shelves of EXTRA are hidden while a picture is up. */
const USABLE = 'button:enabled:not([hidden], [hidden] *)';
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export class PlainMenus {
  #game;
  #menu = byId('menu');
  #shown = null;
  #since = 0;
  #held = new Set(); // arrow keys that are down while a picture is examined
  #saves;
  #settings;

  /** Which page stands on the title screen: 'title', 'chapters' or 'extra'. */
  page = 'title';
  /** The gallery, the music room and what was cut, once opened from the title. */
  extra = null;
  /** The player's look at a picture, while the story asks for one. */
  look = null;

  constructor(game) {
    this.#game = game;
    this.#saves = new SavePanel({
      save: (slot) => game.save(slot),
      load: (slot) => game.load(slot),
      pack: () => game.packSaves(),
      unpack: (text) => game.readSaveFile(text),
      closed: () => game.story?.request?.type === 'save' && game.story.answer(),
    });
    this.#settings = new SettingsPanel({
      settings: () => game.settings, change: (settings) => game.changeSettings(settings), fullScreen: game.fullScreen,
      changeLanguage: (name) => game.changeLanguage(name),
    });
    this.#menu.addEventListener('click', (event) => {
      const guard = this.#shown === 'gameover' && !calm.matches ? GAME_OVER_GUARD : MENU_GUARD;
      if (event.isTrusted && performance.now() - this.#since < guard) event.stopPropagation();
    }, { capture: true });
    this.#menu.addEventListener('pointermove', (event) => this.extra?.pointAt(placeOf(event).y / 480));
    for (const dialog of document.querySelectorAll('dialog')) {
      // Back to the line, not to a button of the page, which Enter would press again.
      dialog.addEventListener('close', () => {
        if (game.story && (!this.#shown || this.look) && !game.desk.active) byId('screen').focus({ preventScroll: true });
      });
    }
    byId('leaving').addEventListener('close', () => {
      if (byId('leaving').returnValue === 'leave') game.toTitle();
      byId('leaving').returnValue = '';
    });
  }

  /** `wanted` is a request of the story, or 'title', 'chapters', 'extra', 'gameover', 'problem', or null for nothing. */
  show(wanted) {
    this.#shown = wanted?.type === 'save' ? null : wanted;
    this.#since = performance.now();
    this.look = null;
    this.#held.clear();
    byId('screen').classList.toggle('looking', wanted?.type === 'look');
    if (wanted?.type === 'save') {
      this.#menu.replaceChildren();
      this.#saves.open('save');
    } else if (wanted) {
      this.#menu.replaceChildren(typeof wanted === 'string' ? this.#ownMenu(wanted) : this.#storyMenu(wanted));
      if (!this.look) focusFirst(this.#menu);
    } else {
      const hadFocus = this.#menu.contains(document.activeElement);
      this.#menu.replaceChildren();
      if (hadFocus) byId('screen').focus({ preventScroll: true });
    }
  }

  /** A drawn menu may lie over the notice of a fight, such as the files. Then the notice is gone, and comes back after it. */
  set covered(covered) {
    if (this.#menu.hidden === covered) return;
    this.#menu.hidden = covered;
    if (!covered && this.#shown) focusFirst(this.#menu);
  }

  #storyMenu(request) {
    const { story } = this.#game;
    if (request.type !== 'look') {
      const asked = { ...request, isBuilt: READY.has(request.id), isLeftOut: this.#game.leavesOutFights };
      return MENUS[request.type](asked, (value) => this.#game.answer(value), (id) => this.#game.describe(id));
    }
    const answer = (value) => {
      this.look = null; // the story asks for no point any more, though the menu is there until the next step
      this.#game.answer(value);
    };
    this.look = new Look({ story, request, answer });
    return MENUS.look(request, () => this.look?.leave());
  }

  #ownMenu(name) {
    const game = this.#game;
    const resume = game.canResume() && (() => game.resume());
    const load = () => this.openFiles('load');
    const waysOut = game.cut ? [['Back to EXTRA', () => game.toTitle()]] : [
      resume && ['Back to the last choice', resume], ['Load a save', load], ['Title screen', () => game.toTitle()],
    ];
    const turnTo = (page) => () => { this.page = page; };
    switch (name) {
      case 'title':
        game.playTune(TITLE_MUSIC);
        return title({
          resume,
          start: game.reached > 1 ? turnTo('chapters') : () => game.start(),
          load,
          extra: turnTo('extra'),
          options: () => this.openFiles('options'),
        });
      case 'chapters':
        return chapters(game.extras.chapters.slice(1, game.reached + 1), (chapter) => game.start({ chapter }), turnTo('title'));
      case 'extra':
        this.extra = new ExtraPanel({
          extras: game.extras,
          seen: game.seen,
          picture: game.pictures.get,
          music: (n) => game.playTune(n),
          voice: (name) => game.playVoice(name),
          playCut: (entry) => game.playCut(entry),
          cut: game.takeCutBefore(),
          leave: turnTo('title'),
        });
        return this.extra.element;
      case 'gameover': return gameOver(waysOut);
      default: return notice(game.problem, waysOut);
    }
  }

  /** The title screen begins anew, or a story starts. */
  reset() {
    this.page = 'title';
    this.extra = null;
    this.#shown = null; // so that a dialog which closes now gives the focus to the picture
  }

  // The dialogs

  /** `at` is 'save', 'load' or 'options'. */
  openFiles(at) {
    if (at === 'options') this.#settings.open();
    else this.#saves.open(at);
  }

  /** The pause menu as a dialog. What is picked takes its place. */
  openPause() {
    const dialog = byId('pausing');
    byId('pause-ways').replaceChildren(...[...pauseWays(this.#game), ...quickWays(this.#game)].map(({ label, gloss, disabled, go }) => {
      const pick = () => {
        dialog.close();
        go();
      };
      return el('button', { type: 'button', disabled, onclick: pick }, el('span', { lang: language() }, t(label)), ' ', el('small', {}, gloss));
    }));
    dialog.showModal();
  }

  askToLeave() {
    byId('leaving-note').textContent = this.#game.autoSaved
      ? 'CONTINUE on the title screen brings you back to the last choice that was saved.'
      : "No choice has come up since you started or loaded, so CONTINUE won't bring you back here. To keep your place, save first.";
    byId('leaving').showModal();
  }

  // Input

  /** Every step. The arrow keys move the point that is examined. */
  update() {
    this.extra?.update();
    if (!this.look || !this.#held.size) return;
    const pushed = (key) => (this.#held.has(key) ? LOOK_SPEED : 0);
    this.look.move(pushed('ArrowRight') - pushed('ArrowLeft'), pushed('ArrowDown') - pushed('ArrowUp'));
  }

  /** The mouse or a finger is over the picture, in pixels of it. */
  point(x, y) {
    if (this.look) this.look.pointAt(x, y);
    else this.extra?.pointAt(y / 480);
  }

  /** A click on the picture. Gives false if it means nothing to a menu. */
  click(x, y) {
    this.point(x, y); // a tap moves no pointer first
    if (!this.look) return this.press();
    this.look.examine();
    return true;
  }

  /** The confirm key when no button has the focus. Gives false if it means nothing to a menu. */
  press() {
    if (this.#shown !== 'extra') return false;
    this.extra.press();
    return true;
  }

  /** A key went down. Gives false if it means nothing to a menu. */
  key(event) {
    const { key, target } = event;
    const onButton = target.closest?.('button');
    if (this.look) return this.#keyOnPicture(key, onButton);
    if (this.#shown === 'extra' && this.extra.key(event)) return true;
    if (key.startsWith('Arrow')) {
      if (!this.#menu.querySelector(USABLE)) return false;
      // After a panel closed, an arrow key goes back into the menu.
      if (this.#menu.contains(onButton)) this.#moveFocus(onButton, key);
      else focusFirst(this.#menu);
      return true;
    }
    const wayOut = key === 'Escape' && this.#menu.querySelector('[data-answer="-1"], [data-answer="false"]');
    if (!wayOut) return false;
    wayOut.click();
    return true;
  }

  #keyOnPicture(key, onButton) {
    if (key.startsWith('Arrow')) this.#held.add(key);
    else if (key === 'Escape') this.look.leave();
    else if ((key === 'Enter' || key === ' ') && !onButton) this.look.examine();
    else return false;
    return true;
  }

  release(key) {
    this.#held.delete(key);
  }

  releaseAll() {
    this.#held.clear();
  }

  /** Up and down go through the buttons in the same group; left and right jump between groups. */
  #moveFocus(from, key) {
    const group = from.closest('.list, .row, .choices, .commands, .title, .notice, .viewer');
    if (!group) return;
    const all = [...group.querySelectorAll(USABLE)];
    const step = { ArrowDown: 1, ArrowUp: -1 }[key];
    if (step) all[(all.indexOf(from) + step + all.length) % all.length].focus();
    else if (group.matches('.list') && key === 'ArrowRight') this.#menu.querySelector('.row button').focus();
    else if (group.matches('.row')) {
      const next = all[all.indexOf(from) + (key === 'ArrowRight' ? 1 : -1)];
      (next ?? this.#menu.querySelector('.list [aria-current]') ?? from).focus();
    }
  }
}

/** Focuses the menu's main button. A long list scrolls to it; the page stays put. */
function focusFirst(menu) {
  const button = menu.querySelector('[data-first]:not([hidden] *)') ?? menu.querySelector(USABLE);
  button?.focus({ preventScroll: true });
  const list = button?.closest('.list');
  if (!list) return;
  const [row, box] = [button, list].map((node) => node.getBoundingClientRect());
  list.scrollTop += row.top - box.top - (box.height - row.height) / 2;
}
