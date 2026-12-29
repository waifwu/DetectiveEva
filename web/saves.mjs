// Saved games and the lasting record, kept in this browser, and what a list of files says about the saves.

import { twoDigits, widen } from '../engine/digits.mjs';
import { isHalfWidth, textWidth } from '../engine/letters.mjs';
import { isTranslated, quoteOf, t } from '../engine/translation.mjs';
import { PREFIX, read, write } from './storage.mjs';

export const SLOTS = Array.from({ length: 40 }, (_, i) => String(i + 1));
export const AUTO = 'auto';
export const QUICK = 'quick';

const keyOf = (slot) => `${PREFIX}.save.${slot}`;

/** The save in a slot: null if empty or if storage is turned off, `{ broken: true }` if it can't be read. */
export function readSave(slot) {
  let text = null;
  try {
    text = localStorage.getItem(keyOf(slot));
  } catch {
    // Saving will say so.
  }
  if (text === null) return null;
  try {
    const save = JSON.parse(text);
    return save.state.version === 1 ? save : { broken: true };
  } catch {
    return { broken: true };
  }
}

/** False if the browser refuses, for example because its storage is full. The old save in the slot then stays. */
export function writeSave(slot, save) {
  try {
    localStorage.setItem(keyOf(slot), JSON.stringify({ ...save, time: Date.now() }));
    return true;
  } catch {
    return false;
  }
}

/** Restore the slots and the accompanying records together, keeping the original bytes for rollback. */
export function restoreSaves(saves, records = {}) {
  const entries = [...saves].map(([slot, save]) => [keyOf(slot), save]);
  for (const [name, value] of Object.entries(records)) entries.push([`${PREFIX}.${name}`, value]);
  const written = [];
  try {
    const changes = entries.map(([key, value]) => ({
      key, before: localStorage.getItem(key), after: JSON.stringify(value),
    })).filter(({ before, after }) => before !== after);
    // Make room first. Undoing in reverse order then fits even at the storage limit.
    const growth = ({ before, after }) => after.length - (before?.length ?? 0);
    for (const change of changes.sort((a, b) => growth(a) - growth(b))) {
      localStorage.setItem(change.key, change.after);
      written.push(change);
    }
    return true;
  } catch {
    for (const { key, before } of written.reverse()) {
      if (before === null) localStorage.removeItem(key);
      else localStorage.setItem(key, before);
    }
    return false;
  }
}

/** False if the browser refuses. */
export function deleteSave(slot) {
  try {
    localStorage.removeItem(keyOf(slot));
    return true;
  } catch {
    return false;
  }
}

/** Whether the browser keeps anything at all for this page. If it does and a save fails, there is no room left. */
export function hasStorage() {
  try {
    return localStorage !== null;
  } catch {
    return false;
  }
}

/** The slot that was written last, or null. Each save knows its time, so this holds for old ones and for other tabs. */
export function lastWritten() {
  let last = { slot: null, time: 0 };
  for (const slot of SLOTS) {
    const time = readSave(slot)?.time;
    if (time > last.time) last = { slot, time };
  }
  return last.slot;
}

// What a list of files says

/** ０７ */
export const wideNumber = (n) => widen(twoDigits(n));

/** ＦＩＬＥ０７ */
export const nameOf = (slot) => `ＦＩＬＥ${wideNumber(slot)}`;

const QUOTE_BYTES = 46; // in the original's encoding, where a letter of full width takes two
const QUOTE_ROOM = 23; // English lines have the same room, in letters of full width

/** English text as far as there is room for it, cut off after a word. */
function shorten(text, room) {
  if (textWidth(text, 1) <= room) return text.trimEnd();
  const words = text.split(' ');
  while (words.length > 1 && textWidth(`${words.join(' ')}…`, 1) > room) words.pop();
  return `${words.join(' ').replace(/[\s,.…]+$/, '')}…`;
}

/** Who「what. The end is cut off where there is no room for it (0x354960). Old saves don't know who. */
function quote({ speaker, line }) {
  if (!line) return '';
  if (isTranslated()) return shorten(quoteOf(speaker ?? '', line).replace(/^: /, ''), QUOTE_ROOM);
  let text = '';
  let room = QUOTE_BYTES;
  for (const char of `${speaker ?? ''}「${line}`) {
    room -= isHalfWidth(char) ? 1 : 2;
    if (room < 0) return `${text}…`;
    text += char;
  }
  return `${text}」`;
}

/** 更新日時　２００６／０３／３１　１２：３４ */
function stamp(time) {
  const date = new Date(time);
  if (Number.isNaN(date.getTime())) return '';
  const day = [date.getFullYear(), twoDigits(date.getMonth() + 1), twoDigits(date.getDate())].join('/');
  return widen(`${t('更新日時')}　${day}　${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`);
}

/** The lines of a file in the original's list (0x2d43f0): `{ name, chapter, quote, date }`, or only `none`. */
export function linesOf(slot, save) {
  if (!save) return { none: 'ＮＯ　ＦＩＬＥ' };
  if (save.broken) return { none: 'ＢＲＯＫＥＮ　ＦＩＬＥ' };
  return { name: nameOf(slot), chapter: t(String(save.chapter ?? '')), quote: quote(save), date: stamp(save.time) };
}

/** The picture of the scene, as an address for an image, or null if there is none. */
export const pictureOf = ({ picture }) => (String(picture).startsWith('data:image/') ? picture : null);

const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** When it was written, as the player writes dates. */
export function dateOf({ time }) {
  const date = new Date(time);
  return Number.isNaN(date.getTime()) ? 'no date' : when.format(date);
}

// The lasting record

/** What outlives a playthrough: how many were finished, pictures seen, lines read, and the last chapter reached, 1 to 6. */
export const readLasting = () => read('lasting', { finished: 0, seen: [], reached: 0 });

/** Reads the latest record, including changes in another tab, without writing until the caller is ready. */
export function mergedLasting({ finished = 0, seen = [], reached = 0 }) {
  const stored = readLasting();
  return {
    finished: Math.max(finished, stored.finished),
    seen: [...new Set([...stored.seen, ...seen])],
    reached: Math.max(reached, stored.reached),
  };
}

export function addLasting(record) {
  const lasting = mergedLasting(record);
  write('lasting', lasting);
  return lasting;
}
