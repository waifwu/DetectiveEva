import assert from 'node:assert/strict';
import test from 'node:test';
import { TITLE_MUSIC } from '../engine/title.mjs';
import { CHOSEN } from '../engine/windows.mjs';
import { readExtras } from '../extras.mjs';
import { describe, isOpen, thumbnailOf } from '../web/collection.mjs';
import { Enlarged } from '../web/enlarged.mjs';
import { goRound, pagesOf } from '../web/pages.mjs';
import { SOUNDS } from '../web/windows/choice.mjs';
import { Frame } from '../web/windows/frame.mjs';
import { GalleryPage } from '../web/windows/gallery.mjs';
import { MusicPage } from '../web/windows/music.mjs';
import { makeDesk } from './bare-desk.mjs';

const extras = readExtras();
const entryOf = (number) => extras.gallery.find((entry) => entry.number === number);

const TALL = 'cg/037';

/** Pictures without files. `loading` are paths that are still on their way. */
function makePictures() {
  const pictures = { loading: new Set(), asked: [], handles: new Map() };
  pictures.get = (path) => {
    pictures.asked.push(path);
    if (!pictures.handles.has(path)) {
      const ready = !pictures.loading.has(path);
      pictures.handles.set(path, { path, ready, missing: false, width: ready ? 640 : 0, height: ready ? (path === TALL ? 962 : 480) : 0 });
    }
    return pictures.handles.get(path);
  };
  return pictures;
}

/** EXTRA on a desk without a page. Among its sounds are the tunes, as `['tune', n]`. */
async function openExtra({ seen = null, start = 0, isCalm = true } = {}) {
  const page = await makeDesk({ isCalm });
  const { desk, sounds } = page;
  const game = { desk, extras, seen, pictures: makePictures(), playTune: (n) => sounds.push(['tune', n]) };
  const frame = desk.open(new Frame({ name: 'Extra', start, pages: [new GalleryPage({ game }), new MusicPage({ game })] }));
  /** The text in an area of a window, or null. */
  page.textOf = (n, area) => {
    const { lines } = frame.page.windows.find((window) => window.n === n).areas.get(area);
    return lines.map(({ text }) => text).join('\n') || null;
  };
  page.run(40);
  return Object.assign(page, { frame, game });
}

const lookingAt = ({ desk, frame }) => (desk.active === frame ? 'tabs' : desk.active === frame.page ? frame.page.choice.index : 'picture');

test('the shelf has eleven pages of nine, the music two', () => {
  const shelf = pagesOf(extras.gallery, 9);
  assert.deepEqual([shelf.length, new Set(shelf.map(({ length }) => length))], [11, new Set([9])]);
  assert.deepEqual(pagesOf(extras.music, 14).map(({ length }) => length), [14, 8]);
  assert.deepEqual([goRound(0, -1, 11), goRound(10, 1, 11), goRound(4, 1, 11), goRound(0, 0, 11)], [10, 0, 5, 0]);
});

test('a picture is open once its first version has been seen', () => {
  const entry = entryOf(6);
  const [first, second] = entry.pictures;
  const seenFirst = new Set([19000 + first]);
  assert.deepEqual([isOpen(entry, seenFirst), isOpen(entry, new Set([19000 + second])), isOpen(entry, null)], [true, false, true]);
  assert.match(thumbnailOf(entry, seenFirst), /^tcg\/\d{3}$/);
  assert.equal(thumbnailOf(entry, new Set()), 'nothumb');
  assert.equal(describe(entry, seenFirst), 'Picture 6, chapter 1, 2 versions');
  assert.equal(describe(entry, new Set()), 'Picture 6, not seen in the story yet');
  assert.equal(describe(entryOf(1), null), 'Picture 1, chapter 0');
  assert.deepEqual([...new Set(extras.gallery.map((one) => describe(one, null).split(', ')[1]))], [
    'chapter 0', 'chapter 1', 'chapter 2', 'chapter 3', 'chapter 4', 'chapter 5', 'last chapter', 'title cards',
  ]);
});

test('an enlarged picture goes round its versions, and the next one is always loaded', () => {
  const pictures = makePictures();
  const entry = entryOf(84);
  const paths = entry.pictures.map((n) => `cg/${String(n).padStart(3, '0')}`);
  const picture = new Enlarged(entry, pictures.get);
  assert.deepEqual([pictures.asked, picture.handle.path, picture.name], [paths.slice(0, 2), paths[0], 'Picture 84, version 1 of 3']);
  picture.turn();
  picture.turn();
  assert.deepEqual([picture.handle.path, picture.name, pictures.asked.at(-1)], [paths[2], 'Picture 84, version 3 of 3', paths[0]]);
  picture.turn();
  assert.deepEqual([picture.at, picture.handle.path, picture.spare], [0, paths[0], 0]);
});

test('only what is taller than the screen can be moved', () => {
  const tall = new Enlarged(entryOf(5), makePictures().get);
  assert.deepEqual([tall.spare, tall.name], [482, 'Picture 5']);
  tall.slide(600);
  assert.equal(tall.down, 482);
  tall.slide(-5);
  assert.equal(tall.down, 0);
  assert.deepEqual([0, 0.05, 0.5, 0.95, 1].map((part) => tall.downAt(part)), [0, 0, 241, 482, 482]);
});

test('a slow or missing picture says so', () => {
  const pictures = makePictures();
  pictures.loading.add(TALL);
  const picture = new Enlarged(entryOf(5), pictures.get);
  for (let i = 0; i < 20; i += 1) picture.update();
  assert.equal(picture.status, '');
  picture.update();
  assert.equal(picture.status, 'Loading the picture.');
  Object.assign(picture.handle, { ready: true, missing: true });
  assert.match(picture.status, /couldn't be loaded/);
  Object.assign(picture.handle, { missing: false, height: 962 });
  assert.deepEqual([picture.status, picture.spare], ['', 482]);
});

test('off the side of the shelf the next page comes, with the cursor in the same row', async () => {
  const page = await openExtra();
  assert.deepEqual([lookingAt(page), page.textOf(34, 300), page.textOf(34, 301)], ['tabs', null, '１／１１']);
  page.tap('confirm');
  page.run(2);
  assert.deepEqual([lookingAt(page), page.caption, page.textOf(34, 300)], [0, 'Picture 1, chapter 0', '第零章']);
  page.tap('down', 'left');
  assert.deepEqual([lookingAt(page), page.textOf(34, 301), page.textOf(34, 300)], [5, '１１／１１', '最終章　『渚』']);
  const arrows = page.frame.page.windows.find(({ n }) => n === 50);
  assert.deepEqual([...arrows.lit], [100]);
  page.run(15);
  assert.deepEqual([...arrows.lit], []);
  page.tap('right');
  assert.deepEqual([lookingAt(page), page.textOf(34, 301), [...arrows.lit]], [3, '１／１１', [101]]);
  assert.deepEqual(page.takeSounds(), [SOUNDS.confirm, SOUNDS.move, SOUNDS.move, SOUNDS.move]);

  // The page stays as it is when the cursor goes back to the tabs, and starts anew when its tab is chosen again.
  page.tap('right', 'right', 'right', 'cancel');
  assert.deepEqual([lookingAt(page), page.textOf(34, 301), page.textOf(34, 300)], ['tabs', '２／１１', null]);
  page.tap('right');
  page.run(40);
  page.tap('left');
  page.run(40);
  assert.equal(page.textOf(34, 301), '１／１１');
});

test('the arrows can be clicked, also from the tabs', async () => {
  const page = await openExtra();
  page.click('Next page');
  assert.deepEqual([page.textOf(34, 301), lookingAt(page)], ['２／１１', 0]);
  page.click('Previous page');
  page.click('Previous page');
  assert.deepEqual([page.textOf(34, 301), lookingAt(page)], ['１１／１１', 2]);
});

test('a picture the story has not shown stays shut', async () => {
  const page = await openExtra({ seen: new Set([19000 + entryOf(2).pictures[0]]) });
  page.tap('confirm', 'confirm');
  page.run(2);
  assert.deepEqual([lookingAt(page), page.textOf(34, 300)], [0, null]);
  assert.equal(page.caption, 'Picture 1, not seen in the story yet');
  assert.deepEqual(page.takeSounds(), [SOUNDS.confirm]);
  const { pictures } = page.frame.page.windows.find(({ n }) => n === 34);
  assert.deepEqual(pictures.map(({ image }) => image.path === 'nothumb'), [true, false, true, true, true, true, true, true, true]);
  page.tap('right');
  assert.equal(page.textOf(34, 300), '第零章');
  page.tap('confirm');
  assert.equal(lookingAt(page), 'picture');
});

test('the light goes from one picture to the next in five steps', async () => {
  const page = await openExtra({ isCalm: false });
  page.run(60);
  page.tap('confirm');
  const { pictures } = page.frame.page.windows.find(({ n }) => n === 34);
  const shades = () => pictures.slice(0, 2).map(({ shade }) => Number(shade.toFixed(2)));
  assert.deepEqual(shades(), [1, 0.5]);
  page.tap('right');
  assert.deepEqual(shades(), [0.9, 0.6]);
  page.run(4);
  assert.deepEqual(shades(), [0.5, 1]);

  // After a page is turned the old pictures go before the new ones come.
  page.tap('left', 'left');
  const first = pictures[0].image;
  page.run(3);
  assert.equal(pictures[0].image, first);
  page.run(7);
  assert.deepEqual([pictures[0].image.path, pictures[0].alpha], [thumbnailOf(entryOf(91), null), 1]);
});

test('an enlarged picture shows its versions one after the other', async () => {
  const page = await openExtra({ isCalm: false });
  page.run(60);
  page.tap('confirm', 'down', 'right', 'right');
  page.takeSounds();
  page.tap('confirm');
  page.run(30);
  const screen = page.desk.active;
  const [layer] = screen.windows;
  assert.deepEqual([layer.pictures.length, layer.pictures[0].alpha], [1, 1]);
  assert.equal(page.caption, 'Picture 6, version 1 of 2. Press for the next one.');
  page.tap('confirm');
  page.run(1);
  assert.deepEqual(layer.pictures.map(({ alpha }) => alpha), [1, 0.4]);
  page.tap('confirm'); // too early
  page.run(5);
  assert.deepEqual([layer.pictures.length, page.caption.slice(0, 27)], [1, 'Picture 6, version 2 of 2. ']);
  page.tap('cancel');
  assert.deepEqual([lookingAt(page), screen.isOpen], [5, true]); // it fades while the shelf has the input again
  page.run(5);
  assert.equal(screen.isOpen, false);
  assert.deepEqual(page.takeSounds(), [SOUNDS.confirm, SOUNDS.confirm, SOUNDS.cancel]);
});

test('a tall picture moves as long as a key is held, and its arrows go after five seconds', async () => {
  const page = await openExtra();
  page.tap('confirm', 'down', 'right', 'confirm');
  page.run(30);
  const { active: screen } = page.desk;
  const [layer, , arrows] = screen.windows; // between them is the black ground
  const top = () => layer.pictures[0].y - 481;
  assert.deepEqual([page.caption, top(), [...arrows.lit]], ['Picture 5. Move up or down to see the rest.', 0, [101]]);
  page.desk.press('down');
  page.run(10);
  page.desk.release('down');
  page.run(1);
  assert.deepEqual([top(), [...arrows.lit], arrows.hidden], [-50, [100, 101], false]);
  page.run(300);
  assert.deepEqual([top(), arrows.hidden], [-50, true]);

  page.tap('confirm');
  page.run(1);
  assert.deepEqual([top(), [...arrows.lit], arrows.hidden], [-482, [100], false]);

  // The mouse leads it, but only once it moves.
  page.desk.point(100, 240);
  page.run(1);
  assert.equal(top(), -482);
  page.desk.point(100, 20);
  page.run(1);
  assert.equal(top(), 0);
  page.takeSounds();
  page.click('The rest of the picture');
  page.desk.point(100, 23);
  page.run(1);
  assert.deepEqual([top(), page.takeSounds()], [-482, [SOUNDS.confirm]]);
  page.tap('cancel');
  page.run(2);
  assert.deepEqual([lookingAt(page), page.takeSounds()], [4, [SOUNDS.cancel]]);
});

/** The buttons of the music page. Only they can be pressed in. */
const tunesOf = ({ groups }) => groups.flatMap(({ items }) => items).filter((item) => 'pressed' in item);

test('the title\'s music is silent in the music page, and comes back outside', async () => {
  const page = await openExtra({ start: 1 });
  assert.deepEqual(page.takeSounds(), []);
  page.tap('confirm');
  assert.deepEqual([page.takeSounds(), page.textOf(35, 314)], [[SOUNDS.confirm, ['tune', 0]], '１／２']);
  page.tap('down', 'confirm');
  page.run(1);
  assert.deepEqual(page.takeSounds(), [SOUNDS.move, ['tune', 3], SOUNDS.confirm]);
  assert.equal(page.caption, 'The Rain Moves Off, playing');
  const area = page.frame.page.windows.find(({ n }) => n === 35).areas.get(302);
  assert.deepEqual([area.lines[0].color, tunesOf(page).filter(({ pressed }) => pressed).length], [CHOSEN, 1]);

  page.tap('cancel');
  assert.deepEqual([page.takeSounds(), lookingAt(page), area.lines[0].color], [[['tune', 0], SOUNDS.cancel], 2, null]);
  page.tap('cancel');
  assert.deepEqual([page.takeSounds(), lookingAt(page)], [[SOUNDS.cancel, ['tune', TITLE_MUSIC]], 'tabs']);
});

test('a tune can follow another one, stops when picked again, and when the page is left', async () => {
  const page = await openExtra({ start: 1 });
  page.click('A Cruel Angel\'s Thesis');
  assert.deepEqual(page.takeSounds(), [['tune', 1], SOUNDS.confirm]);
  page.click('a Ray Of Light');
  assert.deepEqual(page.takeSounds(), [['tune', 2], SOUNDS.confirm]);
  page.click('a Ray Of Light, playing');
  assert.deepEqual(page.takeSounds(), [['tune', 0], SOUNDS.cancel]);
  page.click('a Ray Of Light');
  page.takeSounds();
  page.click('Pictures');
  assert.deepEqual(page.takeSounds().filter(Array.isArray), [['tune', TITLE_MUSIC]]);
});

test('all tunes have a name in English, and the second page starts at its first', async () => {
  const page = await openExtra({ start: 1 });
  page.tap('confirm');
  const names = () => tunesOf(page).map(({ gloss }) => gloss);
  const first = names();
  page.tap('down', 'right', 'right');
  assert.deepEqual([lookingAt(page), page.textOf(35, 314), page.textOf(35, 300), page.textOf(35, 308)], [0, '２／２', 'Ｅｖｉｌ　Ａｔｔａｃｋ', null]);
  const all = [...first, ...names()];
  assert.equal(new Set(all).size, 22);
  for (const name of all) assert.match(name, /^[\x20-\x7e]+$/);

  // The page has only four lines.
  page.tap('down', 'down', 'down');
  assert.equal(lookingAt(page), 6);
  page.tap('down');
  assert.equal(lookingAt(page), 0);
});
