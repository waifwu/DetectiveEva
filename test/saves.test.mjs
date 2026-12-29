// Saves, their list, settings and the lasting record in the browser's storage, also when it is blocked, full or
// damaged; and the screens for them.
// Run with: node --test test/
import assert from 'node:assert/strict';
import test from 'node:test';

import { Chart, readChart } from '../web/chart.mjs';
import { packSaves, readSaveFile } from '../web/save-file.mjs';
import {
  AUTO, QUICK, SLOTS, addLasting, deleteSave, hasStorage, lastWritten, linesOf, pictureOf, readLasting, readSave, writeSave,
} from '../web/saves.mjs';
import { readSettings, writeSettings } from '../web/settings.mjs';
import { SOUNDS } from '../web/windows/choice.mjs';
import { FilePage } from '../web/windows/files.mjs';
import { Frame } from '../web/windows/frame.mjs';
import { SavePrompt } from '../web/windows/save-prompt.mjs';
import { makeDesk } from './bare-desk.mjs';

/** Puts a stand-in for the browser's storage in place, and gives back what is in it. `room`: letters that fit in. */
function storage({ blocked = false, room = Infinity } = {}) {
  const items = new Map();
  const use = (action) => (...args) => {
    if (blocked) throw new Error('SecurityError');
    return action(...args);
  };
  const value = {
    getItem: use((key) => items.get(key) ?? null),
    setItem: use((key, text) => {
      const others = [...items].filter(([other]) => other !== key);
      const used = others.reduce((sum, [name, kept]) => sum + name.length + kept.length, 0);
      if (used + key.length + text.length > room) throw new Error('QuotaExceededError');
      items.set(key, text);
    }),
    removeItem: use((key) => items.delete(key)),
  };
  Object.defineProperty(globalThis, 'localStorage', { get: () => (blocked ? use(() => null)() : value), configurable: true });
  return items;
}

const save = (more) => ({ state: { version: 1 }, ...more });

test('blocked storage reads as empty and refuses everything', () => {
  storage({ blocked: true });
  assert.equal(readSave(AUTO), null);
  assert.equal(writeSave('1', save()), false);
  assert.equal(deleteSave('1'), false);
  assert.equal(hasStorage(), false);
  assert.equal(lastWritten(), null);
  assert.deepEqual(readLasting(), { finished: 0, seen: [], reached: 0 });
  assert.equal(readSettings().textSpeed, 3);
  assert.deepEqual(addLasting({ finished: 1, seen: [19005] }), { finished: 1, seen: [19005], reached: 0 });
});

test('a save comes back, and one that is cut off or from another version is broken', () => {
  const items = storage();
  assert.equal(readSave('1'), null);
  assert.equal(writeSave('1', save({ line: 'あ' })), true);
  assert.equal(readSave('1').line, 'あ');
  const [key] = items.keys();
  for (const text of ['{"state":{"version":1', '{"state":{"version":2}}', 'null', '{}']) {
    items.set(key, text);
    assert.deepEqual(readSave('1'), { broken: true }, text);
  }
});

test('there are 40 files, under the same names in the storage as the 20 before', () => {
  const items = storage();
  for (const slot of [...SLOTS, AUTO]) assert.equal(writeSave(slot, save()), true);
  assert.equal(SLOTS.length, 40);
  assert.deepEqual([...items.keys()].filter((_, i) => [0, 19, 39, 40].includes(i)), [
    'detective-evangelion.save.1', 'detective-evangelion.save.20', 'detective-evangelion.save.40', 'detective-evangelion.save.auto',
  ]);
});

test('a save for which there is no room leaves the old one in place, and deleting makes room', () => {
  const items = storage({ room: 400 });
  assert.equal(writeSave('1', save({ line: 'old' })), true);
  assert.equal(writeSave('2', save({ line: 'x'.repeat(120) })), true);
  assert.equal(writeSave('1', save({ line: 'y'.repeat(400) })), false);
  assert.equal(hasStorage(), true);
  assert.equal(readSave('1').line, 'old');
  assert.equal(writeSave('3', save({ line: 'z'.repeat(120) })), false);
  assert.equal(deleteSave('2'), true);
  assert.equal(readSave('2'), null);
  assert.equal(writeSave('3', save({ line: 'z'.repeat(120) })), true);
  assert.equal(items.size, 2);
});

test('the file written last is found by its time, past damaged ones and those without a time', () => {
  const items = storage();
  assert.equal(lastWritten(), null);
  const put = (slot, text) => items.set(`detective-evangelion.save.${slot}`, text);
  put('3', JSON.stringify(save({ time: 2000 })));
  put('17', JSON.stringify(save({ time: 3000 })));
  put('5', JSON.stringify(save()));
  put('6', '{"time":9000');
  put('7', JSON.stringify(save({ time: 'yesterday' })));
  put(AUTO, JSON.stringify(save({ time: 5000 })));
  assert.equal(lastWritten(), '17');
  deleteSave('17');
  assert.equal(lastWritten(), '3');
});

test('a file in the list has its number, chapter, last line and date, in full width', () => {
  const time = new Date(2006, 2, 31, 12, 34).getTime();
  assert.deepEqual(linesOf('7', save({ chapter: '第壱章『死徒、襲来』', speaker: 'シンジ', line: '父さん……', time })), {
    name: 'ＦＩＬＥ０７',
    chapter: '第壱章『死徒、襲来』',
    quote: 'シンジ「父さん……」',
    date: '更新日時　２００６／０３／３１　１２：３４',
  });
  assert.deepEqual(linesOf('1', null), { none: 'ＮＯ　ＦＩＬＥ' });
  assert.deepEqual(linesOf('1', { broken: true }), { none: 'ＢＲＯＫＥＮ　ＦＩＬＥ' });
});

test('the last line is cut off after 46 bytes, two for a letter of full width', () => {
  const quote = (line, speaker) => linesOf('1', save({ line, speaker })).quote;
  assert.equal(quote('あ'.repeat(22)), `「${'あ'.repeat(22)}」`);
  assert.equal(quote('あ'.repeat(23)), `「${'あ'.repeat(22)}…`);
  assert.equal(quote('あ'.repeat(30), 'レイ'), `レイ「${'あ'.repeat(20)}…`);
  assert.equal(quote('a'.repeat(44)), `「${'a'.repeat(44)}」`);
  assert.equal(quote(''), '');
});

test('a save with parts that are missing or of the wrong kind can still be listed', () => {
  for (const more of [{}, { chapter: 5, line: 7, speaker: 3, time: 'x', picture: 4 }, { chapter: null, speaker: null, line: null, time: null }]) {
    const lines = linesOf('1', save(more));
    for (const text of Object.values(lines)) assert.equal(typeof text, 'string');
    assert.equal(pictureOf(save(more)), null);
  }
  assert.equal(pictureOf({ picture: 'https://example.com/a.png' }), null);
  assert.equal(pictureOf({ picture: 'data:image/jpeg;base64,AA' }), 'data:image/jpeg;base64,AA');
});

test('settings and record of the wrong kind fall back to the defaults', () => {
  const items = storage();
  writeSettings({ textSpeed: null, stray: 1 });
  assert.deepEqual([readSettings().textSpeed, readSettings().stray], [3, undefined]);
  addLasting({ finished: 1, seen: [19005] });
  const key = [...items.keys()].find((name) => name.endsWith('lasting'));
  items.set(key, '{"finished":1,"seen":null}');
  assert.deepEqual(readLasting(), { finished: 1, seen: [], reached: 0 });
});

test('two tabs add to the lasting record together', () => {
  storage();
  addLasting({ finished: 1, seen: [19005], reached: 3 });
  assert.deepEqual(addLasting({ finished: 0, seen: [19007] }), { finished: 1, seen: [19005, 19007], reached: 3 });
  assert.deepEqual(readLasting(), { finished: 1, seen: [19005, 19007], reached: 3 });
});

// All saves in a file

const works = () => true;

test('a chapter or a flowchart alone can be exported and restored', () => {
  for (const kind of ['chapter', 'chart']) {
    storage();
    if (kind === 'chapter') addLasting({ reached: 3 });
    else new Chart().reach(2);
    const before = [readLasting(), readChart()];
    const backup = packSaves();
    assert.equal(backup.count, 0);
    storage();
    assert.equal(readSaveFile(backup.text, works).commit(), true);
    assert.deepEqual([readLasting(), readChart()], before, kind);
  }
});

test('a failed progress or chart write rolls back changed and new slots and the previous record', () => {
  storage();
  writeSave('1', save({ line: 'new' }));
  writeSave('2', save({ line: 'another' }));
  addLasting({ reached: 4, seen: [19001, 19002] });
  new Chart().reach(4);
  const { text } = packSaves();
  for (const part of ['lasting', 'chart']) {
    const items = storage();
    writeSave('1', save({ line: 'previous' }));
    addLasting({ reached: 2, seen: [19003] });
    new Chart().reach(2);
    const before = new Map(items);
    const put = localStorage.setItem;
    let atFailure;
    localStorage.setItem = (key, value) => {
      if (key.endsWith(`.${part}`)) {
        atFailure = [readSave('1')?.line, readSave('2')?.line, readLasting().reached];
        throw new Error('QuotaExceededError');
      }
      put(key, value);
    };
    assert.equal(readSaveFile(text, works).commit(), false);
    assert.equal(atFailure[0], 'new');
    if (part === 'chart') assert.deepEqual(atFailure, ['new', 'another', 4]);
    assert.deepEqual(items, before, part);
  }
});

test('a progress-only import reports failure with full or blocked storage', () => {
  storage();
  addLasting({ finished: 1 });
  const { text } = packSaves();
  for (const options of [{ blocked: true }, { room: 0 }]) {
    const items = storage(options);
    assert.equal(readSaveFile(text, works).commit(), false);
    assert.equal(items.size, 0);
  }
});

test('all saves come back from their file as they were, with their times, and the lasting record is added', () => {
  const items = storage();
  assert.equal(packSaves(), null);
  writeSave('3', save({ chapter: '第壱章', line: 'あ', picture: 'data:image/jpeg;base64,AA' }));
  writeSave(AUTO, save({ chapter: '第弐章' }));
  writeSave(QUICK, save({ chapter: '第弐章', passed: ['begin 1', 'begin 2'] }));
  items.set('detective-evangelion.save.4', '{"state":');
  addLasting({ finished: 1, seen: [19005], reached: 2 });
  const before = new Map(items);
  const { name, text, count } = packSaves(new Date(2026, 11, 28));
  assert.deepEqual([name, count], ['detective-evangelion-saves-2026-12-28.json', 3]); // not the damaged one

  items.clear();
  addLasting({ finished: 0, seen: [19007] });
  const file = readSaveFile(text, works);
  assert.deepEqual([file.count, file.replaced, readSave('3')], [3, [], null]); // nothing has changed yet
  assert.equal(file.commit(), true);
  for (const slot of ['3', AUTO, QUICK]) {
    const key = `detective-evangelion.save.${slot}`;
    assert.deepEqual(JSON.parse(items.get(key)), JSON.parse(before.get(key)));
  }
  assert.deepEqual(readLasting(), { finished: 1, seen: [19007, 19005], reached: 2 });
  assert.deepEqual(readSaveFile(text, works).replaced, []); // the same saves are no loss
  writeSave('3', save({ chapter: '第参章' }));
  writeSave('5', save());
  assert.deepEqual(readSaveFile(text, works).replaced, ['3']);
  readSaveFile(text, works).commit();
  assert.deepEqual([readSave('3').chapter, Boolean(readSave('5'))], ['第壱章', true]); // files that it doesn't have stay
});

test('a file that is not one of ours, or damaged in any place, changes nothing', () => {
  const items = storage();
  writeSave('1', save());
  addLasting({ finished: 1, seen: [19005] });
  const { text } = packSaves();
  const but = (change) => {
    const file = JSON.parse(text);
    change(file);
    return JSON.stringify(file);
  };
  const before = new Map(items);
  const wrong = [
    '', 'null', '[]', '{}', text.slice(0, -5),
    but((file) => { file.app = 'other'; }), but((file) => { file.version = 2; }), but((file) => { file.saves = []; }),
    but((file) => { file.saves[41] = file.saves[1]; }), but((file) => { file.saves['1.x'] = file.saves[1]; }),
    but((file) => { file.saves[2] = null; }), but((file) => { file.saves[1].state.version = 2; }), but((file) => { delete file.saves[1].state; }),
    but((file) => { file.lasting.seen = ['x']; }), but((file) => { file.lasting.finished = -1; }),
  ];
  for (const one of wrong) assert.equal(readSaveFile(one, works), null, one.slice(0, 80));
  assert.equal(readSaveFile(text, () => false), null); // a save that the game can't load
  assert.deepEqual(items, before);
  const extra = readSaveFile(but((file) => { Object.assign(file.saves[1], { more: 1, time: 'x' }); }), works);
  extra.commit();
  assert.deepEqual([readSave('1').more, readSave('1').time], [undefined, 0]);
});

test('without room for all saves of a file the old ones stay as they were', () => {
  let items = storage();
  for (const slot of ['1', '2', '3']) writeSave(slot, save({ line: 'x'.repeat(200) }));
  const { text } = packSaves();
  items = storage({ room: 700 });
  writeSave('1', save({ line: 'mine' }));
  writeSave('3', save({ line: 'mine too' }));
  const before = new Map(items);
  assert.equal(readSaveFile(text, works).commit(), false);
  assert.deepEqual(new Map([...items].sort()), new Map([...before].sort()));
});

// The file menu and the story's save prompt, on a desk without a page

/** Opens a screen. `log` gets the sounds, beside what the music does. */
async function openOn(screen, log) {
  const page = await makeDesk({ sounds: log });
  const { desk } = page;
  page.rest = 20; // what opens or closes is there before the next press
  /** The text in an area of the open window `n`. */
  page.text = (n, area) => {
    const window = desk.active.windows.find((one) => one.n === n);
    return window.areas.get(area).lines.map(({ text }) => text).join("\n");
  };
  desk.open(screen);
  page.run(20);
  return page;
}

/** A game that can save and load. */
function makeGame(log) {
  return {
    story: {},
    save: (slot) => writeSave(slot, save({ chapter: '第壱章', line: 'あ', speaker: 'レイ' })),
    load: (slot) => { log.push(`load ${slot}`); return slot !== '2'; },
    packSaves,
    readSaveFile: (text) => readSaveFile(text, works),
    sound: { tune: {}, hushMusic: () => log.push('hush'), restartMusic: () => log.push('restart') },
  };
}

const openFiles = (kind, at, others = []) => {
  const log = [];
  const frame = new Frame({
    name: 'Files', inside: at !== null, pages: [new FilePage({ game: makeGame(log), kind, at }), ...others],
    closed: () => log.push('closed'),
  });
  return openOn(frame, log);
};

const { move, confirm, cancel } = SOUNDS;
const SAVED = 80;

test('the list is on the page of the last file, turns its pages and stops at both ends', async () => {
  storage();
  writeSave('6', save({ chapter: '第壱章' }));
  const page = await openFiles('load', 'load');
  assert.deepEqual(page.takeSounds(), ['hush']);
  assert.deepEqual([page.text(44, 324), page.text(44, 306), page.text(44, 307), page.text(44, 305)], ['０２　／　１０', 'ＦＩＬＥ０６', '第壱章', 'ＮＯ　ＦＩＬＥ']);
  assert.match(page.caption, /^Load file 6 \(/);
  page.tap('up', 'up');
  assert.deepEqual([page.text(44, 324), page.caption, page.told], ['０１　／　１０', 'File 4 is empty', 'Page 1 of 10']);
  assert.ok(!page.shown().includes('前へ'));
  page.tap('up', 'up', 'up', 'up', 'left');
  assert.deepEqual([page.text(44, 324), page.caption], ['０１　／　１０', 'File 1 is empty']);
  assert.deepEqual(page.takeSounds(), Array(5).fill(move));
  for (let i = 0; i < 9; i += 1) page.click('次へ');
  page.tap('right', 'down', 'down', 'down', 'down');
  assert.deepEqual([page.text(44, 324), page.caption], ['１０　／　１０', 'File 40 is empty']);
  assert.ok(!page.shown().includes('次へ'));
  page.point('前へ');
  assert.equal(page.caption, 'Previous page');
  page.leave('前へ');
  page.takeSounds();
  page.tap('confirm');
  assert.deepEqual(page.takeSounds(), [], 'an empty file is not loaded, without a sound');
  page.tap('cancel');
  assert.deepEqual([page.takeSounds(), page.shown()], [['restart', 'closed', cancel], []]);
});

test('from the tabs to the buttons, to the files, and all the way back', async () => {
  storage();
  const log = [];
  const pages = [new FilePage({ game: makeGame(log), kind: 'all', at: null }), new FilePage({ game: makeGame(log), kind: 'load', at: null })];
  const page = await openOn(new Frame({ name: 'Files', pages, closed: () => log.push('closed') }), log);
  const lit = () => [...pages[0].windows[0].lit];
  assert.deepEqual([page.caption, lit(), page.takeSounds()], ['Files', [], []], 'the music plays on');
  page.tap('confirm');
  assert.deepEqual([page.caption, lit(), page.takeSounds()], ['Save', [100], [confirm, 'hush']]);
  page.tap('left');
  assert.deepEqual([page.caption, lit()], ['Delete a file', [114]]);
  page.tap('confirm');
  assert.deepEqual([page.caption, lit()], ['File 1 is empty', [114, 106]]);
  page.point('セーブ');
  assert.deepEqual([page.caption, lit()], ['Save', [114, 106]], 'the mouse over a button only tells what it is');
  page.leave('セーブ');
  page.click('ロード');
  assert.deepEqual([page.caption, lit()], ['File 1 is empty', [101, 106]]);
  page.takeSounds();
  page.tap('cancel');
  assert.deepEqual([page.caption, lit(), page.takeSounds()], ['Load', [101], [cancel]]);
  page.tap('cancel');
  assert.deepEqual([page.caption, lit(), page.takeSounds()], ['Files', [], [cancel, 'restart']]);
  page.tap('cancel');
  assert.deepEqual(page.takeSounds(), ['closed', cancel]);
});

test('saving asks only if a file would be replaced, and then says that it is done', async () => {
  storage();
  const page = await openFiles('all', 'save');
  page.tap('confirm');
  page.takeSounds();
  page.tap('confirm');
  assert.deepEqual([page.takeSounds(), page.caption, page.told], [[SAVED], 'Saved in file 1.', 'Saved in file 1.']);
  assert.equal(page.text(25, 300), 'データの書き込みと更新が\n完了しました。');
  page.tap('confirm');
  assert.deepEqual([page.takeSounds(), page.text(24, 302)], [[], 'レイ「あ」']);
  assert.match(page.caption, /^Save over file 1 \(/);
  const before = readSave('1').time;
  page.tap('confirm');
  assert.equal(page.text(25, 303), 'ＦＩＬＥ０１にはすでにデータがあります。\n上書きしてもよろしいですか？');
  assert.equal(page.caption, 'Replace file 1? No');
  page.tap('confirm');
  assert.deepEqual([readSave('1').time, page.takeSounds()], [before, [confirm, confirm]]);
  page.tap('confirm', 'left', 'confirm');
  assert.deepEqual([page.caption, page.takeSounds()], ['Saved in file 1.', [confirm, move, SAVED]]);
});

test('without room the player is told why, and nothing is lost', async () => {
  storage({ room: 10 });
  const page = await openFiles('save', 'save');
  page.takeSounds();
  page.tap('confirm');
  assert.deepEqual(page.takeSounds(), [cancel]);
  assert.equal(page.text(25, 300), 'データＦＩＬＥ０１の書き込みに失敗しました。\nブラウザの保存容量が不足しています。');
  storage({ blocked: true });
  page.tap('cancel', 'confirm');
  assert.equal(page.text(25, 300), 'データＦＩＬＥ０１の書き込みに失敗しました。\nブラウザの保存機能が使えません。');
});

test('loading always asks, and says so if the save does not work', async () => {
  const items = storage();
  writeSave('1', save());
  writeSave('2', save());
  items.set('detective-evangelion.save.3', '{');
  const page = await openFiles('load', 'load');
  page.tap(...(page.caption.startsWith('Load file 1') ? ['down'] : []));
  page.takeSounds();
  page.tap('confirm');
  assert.equal(page.text(25, 304), 'ＦＩＬＥ０２のデータをロードします。\nよろしいですか？');
  page.tap('left', 'confirm');
  assert.deepEqual(page.takeSounds(), [confirm, move, 'load 2', confirm]);
  assert.equal(page.text(25, 301), 'データＦＩＬＥ０２の読み込みに失敗しました。\nデータが壊れている可能性があります。');
  page.tap('confirm', 'down');
  assert.equal(page.caption, 'File 3 is damaged');
  page.takeSounds();
  page.tap('confirm');
  assert.deepEqual(page.takeSounds(), []);
});

test('a tune that begins while the files are open is silent, and one that a save replaces does not begin anew', async () => {
  storage();
  writeSave('1', save());
  const log = [];
  const game = makeGame(log);
  const { sound } = game;
  game.sound = null;
  const frame = new Frame({ name: 'Files', pages: [new FilePage({ game, kind: 'load', at: 'load' })] });
  const page = await openOn(frame, log);
  assert.deepEqual(page.takeSounds(), []);
  game.sound = sound; // with the first click on the page
  page.run(1);
  assert.deepEqual(page.takeSounds(), ['hush']);
  game.load = () => { page.desk.clear(); return true; };
  page.tap('confirm', 'left', 'confirm');
  assert.deepEqual([page.takeSounds(), page.desk.active], [[confirm, move, confirm], null]);
});

test('a damaged file can be deleted', async () => {
  const items = storage();
  items.set('detective-evangelion.save.2', '{');
  const page = await openFiles('all', 'save');
  page.tap('left', 'confirm', 'confirm');
  assert.equal(page.caption, 'File 1 is empty', 'nothing to delete there');
  page.tap('down');
  assert.equal(page.caption, 'Delete file 2 (damaged)');
  page.tap('confirm');
  assert.equal(page.text(25, 305), 'ＦＩＬＥ０２のデータを削除します。\nよろしいですか？');
  page.tap('left', 'confirm');
  assert.deepEqual([page.text(25, 302), items.size], ['データＦＩＬＥ０２の削除が完了しました。', 0]);
  page.tap('confirm');
  assert.deepEqual([page.caption, page.text(24, 311)], ['File 2 is empty', 'ＮＯ　ＦＩＬＥ']);
});

test('the file page takes all saves into a file and back, by click or key, from the tabs, too', async ({ mock }) => {
  mock.timers.enable({ apis: ['setTimeout'] }); // it keeps the text of a file for a minute
  storage();
  const page = await openFiles('all', null);
  const taken = [];
  const inputs = [];
  globalThis.URL.createObjectURL = () => 'blob:x';
  globalThis.document = {
    createElement: (tag) => {
      const node = {
        tag, listeners: {}, append() {}, setAttribute(name, value) { node[name] = value; },
        addEventListener(type, does) { node.listeners[type] = does; },
        click() { if (tag === 'a') taken.push(node.download); else inputs.push(node); },
      };
      return node;
    },
  };
  page.click('Export: keep all saves in a file (E)');
  assert.match(page.told, /nothing to export/);
  page.tap('confirm');
  writeSave('2', save({ chapter: '第壱章' }));
  page.click('Export: keep all saves in a file (E)');
  assert.match(page.told, /^Exported to .*, 1 save\.$/);
  assert.equal(taken.length, 1);
  assert.equal(page.text(25, 300), 'データをファイルに\n書き出しました。');
  assert.ok(page.desk.active.windows[0].labels.some(({ word }) => word === '書き出し'));
  assert.equal(page.desk.find(FilePage).exchange('export'), false); // the notice has to go first
  page.tap('confirm');

  const { text } = packSaves();
  const take = async (content) => {
    page.click('Import: take saves from a file (I)');
    const input = inputs.at(-1);
    input.files = [{ size: 100, text: async () => content }];
    await input.listeners.change();
    page.run(20);
  };
  await take('nonsense');
  assert.match(page.told, /can't be imported.*Nothing has changed/);
  page.tap('confirm');
  writeSave('2', save({ chapter: '第弐章' }));
  await take(text);
  assert.match(page.caption, /^Import 1 save\? 1 save of yours will be replaced\. No/);
  page.tap('cancel');
  assert.equal(readSave('2').chapter, '第弐章');
  await take(text);
  page.tap('left', 'confirm');
  assert.match(page.told, /^Imported 1 save/);
  assert.equal(readSave('2').chapter, '第壱章');
  page.tap('confirm');
  deleteSave('2');
  await take(text); // nothing is lost: no question
  assert.match(page.told, /^Imported 1 save/);
  delete globalThis.document;
});

test('the save prompt makes sure before the story goes on without a save', async () => {
  storage();
  const log = [];
  const ask = () => openOn(new SavePrompt({ game: makeGame(log), answer: () => log.push('goes on') }), log);
  let page = await ask();
  assert.deepEqual([page.caption, page.takeSounds()], ['Save your game now? Yes', ['hush']]);
  page.tap('cancel');
  assert.deepEqual([page.caption, page.takeSounds()], ['Go on without saving? No', [cancel]]);
  page.tap('confirm');
  assert.equal(page.caption, 'Save your game now? Yes');
  page.tap('right', 'confirm', 'left');
  page.takeSounds();
  page.tap('confirm');
  assert.deepEqual([page.takeSounds(), page.shown()], [['restart', 'goes on', confirm], []]);

  page = await ask();
  page.tap('confirm', 'confirm', 'confirm');
  assert.deepEqual([page.takeSounds().filter((entry) => entry !== 'hush'), readSave('1').chapter], [[confirm, SAVED], '第壱章']);
  page.tap('cancel');
  assert.equal(page.text(25, 303), 'セーブ処理を終了します。\nよろしいですか？');
  page.tap('cancel');
  assert.match(page.caption, /^Save over file 1/);
  page.click('戻る');
  assert.equal(page.caption, 'Finish saving and go on? No');
  page.takeSounds();
  page.tap('left', 'confirm');
  assert.deepEqual(page.takeSounds().filter((entry) => entry !== 'restart'), [move, 'goes on', confirm]);
  assert.deepEqual(page.shown(), []);
});

test('the save prompt goes away with everything it opened', async () => {
  storage();
  const log = [];
  const prompt = new SavePrompt({ game: makeGame(log), answer: () => log.push('goes on') });
  const page = await openOn(prompt, log);
  page.tap('confirm');
  prompt.close({ atOnce: true });
  page.run(20);
  assert.deepEqual([page.desk.active, page.shown(), log.at(-1)], [null, [], 'restart']);
});
