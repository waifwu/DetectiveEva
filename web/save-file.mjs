// All saves in one file on the player's disk: as a copy, or to go on in another browser. It has the lasting record and the
// flowchart in it, but neither the settings nor the language.

import { saveInApp } from './app.mjs';
import { cleanChart, mergedChart, readChart } from './chart.mjs';
import { el } from './dom.mjs';
import { AUTO, QUICK, SLOTS, mergedLasting, readLasting, readSave, restoreSaves } from './saves.mjs';

const APP = 'detective-evangelion';
const VERSION = 1;
const CHAPTERS = 6;
const LARGEST = 20e6; // bytes. The browser itself keeps less than that
const KNOWN = [...SLOTS, AUTO, QUICK];

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

/** What goes into the file: `{ name, text, count }`, or null if there is nothing to keep. Damaged saves are left out. */
export function packSaves(now = new Date()) {
  const saves = Object.fromEntries(KNOWN.map((slot) => [slot, readSave(slot)]).filter(([, save]) => save && !save.broken));
  const lasting = readLasting();
  const chart = readChart();
  const count = Object.keys(saves).length;
  if (!count && !lasting.finished && !lasting.seen.length && !lasting.reached && !Object.keys(chart.visits).length) return null;
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  const text = JSON.stringify({ app: APP, version: VERSION, saved: now.toISOString(), saves, lasting, chart });
  return { name: `${APP}-saves-${day}.json`, text, count };
}

/** Only what a save has, for the file may have been changed by hand. */
function cleanSave({ state, chapter, place, speaker, line, picture, passed, time }) {
  return {
    state, chapter, place, speaker, line, picture, passed: Array.isArray(passed) ? passed : undefined, time: Number.isFinite(time) ? time : 0,
  };
}

/**
 * Looks at what stands in a file. `works(save)` says whether the game can load a save. Nothing is written yet. Null if
 * anything about it is wrong, or else:
 *
 * - `count`, `replaced`: how many saves it has, and the slots that have another save now
 * - `commit()`: takes them over. False if the browser has no room: then nothing has changed
 */
export function readSaveFile(text, works) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(file) || file.app !== APP || file.version !== VERSION || !isObject(file.saves)) return null;
  const slots = Object.keys(file.saves);
  if (!slots.every((slot) => KNOWN.includes(slot) && isObject(file.saves[slot]))) return null;
  const saves = new Map(slots.map((slot) => [slot, cleanSave(file.saves[slot])]));
  if (![...saves.values()].every((save) => save.state?.version === 1 && works(save))) return null;
  const { finished = 0, seen = [], reached = 0 } = isObject(file.lasting) ? file.lasting : {};
  if (![finished, reached].every((n) => Number.isInteger(n) && n >= 0) || reached > CHAPTERS) return null;
  if (!Array.isArray(seen) || !seen.every(Number.isInteger)) return null;
  const chart = file.chart === undefined ? { visits: {} } : cleanChart(file.chart); // older files have none
  if (!chart) return null;
  const isOther = (slot) => {
    const now = readSave(slot);
    return now !== null && (now.broken || JSON.stringify(now) !== JSON.stringify(saves.get(slot)));
  };
  return {
    count: saves.size,
    replaced: slots.filter(isOther),
    commit() {
      const records = {};
      if (finished || seen.length || reached) records.lasting = mergedLasting({ finished, seen, reached });
      if (Object.keys(chart.visits).length) records.chart = mergedChart(chart);
      return restoreSaves(saves, records);
    },
  };
}

/** A browser starts the download in this click. Android first opens the document picker. */
export function download({ name, text }, saved) {
  if (saveInApp({ name, text }, saved)) return;
  const address = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  el('a', { href: address, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(address), 60000); // the browser may still be reading it
  saved();
}

/**
 * Asks the player for a file. The browser allows it only in a click or a key press. `taken(text)` gets what stands in it,
 * or null if it can't be read. Nothing happens if the player takes none.
 */
export function chooseFile(taken) {
  const input = el('input', { type: 'file', accept: '.json,application/json' });
  input.addEventListener('change', async () => {
    const [file] = input.files;
    if (!file) return;
    taken(file.size > LARGEST ? null : await file.text().catch(() => null));
  });
  input.click();
}
