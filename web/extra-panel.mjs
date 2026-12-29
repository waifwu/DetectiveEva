// EXTRA as plain HTML, for browsers that can't draw the game's windows: the picture gallery, the music room, and what was cut.

import { TITLE_MUSIC } from '../engine/title.mjs';
import { language, pictureAddress, t } from '../engine/translation.mjs';
import { describe, isOpen, thumbnailOf } from './collection.mjs';
import { CUT_PARTS, recordingsOf } from './cut-content.mjs';
import { el } from './dom.mjs';
import { Enlarged } from './enlarged.mjs';
import { back, plate } from './menus.mjs';
import { goRound, pagesOf } from './pages.mjs';

const PER_PAGE = 9;
const COLUMNS = 3;
const SCROLL_STEP = 40;
const touch = matchMedia('(pointer: coarse)');

export class ExtraPanel {
  /**
   * `extras` is what the server read from the disc and `seen` a set of picture flags,
   * or null to open everything. `picture(path)` loads a picture for `viewing`, and
   * `music(n)` plays a tune, or stops it for 0. `playCut(entry)` plays a scene that was cut, `voice(name)` a
   * recording, and `cut` is the `id` of the piece that the player comes back from.
   */
  constructor({ extras, seen, picture, music, voice, playCut, cut = null, leave }) {
    this.extras = extras;
    this.seen = seen;
    this.loadPicture = picture;
    this.music = music;
    this.voice = voice;
    this.playCut = playCut;
    this.leave = () => {
      voice(null);
      leave();
    };
    this.page = 0;
    this.pages = pagesOf(extras.gallery, PER_PAGE);
    /** The picture now filling the screen, an `Enlarged`, or null. */
    this.viewing = null;
    this.playing = null;
    this.element = this.#build(cut);
    this.#turn(0);
  }

  // Building

  #build(cut) {
    this.tabs = [
      this.#tab('gallery', 'CGギャラリー', 'Pictures', !cut),
      this.#tab('music', '音楽鑑賞', 'Music', false),
      this.#tab('cut', '没コンテンツ', 'Cut Content', Boolean(cut), false), // the focus goes to the piece
    ];
    this.caption = el('p', { class: 'caption', lang: language() });
    this.count = el('p', { class: 'count', 'aria-live': 'polite' });
    this.grid = el('div', { class: 'grid', role: 'group', 'aria-label': 'Pictures' });
    const turn = (step, label, name) => el('button', {
      type: 'button', class: `plate turn ${name}`, 'aria-label': label, onclick: () => this.#turn(step),
    });
    this.next = plate('次の絵', 'Next version', () => this.#nextVersion());
    this.versions = el('p', { class: 'plate' });
    this.taller = el('p', { class: 'plate' }, touch.matches ? 'Tap low or high to see the rest.' : 'Move up or down to see the rest.');
    this.status = el('p', { class: 'notice plate', role: 'status', hidden: true });
    this.spoken = el('p', { class: 'unseen', 'aria-live': 'polite' });
    this.viewer = el('div', { class: 'viewer', hidden: true }, this.taller, this.versions, this.next,
      plate('閉じる', 'Close', () => this.close(), { 'data-close': '' }));
    this.shelves = el('div', { class: 'extra' },
      el('div', { class: 'top' },
        el('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Extras' }, ...this.tabs),
        back(() => this.leave())),
      el('section', { id: 'gallery', role: 'tabpanel', 'aria-labelledby': 'gallery-tab', hidden: Boolean(cut) },
        this.caption, this.count, this.grid,
        turn(-1, 'Previous page', 'before'), turn(1, 'Next page', 'after')),
      el('section', { id: 'music', role: 'tabpanel', 'aria-labelledby': 'music-tab', hidden: true },
        el('div', { class: 'tunes', role: 'group', 'aria-label': 'Music' }, ...this.extras.music.map((tune) => this.#tune(tune)))),
      el('section', { id: 'cut', role: 'tabpanel', 'aria-labelledby': 'cut-tab', hidden: !cut },
        el('div', { class: 'pieces', role: 'group', 'aria-label': 'Cut content' }, ...CUT_PARTS.flatMap(({ head, entries }) => [
          el('h2', { lang: language() }, t(head)), ...entries.map((entry) => this.#piece(entry, cut)),
        ]))));
    return el('div', { class: 'extras' }, this.shelves, this.status, this.viewer, this.spoken);
  }

  #tab(name, label, gloss, selected, first = selected) {
    return plate(label, gloss, () => this.#choose(name), {
      id: `${name}-tab`, role: 'tab', 'aria-controls': name, 'aria-selected': String(selected),
      tabindex: selected ? '0' : '-1', 'data-first': first,
    });
  }

  #tune({ number, tune, name }) {
    return el('button', {
      type: 'button', lang: language(), 'aria-pressed': 'false', 'data-tune': tune, onclick: () => this.#play(tune),
    }, el('span', { class: 'number' }, String(number)), ' ', t(name));
  }

  /** The fights and the evidence can't be shown here: they need the drawn windows. */
  #piece(entry, cut) {
    const { id, label, gloss, pictures, codes, fight, item } = entry;
    const needsWindows = Boolean(fight || item);
    const about = el('small', {}, needsWindows ? `${gloss}. The plain menus can't show it` : gloss);
    const names = codes === undefined ? [] : recordingsOf(entry, this.extras.unheard);
    let heard = 0;
    const tellHeard = () => { about.textContent = `${gloss}: ${heard} / ${names.length}${heard ? `, ${names[heard - 1]}` : ''}`; };
    if (codes !== undefined) tellHeard();
    const pick = () => {
      if (needsWindows || (codes !== undefined && !names.length)) return;
      if (pictures) this.#view({ ...entry, name: gloss });
      else if (codes === undefined) this.playCut(entry);
      else {
        this.voice(names[heard % names.length]);
        heard = (heard % names.length) + 1;
        tellHeard();
      }
    };
    return el('button', {
      type: 'button', 'data-piece': id, 'data-first': id === cut, 'aria-disabled': needsWindows ? 'true' : undefined, onclick: pick,
    }, el('span', { lang: language() }, t(label)), ' ', about);
  }

  #thumbnail(entry) {
    const open = isOpen(entry, this.seen);
    const caption = open ? t(this.extras.chapters[entry.chapter]) : 'Not seen in the story yet';
    const tell = () => {
      this.caption.textContent = caption;
      this.caption.lang = open ? language() : 'en';
    };
    return el('button', {
      type: 'button', 'data-entry': entry.number, 'aria-disabled': open ? undefined : 'true',
      'aria-label': describe(entry, this.seen),
      onfocus: tell, onpointerenter: tell, onclick: () => open && this.#view(entry),
    }, el('img', { src: pictureAddress(`tex/${thumbnailOf(entry, this.seen)}`), alt: '', width: 147, height: 110 }));
  }

  // The tabs

  #choose(name) {
    if (this.#chosenTab.id === `${name}-tab`) return;
    for (const tab of this.tabs) {
      const chosen = tab.id === `${name}-tab`;
      tab.setAttribute('aria-selected', String(chosen));
      tab.tabIndex = chosen ? 0 : -1;
      this.shelves.querySelector(`#${tab.getAttribute('aria-controls')}`).hidden = !chosen;
      if (chosen) tab.focus();
    }
    this.#mark(null);
    this.voice(null);
    this.music(name === 'music' ? 0 : TITLE_MUSIC);
  }

  #turn(step) {
    this.page = goRound(this.page, step, this.pages.length);
    this.grid.replaceChildren(...this.pages[this.page].map((entry) => this.#thumbnail(entry)));
    this.count.textContent = `${this.page + 1} / ${this.pages.length}`;
    this.caption.textContent = '';
  }

  /** Plays a tune until it is picked again. Null is silence. */
  #play(tune) {
    this.#mark(this.playing === tune ? null : tune);
    this.music(this.playing ?? 0);
  }

  #mark(tune) {
    this.playing = tune;
    for (const button of this.shelves.querySelectorAll('[data-tune]')) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.tune) === tune));
    }
  }

  // A picture on the whole screen

  #view(entry) {
    this.viewedFrom = document.activeElement;
    this.viewing = new Enlarged(entry, this.loadPicture);
    this.shelves.hidden = true;
    this.viewer.hidden = false;
    this.#showVersion();
    (this.next.hidden ? this.viewer.querySelector('[data-close]') : this.next).focus();
  }

  #nextVersion() {
    this.viewing.turn();
    this.#showVersion();
  }

  #showVersion() {
    const { at, versions, name } = this.viewing;
    this.next.hidden = versions === 1;
    this.versions.hidden = versions === 1;
    this.versions.textContent = `${at + 1} / ${versions}`;
    this.spoken.textContent = name;
  }

  close() {
    this.viewing = null;
    this.viewer.hidden = true;
    this.status.hidden = true;
    this.spoken.textContent = '';
    this.shelves.hidden = false;
    this.viewedFrom.focus();
  }

  /** Every step while a picture is up: its size is known only once it has loaded. */
  update() {
    const { viewing } = this;
    if (!viewing) return;
    viewing.update();
    this.taller.hidden = !this.isTall;
    const { status } = viewing;
    if (this.status.textContent !== status) this.status.textContent = status;
    this.status.hidden = !status;
  }

  get isTall() {
    return this.viewing.spare > 0;
  }

  /** A click on the picture itself. */
  press() {
    if (this.viewing?.versions > 1) this.#nextVersion();
  }

  /** `part` from 0 to 1 is how far down the pointer is: a tall picture slides to match. */
  pointAt(part) {
    this.viewing?.slide(this.viewing.downAt(part));
  }

  // Keys. True if the key did something here.

  key({ key, target }) {
    if (this.viewing) {
      const step = { ArrowDown: SCROLL_STEP, ArrowUp: -SCROLL_STEP }[key];
      if (key === 'Escape') this.close();
      else if (step && this.isTall) this.viewing.slide(this.viewing.down + step);
      else return false;
      return true;
    }
    if (key === 'Escape') {
      if (this.playing === null) this.leave();
      else this.#play(null);
      return true;
    }
    if (!key.startsWith('Arrow')) return false;
    if (this.tabs.includes(target)) this.#keyOnTab(key, target);
    else if (this.grid.contains(target)) this.#keyOnGrid(key, target);
    else if (target.matches?.('[data-tune]')) this.#keyOnTune(key, target);
    else if (target.closest?.('.pieces')) this.#keyOnPiece(key, target);
    else if (this.element.contains(target)) this.#keyOnSide(key, target);
    else return false;
    return true;
  }

  get #chosenTab() {
    return this.tabs.find((tab) => tab.tabIndex === 0);
  }

  /** Into the shelves from the row above them. */
  #enter() {
    this.shelves.querySelector('[role="tabpanel"]:not([hidden]) :is(.grid, .tunes, .pieces) button').focus();
  }

  #keyOnTab(key, tab) {
    if (key === 'ArrowDown') this.#enter();
    else if (key !== 'ArrowUp') this.tabs[goRound(this.tabs.indexOf(tab), key === 'ArrowRight' ? 1 : -1, this.tabs.length)].click();
  }

  /** Back, and the buttons beside the grid that turn the page. */
  #keyOnSide(key, from) {
    const [before, after] = ['before', 'after'].map((name) => from.classList.contains(name));
    const row = Math.floor(this.grid.children.length / COLUMNS / 2) * COLUMNS;
    if (key === 'ArrowDown' && !before && !after) this.#enter();
    else if (key === 'ArrowRight' && before) this.grid.children[row].focus();
    else if (key === 'ArrowLeft' && after) this.grid.children[Math.min(row + COLUMNS, this.grid.children.length) - 1].focus();
    else if (key === 'ArrowUp' || (key === 'ArrowLeft' && !before)) this.#chosenTab.focus();
  }

  /** Off the left or right side is the next page, in the same row. Up from the top row are the tabs. */
  #keyOnGrid(key, from) {
    const all = [...this.grid.children];
    const at = all.indexOf(from);
    const column = at % COLUMNS;
    const side = { ArrowLeft: -1, ArrowRight: 1 }[key];
    if (!side) {
      const to = at + (key === 'ArrowDown' ? COLUMNS : -COLUMNS);
      if (to < 0) this.#chosenTab.focus();
      else all[to]?.focus();
    } else if (column + side >= 0 && column + side < COLUMNS) {
      all[at + side].focus();
    } else {
      this.#turn(side);
      this.grid.children[at - side * (COLUMNS - 1)].focus();
    }
  }

  #keyOnPiece(key, from) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[key];
    if (!step) return;
    const all = [...this.shelves.querySelectorAll('[data-piece]')];
    const to = all.indexOf(from) + step;
    if (to < 0) this.#chosenTab.focus();
    else all[to]?.focus();
  }

  #keyOnTune(key, from) {
    const all = [...this.shelves.querySelectorAll('[data-tune]')];
    const at = all.indexOf(from);
    const half = Math.ceil(all.length / 2);
    const to = at + { ArrowDown: 1, ArrowUp: -1, ArrowRight: half, ArrowLeft: -half }[key];
    if (to === -1) this.#chosenTab.focus();
    else all[to]?.focus();
  }
}
