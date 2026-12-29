// The saved games as a plain dialog: for saving, for loading, and for deleting files.

import { language, t } from '../engine/translation.mjs';
import { byId, el } from './dom.mjs';
import { chooseFile, download } from './save-file.mjs';
import { AUTO, SLOTS, dateOf, deleteSave, hasStorage, lastWritten, linesOf, pictureOf, readSave } from './saves.mjs';

const TITLES = { save: 'Save', load: 'Load', delete: 'Delete a file' };
/** What a file asks when it was picked once. A second time does it. */
const ASKING = { save: 'Replace this save?', delete: 'Delete this save?' };

export class SavePanel {
  #on;
  #dialog = byId('saves');
  #turner; // the button that changes to deleting and back
  #opened; // 'save' or 'load'
  #mode; // the same, or 'delete'
  #picked = null; // the slot that asks

  /** `pack` and `unpack` are `packSaves` and `readSaveFile` of the game. */
  constructor({ save, load, pack, unpack, closed }) {
    this.#on = { save, load, pack, unpack };
    this.#dialog.addEventListener('close', closed);
    this.#turner = el('button', { type: 'button', id: 'saves-delete', onclick: () => this.#turnTo(this.#isDeleting ? this.#opened : 'delete') });
    const close = byId('saves-close');
    close.form.classList.add('answers');
    const button = (id, label, onclick) => el('button', { type: 'button', id, onclick }, label);
    close.before(
      button('saves-export', 'Export to a file', () => this.#export()),
      button('saves-import', 'Import a file', () => chooseFile((text) => this.#import(text))),
      this.#turner,
    );
  }

  /** `mode` is 'save' or 'load'. */
  open(mode) {
    this.#opened = mode;
    this.#turnTo(mode);
    this.#dialog.showModal();
    this.#dialog.scrollTop = 0; // with no save to pick the focus goes to Close, and the browser scrolls down for it
    this.#buttonOf(lastWritten())?.focus();
  }

  get #isDeleting() {
    return this.#mode === 'delete';
  }

  #export() {
    const file = this.#on.pack();
    if (!file) return this.#say('There is nothing to export yet.');
    this.#say('');
    download(file, () => {
      if (this.#dialog.open) this.#say(`Exported to ${file.name}.`);
    });
  }

  #import(text) {
    const found = text === null ? null : this.#on.unpack(text);
    if (!found) this.#say("This file can't be imported. It may be damaged, or from something else. Nothing has changed.");
    else if (found.replaced.length && !confirm(`Replace ${found.replaced.length} of your saves with those in the file?`)) {
      this.#say('Nothing was imported.');
    } else {
      const isDone = found.commit();
      this.#turnTo(this.#mode);
      this.#say(isDone ? `Imported, saves: ${found.count}.` : 'Not imported. The browser has no room left. Deleting a file makes some.');
    }
  }

  #turnTo(mode) {
    this.#mode = mode;
    this.#picked = null;
    byId('saves-title').textContent = TITLES[mode];
    this.#turner.textContent = this.#isDeleting ? 'Stop deleting' : 'Delete a file';
    this.#list();
    const isEmpty = mode === 'load' && !byId('slots').querySelector('button:enabled');
    this.#say(isEmpty ? 'Nothing is saved in this browser yet. Use Save while a line or a menu is waiting for you.' : '');
  }

  #say(text) {
    byId('saves-hint').textContent = text;
  }

  #buttonOf(slot) {
    return byId('slots').querySelector(`[data-slot="${slot}"]:enabled`);
  }

  #list() {
    const slots = this.#mode === 'load' ? [AUTO, ...SLOTS] : SLOTS;
    const last = lastWritten();
    byId('slots').replaceChildren(...slots.map((slot) => el('li', {}, this.#button(slot, slot === last))));
    this.#turner.disabled = !this.#isDeleting && SLOTS.every((slot) => readSave(slot) === null);
  }

  #button(slot, isLast) {
    const save = readSave(slot);
    const { quote } = linesOf(slot, save);
    const picture = save && pictureOf(save);
    const name = slot === AUTO ? 'Last choice (saved by itself)' : `File ${slot}${isLast ? ' (newest)' : ''}`;
    let about = ['Empty'];
    if (save?.broken) about = ["This save can't be read"];
    else if (save) {
      const where = [save.chapter, save.place].filter(Boolean).map(t).join(', ');
      about = [where && el('span', { lang: language() }, `${where}, `), dateOf(save)];
    }
    const isUseless = { save: false, load: !save || save.broken, delete: !save }[this.#mode];
    return el('button', { type: 'button', 'data-slot': slot, disabled: Boolean(isUseless), onclick: () => this.#pick(slot, save) },
      picture ? el('img', { src: picture, alt: '', width: 160, height: 120 }) : el('span', { class: 'blank' }),
      el('span', {},
        el('strong', {}, this.#picked === slot ? ASKING[this.#mode] : name),
        el('small', {}, ...about),
        quote ? el('small', { lang: language() }, quote) : null));
  }

  /** `shown` is the save that the list tells of. Another tab may have put a different one there since. */
  #pick(slot, shown) {
    if (this.#mode === 'load') {
      if (this.#on.load(slot)) this.#dialog.close();
      else this.#say("That save couldn't be loaded. It may be damaged.");
      return;
    }
    const save = readSave(slot);
    const isShown = shown !== null && save?.time === shown.time;
    if (save && !(isShown && this.#picked === slot)) {
      this.#picked = slot;
      this.#say(this.#isDeleting ? `Pick file ${slot} again to delete it.` : 'That file is in use. Pick it again to replace it.');
    } else {
      this.#picked = null;
      this.#say(this.#isDeleting ? this.#delete(slot) : this.#save(slot));
    }
    this.#list();
    (this.#buttonOf(slot) ?? this.#turner).focus();
  }

  // Both give what there is to say afterwards.

  #save(slot) {
    if (this.#on.save(slot)) return `Saved in file ${slot}.`;
    return hasStorage()
      ? 'Not saved. The browser has no room left. Deleting a file makes some.'
      : 'Not saved. This browser lets the page store nothing.';
  }

  #delete(slot) {
    return deleteSave(slot) ? `File ${slot} is deleted.` : `File ${slot} can't be deleted.`;
  }
}
