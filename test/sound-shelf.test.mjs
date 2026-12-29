// How much decoded sound is kept, and which goes first.
// Run with: node --test test/
import assert from 'node:assert/strict';
import test from 'node:test';

import { Shelf } from '../web/sound-shelf.mjs';

/** A shelf whose sounds last as many seconds as their address says. `asked` has every load, `end` ends those of `held`. */
function makeShelf(seconds) {
  const page = { asked: [], held: new Map(), isThere: true };
  page.shelf = new Shelf(seconds, async (url) => {
    page.asked.push(url);
    if (page.held.has(url)) await page.held.get(url).promise;
    return page.isThere ? { duration: Number(url.split(' ')[1]) } : null;
  });
  return page;
}

test('what nobody has asked for the longest makes room, and is loaded again when it is wanted', async () => {
  const { shelf, asked } = makeShelf(10);
  for (const url of ['a 4', 'b 4', 'a 4']) await shelf.get(url);
  assert.deepEqual(asked, ['a 4', 'b 4']);
  await shelf.get('c 4');
  assert.equal(shelf.filled, 8);
  await shelf.get('a 4');
  assert.deepEqual(asked, ['a 4', 'b 4', 'c 4'], 'a was asked for after b');
  assert.equal((await shelf.get('b 4')).duration, 4);
  assert.deepEqual(asked, ['a 4', 'b 4', 'c 4', 'b 4']);
});

test('two that ask at the same time share one load, and what still loads is not dropped', async () => {
  const { shelf, asked, held } = makeShelf(5);
  held.set('slow 1', Promise.withResolvers());
  const both = [shelf.get('slow 1'), shelf.get('slow 1')];
  for (const url of ['a 4', 'b 4']) await shelf.get(url);
  held.get('slow 1').resolve();
  const [one, other] = await Promise.all(both);
  assert.equal(one, other);
  await shelf.get('slow 1');
  assert.deepEqual(asked, ['slow 1', 'a 4', 'b 4']);
  assert.equal(shelf.filled, 5);
});

test('one that is longer than all the room stays until the next comes', async () => {
  const { shelf, asked } = makeShelf(5);
  await shelf.get('long 9');
  await shelf.get('long 9');
  assert.deepEqual(asked, ['long 9']);
  await shelf.get('a 1');
  assert.equal(shelf.filled, 1);
});

test('a sound that could not be loaded is asked for again', async () => {
  const page = makeShelf(5);
  page.isThere = false;
  assert.equal(await page.shelf.get('a 1'), null);
  page.isThere = true;
  assert.equal((await page.shelf.get('a 1')).duration, 1);
  assert.deepEqual(page.asked, ['a 1', 'a 1']);
  assert.equal(page.shelf.filled, 1);
});
