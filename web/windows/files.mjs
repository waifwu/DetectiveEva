// The saved games: page 021 with the list 024 or 044, its arrows 049 and the questions 025 (0x2d3be0 to 0x2d8ca0).
//
// The page has two rows for the cursor: the buttons over the list, which say what is done with a file, and the files.
// Mouse, touch and the Tab key reach both.

import { fill, t } from '../../engine/translation.mjs';
import { pagesOf } from '../pages.mjs';
import { chooseFile, download } from '../save-file.mjs';
import { SLOTS, dateOf, deleteSave, hasStorage, lastWritten, linesOf, nameOf, pictureOf, readSave, wideNumber } from '../saves.mjs';
import { CHOSEN } from '../../engine/windows.mjs';
import { Arrows } from './arrows.mjs';
import { Buttons } from './buttons.mjs';
import { Choice, SOUNDS } from './choice.mjs';
import { Page } from './frame.mjs';
import { PLATE, colorPlate, shapePlate } from './plate.mjs';
import { Notice, Question } from './prompts.mjs';

const ON_PAGE = 4;
const PAGES = pagesOf(SLOTS, ON_PAGE);
const SAVED = 80; // the sound for it (0x2dc1a0)
/** Frames in which the music fades out (0x2b20e0). */
export const HUSH = 6;

/** What can be done with a file, and the nodes of its button in 024. */
const DEEDS = [
  { id: 'save', label: 'セーブ', gloss: 'Save', node: 100 },
  { id: 'load', label: 'ロード', gloss: 'Load', node: 101 },
  { id: 'delete', label: 'データ削除', gloss: 'Delete a file', node: 114 },
];

const PAGE_NUMBER = 324;
/** The nodes of the first file on a page, and its first text area. Those of the others follow. */
const FILE = { plate: 106, isNew: 102, frame: 110, areas: 300 };
const AREAS = 6; // for each file:
const PARTS = { name: 0, chapter: 1, quote: 2, date: 3, none: 5 };
/** The picture in a file, counted from the middle of its plate. The original's has to load and comes later than the list. */
const THUMB = { x: -202.3, y: 6, z: -12, width: 57.3, height: 43, fades: true };

const ARROWS = { window: 49, z: 490, names: ['Previous page', 'Next page'], first: 100 };
/** The first arrow lies over the third button in 024, and over the edge of a file in 044. Moved, it can be clicked. */
const ARROW_MOVES = { 24: { x: 83 }, 44: { y: -12 } };

const QUESTION = { window: 25, z: 480 }; // it has a panel for each of the `DEEDS`: green, blue and red

/**
 * Two plates at the lower left, beside the one that leads back: all saves go into a file, or come out of one. The original
 * has its memory cards for that. They look like the way back, and have keys of their own. `panel` is that of the notice.
 */
const EXCHANGE = [
  { id: 'export', key: 'E', label: '書き出し', gloss: 'Export: keep all saves in a file', x: 101, panel: 0 },
  { id: 'import', key: 'I', label: '読み込み', gloss: 'Import: take saves from a file', x: 219, panel: 1 },
];
const EXCHANGE_PLATE = { y: 463, z: -400, width: 112, height: 30, size: 18 };
const PLAIN = [1, 1, 1];

/** One of the two rows of the page: what its `Choice` has to know of a screen. */
class Row {
  #page;
  #name;

  constructor(page, name) {
    this.#page = page;
    this.#name = name;
  }

  get desk() { return this.#page.desk; }
  get isOpen() { return this.#page.isOpen; }
  get ready() { return this.#page.ready; }
  get settled() { return this.#page.settled; }
  get reachable() { return this.#page.reachable; }
  get active() { return this.#page.active && this.#page.row === this.#name; }
  enter() { this.#page.enterRow(this.#name); }
  hurry() { this.#page.hurry(); }
}

/** A picture like those of `Pictures`, but from the address in a save. */
function openPicture(address) {
  const image = new Image();
  const handle = { image, ready: false, missing: false };
  image.src = address;
  image.decode().then(() => { handle.ready = true; }, () => { handle.missing = true; });
  return handle;
}

const countOf = (count) => `${count} ${count === 1 ? 'save' : 'saves'}`;

/** What picking a file will do, in English. */
function helpFor(deed, slot, save) {
  if (!save) return deed === 'save' ? `Save in file ${slot}` : `File ${slot} is empty`;
  if (save.broken && deed === 'load') return `File ${slot} is damaged`;
  const verb = { save: 'Save over', load: 'Load', delete: 'Delete' }[deed];
  return `${verb} file ${slot} (${save.broken ? 'damaged' : dateOf(save)})`;
}

/**
 * `kind`: 'all' for saving, loading and deleting (024), 'load' or 'save' for a list without buttons over it (044).
 * `at`: 'save' or 'load', the button that has the cursor at first.
 */
export class FilePage extends Page {
  static windows = [21, 24, 25, 44, 49, PLATE];
  static tab = { window: 21, label: 'データ', gloss: 'Files' };

  #game;
  #kind;
  #first; // the deed at the start
  #deed;
  #window;
  #arrows;
  #choices = {}; // by the name of the row
  #page;
  #files; // the four on the page, `{ slot, save }`
  #at; // the one under the cursor
  #last; // the slot written last
  #hushed = null; // the tune that has faded out
  #plates = []; // of `EXCHANGE`
  #exchange; // their buttons

  /** Which row has the cursor: 'deeds' or 'files'. */
  row;

  constructor({ game, kind, at }) {
    super();
    this.#game = game;
    this.#kind = kind;
    this.#first = Math.max(0, DEEDS.findIndex(({ id }) => id === (kind === 'all' ? at : kind)));
  }

  open() {
    const hasDeeds = this.#kind === 'all';
    const list = hasDeeds ? 24 : 44;
    this.#window = this.openWindow(list, { z: 500 });
    this.#arrows = this.addButtons(new Arrows(this, {
      turn: (step) => this.#turn(step),
      has: (step) => PAGES[this.#page + step] !== undefined,
    }));
    this.#arrows.open(ARROWS.window, ARROWS).moveNode(ARROWS.first, ARROW_MOVES[list]);
    this.#deed = this.#first;
    this.#last = lastWritten();
    const last = Math.max(0, SLOTS.indexOf(this.#last));
    this.#page = Math.floor(last / ON_PAGE);
    this.#at = last % ON_PAGE;
    this.#fill();
    this.row = hasDeeds ? 'deeds' : 'files';
    this.#choices = {};
    if (hasDeeds) this.#choices.deeds = this.#chooseDeed();
    this.#choices.files = this.#chooseFile();
    this.choice = this.#choices[this.row];
    if (this.#kind !== 'save') this.#openExchange();
  }

  #chooseDeed() {
    return new Choice(new Row(this, 'deeds'), {
      name: 'What to do with a file',
      role: 'radiogroup',
      sideways: true,
      follow: false, // or the mouse would change it on the way to the files
      index: this.#deed,
      items: DEEDS.map(({ label, gloss, node }) => ({ label, gloss, role: 'radio', box: () => this.#window.restBox(node) })),
      light: (index) => {
        if (index !== -1 && index !== this.#deed) {
          this.#deed = index;
          this.#choices.files.change({ items: this.#items }); // the mouse may go there at once
        }
        this.#light();
      },
      pick: () => this.enterRow('files'),
      cancel: () => this.back(),
      back: false,
    });
  }

  #chooseFile() {
    return new Choice(new Row(this, 'files'), {
      name: 'Files',
      index: this.#at,
      items: this.#items,
      wrap: false,
      light: (index) => {
        if (index !== -1) this.#at = index;
        this.#light();
      },
      pick: (index) => this.#pick(this.#files[index].slot),
      cancel: () => this.leaveFiles(),
      edge: (step) => this.#turn(step, step > 0 ? 0 : ON_PAGE - 1),
      turn: (step) => this.#turn(step),
      back: false,
    });
  }

  /** The cursor goes to a row, from the other one or from the tabs. */
  enterRow(name) {
    if (!this.active) this.enter();
    this.row = name;
    this.choice = this.#choices[name];
    this.#light();
  }

  /** The way back from the files. The story's save prompt asks first, without a sound (0x2d4e40). */
  leaveFiles() {
    if (this.#kind === 'all') this.enterRow('deeds');
    else if (this.#kind === 'load') this.back();
    else {
      this.#ask('セーブ処理を終了します。\nよろしいですか？', 'Finish saving and go on?', () => this.back());
      return false;
    }
    return true;
  }

  /** The chosen deed stays lit while the cursor is on the files. While it is on the tabs nothing is lit. */
  #light() {
    const { lit } = this.#window;
    lit.clear();
    if (!this.frame.isInside) return;
    lit.add(DEEDS[this.#deed].node);
    if (this.row === 'files') lit.add(FILE.plate + this.#at);
  }

  // The list

  /** Reads the files of this page and shows them. */
  #fill() {
    const window = this.#window;
    this.#files = PAGES[this.#page].map((slot) => ({ slot, save: readSave(slot) }));
    window.setText(PAGE_NUMBER, `${wideNumber(this.#page + 1)}　／　${wideNumber(PAGES.length)}`);
    window.hiddenNodes.clear();
    window.pictures = [];
    this.#files.forEach(({ slot, save }, i) => {
      const lines = linesOf(slot, save);
      for (const [part, area] of Object.entries(PARTS)) window.setText(FILE.areas + i * AREAS + area, lines[part] ?? '');
      window.hiddenNodes.add(FILE.frame + i); // a grey one that is never seen (0x2d43f0)
      if (slot !== this.#last) window.hiddenNodes.add(FILE.isNew + i);
      const picture = save && pictureOf(save);
      if (picture) window.pictures.push({ ...THUMB, image: openPicture(picture), node: FILE.plate + i });
    });
    this.#arrows.change();
  }

  get #items() {
    const { id } = DEEDS[this.#deed];
    return this.#files.map(({ slot, save }, i) => {
      const { chapter, quote, none } = linesOf(slot, save);
      return {
        label: [nameOf(slot), chapter, quote, none].filter(Boolean).map(t).join('　'),
        gloss: helpFor(id, slot, save),
        disabled: id !== 'save' && (!save || (id === 'load' && Boolean(save.broken))),
        box: () => this.#window.restBox(FILE.plate + i),
      };
    });
  }

  /** After a file was written or deleted. */
  #refresh() {
    this.#last = lastWritten();
    this.#fill();
    this.#choices.files.change({ items: this.#items });
  }

  #turn(step, index = this.#at) {
    if (!PAGES[this.#page + step]) return;
    this.#page += step;
    this.#arrows.light(step);
    this.#fill();
    this.#choices.files.change({ items: this.#items, index });
    this.desk.play(SOUNDS.move);
    this.desk.tell(`Page ${this.#page + 1} of ${PAGES.length}`);
  }

  // What is done with a file

  /** Only says something (0x2dd370). `text` is Japanese, `about` the same in English. */
  #say(text, about, look = { panel: this.#deed }) {
    this.desk.open(new Notice({ ...QUESTION, ...look, text, about, done: () => {} }));
  }

  /** A question, which starts on no (0x2d6a40). `accept()` is what follows on yes. It gives false if it makes a sound of its own. */
  #ask(text, about, accept, look = { panel: this.#deed }) {
    const answer = (yes) => (yes ? accept() : true);
    this.desk.open(new Question({ ...QUESTION, ...look, text, about, start: 'no', answer }));
  }

  /** Why nothing could be written: `[Japanese, English]`. */
  #whyNot() {
    return hasStorage()
      ? ['ブラウザの保存容量が不足しています。', 'The browser has no room left. Deleting a file makes some.']
      : ['ブラウザの保存機能が使えません。', 'This browser lets the page store nothing.'];
  }

  #pick(slot) {
    const name = nameOf(slot);
    const { id } = DEEDS[this.#deed];
    if (id === 'save') {
      if (readSave(slot) === null) return this.#save(slot); // read again, for another tab may have written there
      this.#ask(fill('＊にはすでにデータがあります。\n上書きしてもよろしいですか？', name), `Replace file ${slot}?`, () => this.#save(slot));
    } else if (id === 'load') {
      const about = this.#game.story ? `Load file ${slot} and leave the present game?` : `Load file ${slot}?`;
      this.#ask(fill('＊のデータをロードします。\nよろしいですか？', name), about, () => this.#load(slot));
    } else {
      this.#ask(fill('＊のデータを削除します。\nよろしいですか？', name), `Delete file ${slot}?`, () => this.#delete(slot));
    }
    return true;
  }

  /** Gives false, for it has sounds of its own. */
  #save(slot) {
    if (this.#game.save(slot)) {
      this.desk.play(SAVED);
      this.#refresh();
      this.#say('データの書き込みと更新が\n完了しました。', `Saved in file ${slot}.`);
      return false;
    }
    this.desk.play(SOUNDS.cancel);
    const [reason, why] = this.#whyNot();
    this.#say(`${fill('データ＊の書き込みに失敗しました。', nameOf(slot))}\n${t(reason)}`, `Not saved. ${why}`);
    return false;
  }

  /** If it works, the desk is empty afterwards, and this page is closed. */
  #load(slot) {
    const hushed = this.#hushed;
    this.#hushed = null; // the save brings its own music, and the old one must not begin anew before that
    if (this.#game.load(slot)) return;
    this.#hushed = hushed;
    this.#say(
      fill('データ＊の読み込みに失敗しました。\nデータが壊れている可能性があります。', nameOf(slot)),
      `File ${slot} can't be loaded. It may be damaged.`,
    );
  }

  #delete(slot) {
    const name = nameOf(slot);
    if (deleteSave(slot)) {
      this.#refresh();
      this.#say(fill('データ＊の削除が完了しました。', name), `File ${slot} is deleted.`);
    } else this.#say(fill('データ＊の削除に失敗しました。', name), `File ${slot} can't be deleted.`);
  }

  // All saves in a file

  #openExchange() {
    const { y, z, width, height, size } = EXCHANGE_PLATE;
    this.#plates = EXCHANGE.map(({ label, x }) => {
      const plate = this.openWindow(PLATE, { z });
      shapePlate(plate, { text: label, x, y, width, height, size });
      return plate;
    });
    this.#exchange = this.addButtons(new Buttons(this, {
      name: 'All saves',
      list: () => EXCHANGE.map(({ id, key, label, gloss, x }) => ({
        id, label, gloss: `${gloss} (${key})`, go: () => this.exchange(id),
        box: [x - width / 2, y - height / 2, x + width / 2, y + height / 2],
      })),
    }));
  }

  #showExchange() {
    this.#plates.forEach((plate, i) => {
      const { id, label } = EXCHANGE[i];
      const isLit = [this.#exchange.pointed, this.#exchange.focusedId].includes(id);
      colorPlate(plate, label, isLit ? CHOSEN : PLAIN);
      plate.hidden = !this.reachable || this.desk.hidden;
    });
  }

  /** 'export' or 'import', in a click or a key press, or the browser doesn't allow it. False if this list has neither. */
  exchange(id) {
    if (!this.#exchange || !this.reachable || !this.settled) return false;
    const { label: title, panel } = EXCHANGE.find((one) => one.id === id);
    const look = { title, panel };
    this.desk.play(SOUNDS.confirm);
    if (id === 'export') this.#export(look);
    else chooseFile((text) => { if (this.isOpen && this.reachable) this.#import(text, look); });
    return true;
  }

  #export(look) {
    const file = this.#game.packSaves();
    if (!file) {
      this.#say('書き出すデータがありません。', 'There is nothing to export yet.', look);
      return;
    }
    download(file, () => {
      if (!this.isOpen || !this.reachable) return;
      this.#say('データをファイルに\n書き出しました。', `Exported to ${file.name}, ${countOf(file.count)}.`, look);
    });
  }

  #import(text, look) {
    const file = text === null ? null : this.#game.readSaveFile(text);
    if (!file) {
      this.#say('このファイルは読み込めません。\nデータが壊れている可能性があります。',
        "This file can't be imported. It may be damaged, or from something else. Nothing has changed.", look);
      return;
    }
    const { count, replaced } = file;
    if (!replaced.length) {
      this.#takeOver(file, look);
      return;
    }
    this.#ask('ファイルのデータを読み込みます。\n今のデータに上書きしてもよろしいですか？',
      `Import ${countOf(count)}? ${countOf(replaced.length)} of yours will be replaced.`, () => this.#takeOver(file, look), look);
  }

  #takeOver({ count, commit }, look) {
    if (commit()) {
      this.#refresh();
      this.#say('データの読み込みが\n完了しました。', `Imported ${countOf(count)}.`, look);
      return;
    }
    const [reason, why] = this.#whyNot();
    this.#say(`${t('データを読み込めませんでした。')}\n${t(reason)}`, `Not imported. ${why}`, look);
  }

  // The screen

  /** Both rows, also for a key that goes up: the cursor may have changed over while it was down. */
  get choices() {
    return Object.values(this.#choices);
  }

  update() {
    super.update();
    if (this.isOpen) this.#showExchange();
    this.#hush(this.frame.isInside);
  }

  /** While the cursor is in the page the music is gone. Then the tune begins anew (0x2d5c80). */
  #hush(isQuiet) {
    const { sound } = this.#game;
    const tune = isQuiet ? sound?.tune ?? null : null; // on the title it may begin only with the first click in here
    if (tune === this.#hushed) return;
    if (tune) sound.hushMusic(HUSH);
    else sound?.restartMusic();
    this.#hushed = tune;
  }

  close(how) {
    if (!this.isOpen) return;
    this.#hush(false);
    this.#plates = [];
    this.#exchange = null;
    super.close(how);
  }
}
