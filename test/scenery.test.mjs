// The files of scenes that are loaded ahead: that they are shared, and that they go again.

import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

import { Assets } from '../engine/assets.mjs';
import { Scenery } from '../web/scenery.mjs';
import { GAME, readScript } from './files.mjs';

const DISC = join(GAME, 'data', 'DATA01', 'd');
const FOLDERS = ['chr', 'map', 'ptd', 'prm', 'win'];

setFlagsFromString('--expose_gc');
const collect = runInNewContext('gc');

const { fetch: realFetch } = globalThis;
const { model } = Assets.prototype;
let asked = []; // files, as the page asks the server for them
let made = new Map(); // by number: a weak hold on each `Assets` that was asked for a model

globalThis.fetch = async (address) => {
  if (address === '/3d.json') {
    const names = FOLDERS.flatMap((folder) => readdirSync(join(DISC, folder), { recursive: true }).map((name) => `${folder}/${name}`));
    return { ok: true, json: async () => names };
  }
  const file = join(DISC, address.replace(/^\/3d\//, ''));
  if (!address.startsWith('/3d/') || !existsSync(file)) return { ok: false, status: 404 };
  if (!address.endsWith('.png')) asked.push(address);
  return { ok: true, arrayBuffer: async () => new Uint8Array(readFileSync(file)).buffer, blob: async () => null };
};
Assets.prototype.model = function remembered(n) {
  if (![...made.values()].some((ref) => ref.deref() === this)) made.set(made.size, new WeakRef(this));
  return model.call(this, n);
};
after(() => {
  globalThis.fetch = realFetch;
  Assets.prototype.model = model;
});

const load = (scenery, id) => scenery.load(`scene ${id}`, readScript(`btl/${id}/start`));
const prepare = (scenery, id) => scenery.prepare(`scene ${id}`, readScript(`btl/${id}/start`), { sounds() {} });

async function alive() {
  for (let i = 0; i < 4; i += 1) {
    await new Promise((done) => { setTimeout(done, 10); });
    collect();
  }
  return [...made.values()].filter((ref) => ref.deref()).length;
}

function begin() {
  [asked, made] = [[], new Map()];
  return new Scenery();
}

test('what was loaded ahead goes once it is no longer near, whether the scene came or not', async () => {
  const scenery = begin();
  const ids = [102, 103, 105, 106, 108, 109, 201];
  for (const [i, id] of ids.entries()) {
    await load(scenery, id);
    if (i % 2) prepare(scenery, id);
  }
  assert.ok(made.size > 4, `${made.size} were made`); // not every scene has somebody in it
  assert.ok(await alive() <= 2, `${await alive()} of ${made.size} are still there`);
  scenery.forgetAhead();
  assert.equal(await alive(), 0);
  scenery.clear();
});

test('a file that another scene has already is not read again, and stays when that one goes', async () => {
  const scenery = begin();
  await load(scenery, 102);
  const first = asked.length;
  assert.ok(first > 10);
  await load(scenery, 101); // the same place, Misato and her car
  assert.equal(new Set(asked).size, asked.length, 'nothing twice');
  assert.ok(asked.includes('/3d/map/001/001.rp2'));
  await load(scenery, 201); // now 102 goes
  prepare(scenery, 101);
  assert.ok(scenery.assets.place(1).data);
  assert.equal(new Set(asked).size, asked.length);
  scenery.clear();
  scenery.forgetAhead();
});

test('a scene that has gone before its files were there asks for no more of them', async () => {
  const scenery = begin();
  const loading = load(scenery, 102);
  scenery.forgetAhead();
  await loading;
  assert.deepEqual(asked, []);
  await load(scenery, 102);
  assert.ok(asked.length > 10, 'and can be loaded again');
  scenery.forgetAhead();
});
