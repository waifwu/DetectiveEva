import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { Assets } from '../engine/assets.mjs';
import { Cursor } from '../engine/cursor.mjs';
import { textWidth } from '../engine/letters.mjs';
import { useEnglish } from '../engine/translation.mjs';
import { CHOSEN, Window, WindowSet } from '../engine/windows.mjs';
import { countFrames } from '../formats/animation.mjs';
import { growBox } from '../web/windows/hotspots.mjs';
import { layOut } from '../web/windows/text.mjs';
import { createAssets, readData } from './assets.mjs';
import { GAME } from './files.mjs';

const assets = createAssets();
const near = (a, b, most, what = '') => assert.ok(Math.abs(a - b) <= most, `${what} ${a} is not ${b}`);
const nearAll = (a, b, most, what) => {
  assert.equal(a?.length, b.length, what);
  b.forEach((value, i) => near(a[i], value, most, what));
};
const run = (window, frames) => { for (let i = 0; i < frames; i += 1) window.update(); };
/** Frames until something is so. */
const until = (window, done) => {
  let frames = 0;
  for (; !done(); frames += 1) {
    assert.ok(frames < 2000, 'never happened');
    window.update();
  }
  return frames;
};
const opened = (n, options) => {
  const window = new Window(n, assets, { instant: true, ...options }).open();
  window.update();
  return window;
};

test('every clip that a window asks for is on the disc, and no other', () => {
  const asked = [];
  const files = new Assets((path) => {
    asked.push(path);
    return readData(path);
  });
  for (let n = 1; n <= 60; n += 1) assert.equal(new Window(n, files).missing, false, `window ${n}`);
  const folder = join(GAME, 'data', 'DATA01', 'd', 'win');
  const there = readdirSync(folder, { recursive: true })
    .filter((path) => /^\d{3}\/(mod\/\d{3}|a01\/\d{3}_\d{3})\.(rp2|han)$/.test(path))
    .map((path) => `win/${path}`);
  assert.deepEqual(asked.sort(), there.sort());
});

test('a window opens, stays, closes and is gone', () => {
  const window = new Window(10, assets);
  window.update();
  assert.deepEqual([window.isOpen, window.visible, window.gone, window.node(100)], [false, false, false, null]);

  window.open();
  assert.deepEqual([window.isOpen, window.settled], [true, false]);
  window.update();
  assert.deepEqual([window.clip, window.visible], [{ slot: 1, frame: 0 }, true]);
  near(window.node(100).alpha, 0, 1e-6);
  // Frame 0 is over, the rest and the first of the next clip follow.
  assert.equal(until(window, () => window.settled), countFrames(assets.windowClip(10, 1).data) + 1);
  assert.equal(window.clip.slot, 2);
  near(window.node(100).alpha, 1, 1e-6);
  run(window, 500);
  assert.deepEqual([window.clip.slot, window.settled], [2, true]);

  window.close();
  assert.deepEqual([window.isOpen, window.settled, window.gone, window.visible], [false, false, false, true]);
  window.close();
  window.update();
  assert.deepEqual(window.clip, { slot: 3, frame: 0 });
  assert.ok(until(window, () => window.gone) > 10);
  assert.equal(window.visible, false);

  window.open().update();
  assert.deepEqual([window.isOpen, window.gone, window.clip.slot], [true, false, 1]);
});

test('some windows have no clip for opening or closing', () => {
  const frame = new Window(20, assets).open();
  frame.update();
  assert.deepEqual([frame.settled, frame.clip.slot], [true, 2]);
  assert.equal(frame.close().gone, true);

  const title = new Window(43, assets).open({ enter: 5, idle: 4 });
  assert.equal(until(title, () => title.settled), 250 + 2);
  assert.equal(title.clip.slot, 4);
});

test('clips wait for each other, an endless one for nobody', () => {
  const tab = new Window(21, assets).open({ enter: 2 });
  tab.play(4).play(5, { loop: true });
  const slots = [];
  for (let i = 0; i < 100; i += 1) {
    tab.update();
    if (slots.at(-1) !== tab.clip.slot) slots.push(tab.clip.slot);
  }
  assert.deepEqual(slots, [2, 4, 5]);
  near(tab.node(101).alpha, 1, 1e-6);

  const { frame } = tab.clip;
  tab.play(5, { loop: true }).update();
  assert.notEqual(tab.clip.frame, 0, 'the same endless clip goes on');
  assert.ok(frame > 0);
  tab.play(5, { loop: true, replace: true }).update();
  assert.equal(tab.clip.frame, 0);

  tab.play(6).play(2, { loop: true }).update();
  assert.deepEqual([tab.clip.slot, tab.busy], [6, true]);
  until(tab, () => tab.settled);
  assert.equal(tab.clip.slot, 2);
  near(tab.node(101).alpha, 0, 1e-6);
});

test('pages of the evidence list pass each other', () => {
  const old = opened(16, { instant: false });
  until(old, () => old.settled);
  const next = new Window(16, assets).open({ enter: 4 });
  old.close({ leave: 7 });
  const windows = new WindowSet([old, next]);
  const [from, to] = [old.box(100)[0], next.restBox(100)[0]];
  for (let i = 0; i < 30; i += 1) windows.update();
  assert.equal(windows.size, 2);
  assert.ok(old.box(100)[0] !== from && next.box(100)[0] !== to, 'both move');
  for (let i = 0; i < 100; i += 1) windows.update();
  assert.deepEqual([...windows], [next]);
  near(next.box(100)[0], to, 0.01);
});

test('without movement a window is there at once', () => {
  const window = new Window(16, assets, { instant: true }).open();
  window.update();
  assert.deepEqual([window.settled, window.clip.slot], [true, 2]);
  near(window.node(100).alpha, 1, 1e-6);
  assert.equal(window.close().gone, true);
});

test('a window may be used before its files have come', async () => {
  const answers = [];
  const slow = new Assets((path) => new Promise((resolve) => { answers.push(() => resolve(readData(path))); }));
  const window = new Window(40, slow).open();
  window.setList(['一', '二二二二二二二二', '三'], 1);
  window.hiddenNodes.add(104);
  run(window, 5);
  assert.deepEqual([window.ready, window.isOpen, window.settled, window.visible], [false, true, false, false]);
  assert.equal(window.rowBox(0), null);
  answers.forEach((answer) => answer());
  await new Promise((resolve) => { setImmediate(resolve); });
  assert.deepEqual([window.ready, window.settled], [true, false]);
  until(window, () => window.settled);
  nearAll(window.box(100).slice(0, 2), [198, 132.5], 0.1);
  assert.deepEqual(window.areas.get(300).lines[1], { text: '二二二二二二二二', color: CHOSEN });

  const early = new Window(40, slow).open();
  assert.equal(early.close().gone, true);
});

test('a missing file is no trouble', () => {
  const window = new Window(10, new Assets()).open();
  window.setText(300, 'なし');
  run(window, 3);
  assert.deepEqual([window.missing, window.settled, window.visible], [true, true, false]);
  assert.deepEqual([window.box(100), window.textPlace(300)], [null, null]);
  assert.equal(window.close().gone, true);
});

test('a window without one of its clips is as good as missing', () => {
  const files = new Assets((path) => (path === 'win/010/a01/010_001.han' ? null : readData(path)));
  assert.deepEqual([new Window(10, files).missing, new Window(11, files).missing], [true, false]);
});

test('what moves can be made to finish at once', () => {
  const window = new Window(10, assets).open();
  run(window, 3);
  assert.equal(window.settled, false);
  window.finish();
  assert.deepEqual([window.settled, window.clip.slot, window.instant], [true, 2, false]);
  near(window.node(100).alpha, 1, 1e-6);
  const { clip } = window;
  window.finish();
  assert.deepEqual(window.clip, clip, 'nothing moves: nothing happens');
  window.close();
  run(window, 3);
  assert.equal(window.gone, false);
  window.finish();
  assert.equal(window.gone, true);
});

/** Clip 2 at its start. Parts: node, box, z and alpha if it isn't 1. Texts: node, place and z. */
const NODES = `
8: 101 449.1 24.2 605.8 171.1 0.5 0.7, 500 -22.7 127.4 660.5 185.7 -1, 100 433.5 15.4 612.7 194.6 0, 300 36.2 143.7 -2
10: 101 584.6 413 616.6 445 -0.5 0, 100 -8.1 347.4 631.9 452 0, 300 61.4 372.8 -2
11: 101 41 301 265 351 -1, 100 379 301 603 351 -1, 300 485.4 324.9 -2, 301 146.8 324.9 -2
12: 101 256 175.6 394 202 -1, 102 203.2 206.6 446.8 233.4 -1, 103 256.2 235.6 388.8 262.4 -1, 100 188 148.5 452 291.5 0
13: 100 -5.1 -120.1 634.9 480 -10, 300 54.4 12.3 -11, 500 589 378 605 466 -10.5
15: 105 60 363.3 140 403.3 -3.5, 106 206.2 363.3 286.2 403.3 -3.5, 107 333.4 363.3 447.4 403.3 -3.5,
  108 473.2 363.3 596.2 403.3 -3.5, 109 -11.5 344.3 41.5 420.3 -2.5, 110 592.7 344.3 645.7 420.3 -2.5,
  100 14.4 351.4 170.9 414.4 -3, 101 170.9 351.4 314.9 414.4 -3, 102 314.9 351.4 458.9 414.4 -3,
  103 458.9 351.4 614.4 414.4 -3
16: 106 -14.7 -14.9 666.3 498.9 0.5 0.7, 100 27.7 31.2 610.7 94.2 0, 101 27.7 101.2 610.7 164.2 0,
  102 27.7 171.2 610.7 234.2 0, 103 27.7 241.2 610.7 304.2 0, 104 27.7 311.2 610.7 374.2 0, 105 27.7 381.2 610.7 444.2 0,
  305 320.3 412.1 -2, 304 320.3 342.1 -2, 303 320.3 272.1 -2, 302 320.3 202.1 -2, 301 320.3 132.1 -2, 300 320.3 62.1 -2
17: 100 3.5 214 26.5 250 -0.5, 101 613.5 214 636.5 250 -0.5
18: 103 -14.7 -14.9 666.3 498.9 1 0.7, 100 27.7 31.2 610.7 94.2 0, 102 256 137 384 233 -3 1, 101 57 93.5 582 460.5 -2,
  300 122.1 273.9 -3, 301 320.3 62.1 -2
19: 100 188 173.1 455 352.9 -3, 101 206.5 214.5 433.5 237.5 -3.5, 102 227.5 260.5 288.5 288.5 -3.5,
  103 329 260.5 417 288.3 -3.5
29: 105 -14.7 -14.9 666.3 498.9 0.5 0.7, 104 -8.1 349.2 631.9 452 0, 100 27.7 31.2 610.7 94.2 0,
  101 27.7 101.2 610.7 164.2 0, 102 27.7 171.2 610.7 234.2 0, 103 27.7 241.2 610.7 304.2 0, 303 320.3 272.1 -2,
  302 320.3 202.1 -2, 301 320.3 132.1 -2, 300 320.3 62.1 -2, 304 61.4 375.8 -2
36: 101 542 411 574 443 -0.5 0, 100 30.5 347 591.5 449 0, 300 80 371 -2
37: 101 51 301 275 351 -1, 100 369 301 593 351 -1, 300 475.4 324.9 -2, 301 156.8 324.9 -2
38: 100 129.5 4.5 628.5 45.5 5, 300 473.7 20 4.5
39: 100 65 264.5 120 294.5 -3, 101 120 264.5 172 294.5 -3, 102 172 264.5 247 294.5 -3, 103 65 294.5 120 319.5 -3,
  104 120 294.5 172 319.5 -3, 105 172 294.5 247 319.5 -3, 106 65 319.5 120 347.5 -3, 107 120 319.5 172 347.5 -3,
  108 172 319.5 247 347.5 -3, 300 97 292 -10, 301 97 322 -10, 302 247 347.5 -10
40: 100 234 162.5 289 192.5 -3, 101 289 162.5 341 192.5 -3, 102 341 162.5 416 192.5 -3, 103 234 192.5 289 217.5 -3,
  104 289 192.5 341 217.5 -3, 105 341 192.5 416 217.5 -3, 106 234 217.5 289 245.5 -3, 107 289 217.5 341 245.5 -3,
  108 341 217.5 416 245.5 -3, 300 266 190 -10, 301 266 220 -10, 302 416 245.5 -10
41: 100 54 112.5 586 392.3 -3, 101 249.5 305.4 310.7 337.8 -4, 102 320.5 305.4 406.9 337.8 -4, 300 320 248 -10,
  301 320 228 -10
45: 100 571 408 605 442 -1, 101 571 408 605 442 -1
46: 500 -26 -26.5 46 38.5 0
51: 100 3.5 392 26.5 428 3, 101 595.5 392 618.5 428 3
54: 101 141.9 88.3 168.1 111.7 -14, 104 141.9 118.3 168.1 141.7 -14, 102 141.9 148.3 168.1 171.7 -14,
  103 141.9 178.3 168.1 201.7 -14, 105 138.3 227.4 171.7 252.6 -14, 106 138.3 257.4 171.7 282.6 -14,
  107 138.3 287.4 171.7 312.6 -14, 108 138.3 317.4 171.7 342.6 -14, 109 137.9 368.3 172.1 401.7 -14,
  110 134.7 404.7 175.3 435.3 -14, 100 -14.7 -14.9 666.3 498.9 -12 0.8, 111 -147 123.8 -137 133.8 0, 300 320 45 -15,
  310 245 402 -15, 309 245 367 -15, 308 245 316 -15, 307 245 286 -15, 306 245 256 -15, 305 245 226 -15, 304 245 176 -15,
  303 245 146 -15, 302 245 116 -15, 301 245 86 -15
56: 102 -14.7 -14.9 666.3 498.9 -12 1, 100 127.9 187.6 514.6 275.4 -15.1, 103 127.9 187.6 514.6 275.4 -14.5 0,
  101 25 197.2 579.4 262.6 -13.9
57: 100 430.5 426.5 605.5 449.5 -15 0.8, 101 430.5 426.5 605.5 449.5 -14.5 0, 102 430.5 426.5 605.5 449.5 -14 0
60: 100 54 152.5 586 352.3 -3, 101 249.5 275.4 310.7 307.8 -4, 102 320.5 275.4 406.9 307.8 -4, 300 320 248 -10,
  301 320 228 -10
`;

test('every part of the story windows is in its place', () => {
  let count = 0;
  for (const line of NODES.trim().split(/\n(?=\d)/)) {
    const [n, parts] = line.split(': ');
    const window = opened(Number(n));
    assert.deepEqual(window.clip, { slot: 2, frame: 0 });
    for (const part of parts.split(/,\s+/)) {
      const [id, ...numbers] = part.split(' ').map(Number);
      const what = `window ${n}, node ${id}:`;
      if (numbers.length > 3) {
        nearAll(window.box(id), numbers.slice(0, 4), 0.6, what);
        nearAll(window.restBox(id), numbers.slice(0, 4), 0.6, what);
        near(window.node(id).z, numbers[4], 0.01, what);
        near(window.node(id).alpha, numbers[5] ?? 1, 0.01, what);
      } else {
        const { x, y, z } = window.textPlace(id);
        nearAll([x, y, z], numbers, 0.6, what);
      }
      count += 1;
    }
  }
  assert.equal(count, 142);
});

test('a window can stand somewhere else', () => {
  const window = opened(8, { x: 750, y: 50, z: 300 });
  nearAll(window.box(100), [3, 205, 183, 385], 0.7);
  near(window.node(100).z, 300, 0.01);
  assert.deepEqual(window.shift, { x: -430, y: 190 });
  window.shift = { x: 0, y: 0 };
  nearAll(window.box(100), [433, 15, 613, 195], 0.7);
});

test('the talk window shows whom it is told to', () => {
  const window = opened(8);
  const [dark, , face] = window.meshes;
  assert.deepEqual([window.shows(dark), window.shows(face)], [false, false]);
  window.portrait = 1;
  assert.deepEqual([window.shows(dark), window.shows(face), window.textureShift(face)], [true, true, null]);
  const cells = [2, 3, 4, 5].map((number) => {
    window.portrait = number;
    return window.textureShift(face).slice(4).map((value) => value.toFixed(3)).join();
  });
  assert.equal(new Set(cells).size, 4);
});

test('a list stays in the picture, however long its lines are in English', async () => {
  useEnglish({ messages: {}, words: {}, pictures: [] });
  try {
    for (const [n, first] of [[39, 100], [40, 100], [42, 100], [59, 201]]) {
      const window = new Window(n, createAssets(), { instant: true }).open();
      window.setList(['W'.repeat(90), 'short'], 0); // also before its files are there
      await new Promise((resolve) => { setImmediate(resolve); });
      window.update();
      const [left, right] = [window.box(first)[0], window.box(first + 2)[2]];
      assert.ok(left >= 0 && right <= 640, `window ${n}: ${left} to ${right}`);
      const { room, align } = window.areas.get(300);
      const start = window.textPlace(300).x - (align === 'center' ? room / 2 : 0);
      assert.ok(start > left && start + room < right, `the text of window ${n}: ${start} to ${start + room}`);
    }
  } finally {
    useEnglish(null);
  }
});

test('lists grow with their text', () => {
  const line = (letters) => 'あ'.repeat(letters);
  const check = (n, lines, box) => {
    const window = opened(n);
    window.setList(lines, 0);
    window.update();
    nearAll([...window.box(100).slice(0, 2), ...window.box(108).slice(2)], box, 0.1, `window ${n}`);
    // The nine pieces still touch.
    const pairs = (list, a, b) => list.forEach(([one, two]) => near(window.box(one)[a], window.box(two)[b], 0.01));
    pairs([[100, 101], [101, 102], [106, 107], [107, 108]], 2, 0);
    pairs([[100, 103], [103, 106], [102, 105], [105, 108]], 3, 1);
    return window;
  };
  check(39, [line(5)], [65, 264.5, 247, 347.5]);
  check(40, ['短い'], [234, 162.5, 416, 245.5]);
  check(39, Array(6).fill(line(3)), [65, 114.5, 247, 347.5]);
  check(40, Array(4).fill(line(10)), [174, 117.5, 476, 290.5]);
  const nine = check(40, Array(9).fill(line(4)), [234, 42.5, 416, 365.5]);
  const chapters = check(40, [...Array(6).fill(line(9)), line(21)], [42, 72.5, 608, 335.5]);
  const { x, y } = chapters.textPlace(300);
  nearAll([x, y], [74, 100], 0.6);
  // 24 high letters every 30 pixels: each row has its own strip.
  nearAll(chapters.rowBox(0), [42, 97, 608, 127], 0.6);
  nearAll(chapters.rowBox(6), [42, 277, 608, 307], 0.6);
  assert.deepEqual(chapters.areas.get(300).lines.map(({ color }) => color), [CHOSEN, ...Array(6).fill(null)]);
  near(nine.areas.get(300).line, 30, 0.001);
  // Half letters count half: eleven of them are five whole ones.
  check(40, ['abcdefghijk'], [234, 162.5, 416, 245.5]);
});

test('a smaller window is the same in small, with its list and its letters', () => {
  const lines = ['短い', 'もう少し長い行です', '三'];
  const [usual, small] = [1, 0.5].map((scale) => {
    const window = new Window(40, assets, { instant: true, scale }).open();
    window.setList(lines, 1);
    window.update();
    return window;
  });
  const half = (list) => list.map((n) => n / 2);
  for (let id = 100; id < 109; id += 1) nearAll(small.box(id), half(usual.box(id)), 0.1, `${id}`);
  for (const row of [0, 2]) nearAll(small.rowBox(row), half(usual.rowBox(row)), 0.1, `row ${row}`);
  const lookOf = (window) => {
    const { x, y } = window.textPlace(300);
    const { size, line } = window.areas.get(300);
    return [x, y, size, line];
  };
  nearAll(lookOf(small), half(lookOf(usual)), 0.1);
  assert.equal(small.textPlace(300).z, usual.textPlace(300).z, 'and as deep');
});

test('some parts add their light', () => {
  const adding = {};
  for (let n = 1; n <= 60; n += 1) {
    const window = opened(n);
    const count = window.meshes.filter(({ adds }) => adds).length;
    if (count) adding[n] = count;
  }
  assert.deepEqual(adding, { 2: 2, 21: 1, 22: 1, 23: 1, 31: 1, 32: 1, 55: 2, 56: 1 });
});

test('colours and alpha stay inside 0 to 1', () => {
  for (let n = 1; n <= 60; n += 1) {
    const window = new Window(n, assets).open();
    for (let i = 0; i < 260; i += 1) {
      window.update();
      for (const { color, matrix } of window.meshes) {
        assert.ok(color.every((value) => value >= 0 && value <= 1), `window ${n}`);
        assert.ok(matrix.every(Number.isFinite), `window ${n}`);
      }
    }
  }
});

test('lit parts and hidden ones', () => {
  const window = opened(43);
  const word = window.meshes.find((mesh) => window.textureShift(mesh) === null && mesh.shift);
  assert.equal(window.textureShift(word), null);
  for (const id of [100, 101, 102, 103]) window.lit.add(id);
  nearAll(window.textureShift(word), [1, 0, 0, 1, 0, -0.91], 0.01);

  const message = opened(10);
  message.setText(300, 'はい');
  assert.ok(message.textPlace(300));
  message.hiddenNodes.add(100);
  assert.equal(message.textPlace(300), null, 'the text hangs on the panel');
  message.hiddenNodes.clear();
  assert.ok(message.visible);
  message.hidden = true;
  assert.equal(message.visible, false);
});

test('pictures in windows', () => {
  const window = new Window(18, assets, { z: 590 }).open();
  const picture = { image: { ready: false, missing: false, width: 128, height: 96 }, node: 102 };
  window.pictures.push(picture);
  run(window, 8);
  assert.equal(window.picturePlace(picture), null, 'not loaded yet');
  picture.image.ready = true;
  assert.ok(window.node(102).alpha < 1);
  assert.equal(window.picturePlace(picture).alpha, 1, 'it does not fade in');
  near(window.picturePlace({ ...picture, fades: true }).alpha, window.node(102).alpha, 1e-6);
  until(window, () => window.settled);
  const { left, top, width, height, z } = window.picturePlace(picture);
  nearAll([left, top, left + width, top + height, z], [256, 137, 384, 233, 582], 0.6);
  window.close().update();
  assert.equal(window.picturePlace(picture), null);
  assert.ok(window.picturePlace({ ...picture, fades: true }));
});

test('a layer of its own for text and pictures', () => {
  const layer = new Window(null, null, { z: 601 });
  layer.addArea('caption', { x: 320, y: 400, size: 26, align: 'center' });
  layer.setText('caption', '一行目\n二行目');
  assert.equal(layer.visible, false);
  layer.open().update();
  assert.deepEqual([layer.visible, layer.settled], [true, true]);
  const { x, y, z, alpha } = layer.textPlace('caption');
  assert.deepEqual([x, y, z, alpha], [320, 400, 601, 1]);
  assert.equal(layer.areas.get('caption').lines.length, 2);
  assert.equal(layer.close().gone, true);
});

test('text keeps to its grid', () => {
  assert.equal(textWidth('あaｱ　', 20), 40);
  const area = { size: 20, line: 25, align: 'left', block: false, squeeze: 1 };
  const lines = (...texts) => texts.map((text) => ({ text, color: null }));
  const places = (letters) => letters.map(({ char, x, y }) => [char, x, y]);
  const left = places(layOut({ ...area, lines: lines('あa い', 'う') }));
  assert.deepEqual(left, [['あ', 0, 0], ['a', 20, 0], ['い', 40, 0], ['う', 0, 25]]);
  assert.deepEqual(places(layOut({ ...area, align: 'center', lines: lines('あい　') })), [['あ', -20, -10], ['い', 0, -10]]);
  assert.deepEqual(places(layOut({ ...area, align: 'right', lines: lines('あい') })), [['あ', -40, 0], ['い', -20, 0]]);
  // One line of a question has its top 20 above the node, two have theirs at 30 and 10 (0x34a4e0).
  const block = { ...area, line: 20, align: 'center', block: true };
  assert.deepEqual(places(layOut({ ...block, lines: lines('あ') })), [['あ', -10, -20]]);
  assert.deepEqual(places(layOut({ ...block, lines: lines('あ', 'い') })), [['あ', -10, -30], ['い', -10, -10]]);
  const narrow = layOut({ ...area, squeeze: 0.7, lines: lines('あい') });
  nearAll([narrow[1].x, narrow[1].width], [14, 14], 1e-9);

  const fields = (n, id) => {
    const { size, line, align, block: isBlock, squeeze } = opened(n).areas.get(id);
    return [size, line, align, isBlock, squeeze];
  };
  assert.deepEqual(fields(10, 300), [25, 25, 'left', false, 1]);
  assert.deepEqual(fields(11, 300), [25, 25, 'center', false, 1]);
  assert.deepEqual(fields(34, 301), [20, 20, 'right', false, 1]);
  assert.deepEqual(fields(60, 300), [20, 20, 'center', true, 1]);
  assert.deepEqual(fields(35, 313), [20, 20, 'left', false, 0.7]);
  assert.deepEqual(fields(35, 314), [20, 20, 'left', false, 1]);
});

test('a text that stays the same is not laid out again', () => {
  const window = opened(10);
  window.setText(300, 'あ\nい');
  const { lines } = window.areas.get(300);
  window.setText(300, ['あ', 'い']);
  assert.equal(window.areas.get(300).lines, lines);
  window.setText(300, ['あ', { text: 'い', color: CHOSEN }]);
  assert.notEqual(window.areas.get(300).lines, lines);
  window.setText(300, null);
  assert.deepEqual(window.areas.get(300).lines, []);
});

test('buttons for fingers grow, but not over each other', () => {
  const [first, second, far] = [[100, 100, 300, 130], [100, 140, 300, 170], [320, 100, 360, 130]];
  assert.deepEqual(growBox(first, [second, far], [0, 0]), first, 'a mouse needs no more');
  // Up: all it wants. Down: half of the way to the next one.
  assert.deepEqual(growBox(first, [second, far], [75, 75]), [100, 77.5, 300, 135]);
  // Sideways to the left, and half of the way to the right. The one below is as wide as before and still in the way.
  assert.deepEqual(growBox(far, [first, second], [75, 0]), [310, 100, 377.5, 130]);
  assert.deepEqual(growBox([0, 0, 20, 20], [], [75, 75]), [0, 0, 47.5, 47.5], 'not over the edge');
});

const steps = (cursor, frames) => Array.from({ length: frames }, (_, i) => (cursor.update() ? i : -1)).filter((i) => i >= 0);

test('a held key steps at once, after 60 frames, and then every 10', () => {
  const cursor = new Cursor({ count: 100 });
  cursor.press(1);
  assert.deepEqual(steps(cursor, 95), [0, 60, 70, 80, 90]);
  assert.equal(cursor.index, 5);
  cursor.press(1); // the browser's own repeat
  assert.deepEqual(steps(cursor, 6), [5]);
  cursor.release(1);
  assert.deepEqual(steps(cursor, 100), []);

  cursor.press(1);
  cursor.release(1);
  assert.deepEqual(steps(cursor, 100), [0], 'a short tap between two frames counts');

  const single = new Cursor({ count: 100, repeat: false });
  single.press(-1);
  assert.deepEqual(steps(single, 300), [0]);
  assert.equal(single.index, 99);
});

test('another key takes over, and letting go of the first changes nothing', () => {
  const cursor = new Cursor({ count: 10, index: 5 });
  cursor.press(1);
  cursor.update();
  cursor.press(-1);
  cursor.release(1);
  assert.equal(cursor.update(), 'moved');
  assert.equal(cursor.index, 5);
  assert.deepEqual(steps(cursor, 60), [59]);
});

test('the cursor goes round or stops', () => {
  const press = (cursor, step) => {
    cursor.press(step);
    const result = cursor.update();
    cursor.release(step);
    return [result, cursor.index];
  };
  const round = new Cursor({ count: 3 });
  assert.deepEqual(press(round, -1), ['moved', 2]);
  assert.deepEqual(press(round, 1), ['moved', 0]);
  const stopping = new Cursor({ count: 3, index: 2, wrap: false });
  assert.deepEqual(press(stopping, 1), ['end', 2]);
  assert.equal(stopping.heading, 1);
  assert.deepEqual(press(stopping, -1), ['moved', 1]);
  assert.deepEqual(press(new Cursor({ count: 1 }), 1), [null, 0]);
  assert.deepEqual(press(new Cursor({ count: 0 }), 1), [null, 0]);
});

test('keys pressed while a window still opens are forgotten', () => {
  const cursor = new Cursor({ count: 3 });
  cursor.press(1);
  cursor.release(1);
  assert.equal(cursor.update(false), null);
  assert.equal(cursor.update(), null);
  assert.equal(cursor.index, 0);
});
