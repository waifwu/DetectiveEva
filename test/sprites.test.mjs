// The pictures that particles and shadows share, and those of a model, without a graphics card.
import assert from 'node:assert/strict';
import test from 'node:test';

import { ModelKit } from '../web/three/model-kit.mjs';
import { SpriteKit } from '../web/three/sprites.mjs';

test('a picture that failed to load comes with the next scene', async (t) => {
  const asked = [];
  const image = { width: 1, height: 1 };
  let works = false;
  t.mock.method(globalThis, 'fetch', async (url) => {
    asked.push(url);
    if (!works) throw new TypeError('Failed to fetch');
    return { ok: true, blob: async () => ({}) };
  });
  globalThis.createImageBitmap = async () => image;
  t.after(() => { delete globalThis.createImageBitmap; });
  const settled = async (kit) => { while (!kit.ready) await new Promise((done) => { setTimeout(done, 1); }); };

  const kit = new SpriteKit();
  assert.equal(kit.ready, false);
  await settled(kit); // the scene goes on without them
  assert.deepEqual(kit.textures.map((texture) => texture.version), [0, 0]);
  works = true;
  kit.load();
  await settled(kit);
  assert.deepEqual(kit.textures.map((texture) => [texture.image, texture.version]), [[image, 1], [image, 1]]);
  kit.load();
  assert.equal(asked.length, 4);
});

test('a model that goes gives back all of its pictures, also one that comes too late', async () => {
  const open = new Set();
  const answers = new Map(); // by path: brings the picture
  const picture = (path) => new Promise((resolve) => {
    answers.set(path, () => {
      open.add(path);
      resolve({ width: 1, height: 1, close: () => open.delete(path) });
    });
  });
  const kit = new ModelKit({ textures: [], worlds: [], clumps: [] }, { picture });
  for (const path of ['face', 'pin', 'late']) kit.picture(path);
  answers.get('face')();
  answers.get('pin')();
  await new Promise(setImmediate);
  assert.deepEqual([kit.textures.length, open.size], [2, 2]);
  kit.dispose();
  assert.equal(open.size, 0);
  answers.get('late')();
  await new Promise(setImmediate);
  assert.equal(open.size, 0);
});
