// The copy of the site for Cloudflare Pages, and how the music plays from a server that gives only whole files.

import assert from 'node:assert/strict';
import fs, { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import path, { join } from 'node:path';
import { test } from 'node:test';

import { pageModules } from '../preloads.mjs';
import { FOLDERS, HERE, listFiles, readData } from '../site.mjs';
import { LIMITS, plan, problems } from '../tools/cloudflare.mjs';
import { createAssets } from './assets.mjs';
import { listScripts, readScript } from './files.mjs';

const copy = plan();
const textOf = (name) => copy.get(name).data.toString();
const threeDigits = (n) => String(n).padStart(3, '0');

test('Pages takes it: not too many files, and none too large', () => {
  assert.deepEqual(problems(copy), []);
  const large = { data: { length: LIMITS.bytes + 1 } };
  assert.match(problems(new Map([['/a.webm', large]])).join(), /^\/a\.webm has 25 MB/);
  assert.match(problems(new Map(Array.from({ length: LIMITS.files + 1 }, (_, i) => [`/${i}`, { data: '' }]))).join(), /^20001 files/);
});

test('both pages, the program and the data are in it, and nothing that is only for this computer', () => {
  assert.match(textOf('/index.html'), /<a class="play" id="play" href="\/play"/);
  assert.match(textOf('/play.html'), /<link rel="modulepreload" href="\/web\/game\.mjs">/);
  for (const page of ['/index.html', '/play.html']) {
    for (const [, address] of textOf(page).matchAll(/(?:href|src)="(\/[^"?#]+)"/g)) assert.ok(copy.has(address === '/play' ? '/play.html' : address), address);
  }
  for (const address of pageModules()) {
    assert.ok(copy.has(address), address);
    const program = readFileSync(join(HERE, address), 'utf8');
    for (const [, one] of program.matchAll(/'(\/(?:tex|win|en|es|3d|audio|web)\/[^'\s]+\.\w+)'/g)) assert.ok(copy.has(one), `${one} in ${address}`);
  }
  for (const name of ['scripts', 'extras', '3d', 'english', 'spanish']) assert.ok(JSON.parse(textOf(`/${name}.json`)), name);
  for (const name of copy.keys()) assert.doesNotMatch(name, /^\/(test|tools|research)\/|\.DS_Store|\/(front|index)\.html$(?<!^\/index\.html)/);
  assert.doesNotMatch([...copy.values()].filter(({ data }) => data).map(({ data }) => data.toString()).join('\n'), /\/Users\//);
});

test('the FLACs that tools/opus.mjs leaves beside the music and the voices stay out of it', (t) => {
  const audio = mkdtempSync(join(tmpdir(), 'detective-test-'));
  const real = FOLDERS.audio;
  t.after(() => {
    FOLDERS.audio = real;
    rmSync(audio, { recursive: true, force: true });
  });
  FOLDERS.audio = audio;
  for (const folder of ['music', 'voice', 'sfx', 'battle_sfx']) mkdirSync(join(audio, folder));
  for (const name of ['music/01.flac', 'music/01.webm', 'voice/a.flac', 'voice/a.opus', 'voice/b.opus.part', 'sfx/a001.flac', 'battle_sfx/b001.flac']) writeFileSync(join(audio, name), '');
  const names = [...listFiles().keys()].filter((address) => address.startsWith('/audio/'));
  assert.deepEqual(names.toSorted(), ['/audio/battle_sfx/b001.flac', '/audio/music/01.webm', '/audio/sfx/a001.flac', '/audio/voice/a.opus']);
});

test('the scripts have the same names if the site is made on Windows', (t) => {
  const here = Object.keys(JSON.parse(readData()['/scripts.json']));
  assert.ok(here.includes('adv/00/01'));
  const { sep } = path;
  const { readdirSync } = fs;
  t.after(() => {
    Object.assign(path, { sep });
    Object.assign(fs, { readdirSync });
    syncBuiltinESMExports();
  });
  path.sep = '\\';
  fs.readdirSync = (...folder) => readdirSync(...folder).map((name) => name.replaceAll(sep, '\\'));
  syncBuiltinESMExports(); // for those who import them by name
  assert.deepEqual(listScripts('adv').filter((name) => name.includes('\\')), []);
  assert.deepEqual(Object.keys(JSON.parse(readData()['/scripts.json'])), here);
});

test('the game keeps the files that never change, and asks for the others each time', () => {
  const rules = textOf('/_headers').split('\n\n').slice(1).map((rule) => rule.trim().split('\n'));
  assert.ok(rules.length <= 100); // what Pages takes
  const kept = rules.filter(([, header]) => header.includes('Cache-Control')).map(([address]) => address);
  assert.deepEqual(kept, ['/audio/*', '/tex/*', '/win/*', '/3d/*', '/en/*', '/es/*']);
  for (const [address, header] of rules.filter(([one]) => one.endsWith('.json'))) assert.equal(header.trim(), `X-Size: ${copy.get(address).data.length}`);
});

// A Mac finds a file with capitals that are wrong. Cloudflare doesn't.

test('the scripts write the names of all files as they are on the disc', () => {
  const names = [...listFiles().keys()].filter((address) => /^\/(audio|tex)\//.test(address)).map((address) => address.replace(/^.*\//, '').replace(/\.\w+$/, ''));
  const exact = new Set(names);
  const loose = new Set(names.map((name) => name.toLowerCase()));
  const words = [...listScripts('adv'), ...listScripts('btl')].flatMap((path) => readScript(path).match(/[A-Za-z][\w#~-]*/g) ?? []);
  assert.deepEqual([...new Set(words)].filter((word) => loose.has(word.toLowerCase()) && !exact.has(word)), []);
});

test('so do the models with the pictures of their shading', () => {
  const files = listFiles();
  const assets = createAssets();
  const wrong = [];
  let found = 0;
  for (const address of files.keys()) {
    const [, n] = /^\/3d\/chr\/(\d+)\/mod\/\d+\.pnt$/.exec(address) ?? [];
    for (const { texture } of (n && assets.paints(Number(n)).data) || []) {
      if (!texture) continue;
      found += 1;
      const picture = `/3d/chr/${threeDigits(n)}/mod/${threeDigits(n)}/${texture}.png`;
      if (!files.has(picture)) wrong.push(picture);
    }
  }
  assert.ok(found > 50, `${found} pictures`);
  assert.deepEqual(wrong, []);
});

// The music. The players here only keep what they are told.

class Player extends EventTarget {
  src = '';

  calls = [];

  currentTime = 0;

  async play() { this.calls.push(this.src ? 'play' : 'play without a tune'); }

  pause() { this.calls.push('pause'); }

  load() { this.calls.push('load'); }

  removeAttribute(name) { this[name] = ''; }
}

let turn = 0;
/** The module anew, with a server that gives parts of files or doesn't. It returns what the page asked for, too. */
async function musicFrom(t, answer) {
  const asked = [];
  const forgotten = [];
  t.mock.method(globalThis, 'fetch', async (url, { headers = {}, signal } = {}) => {
    asked.push(headers.range ?? 'all');
    await null;
    signal?.throwIfAborted();
    return answer(headers.range);
  });
  t.mock.method(URL, 'createObjectURL', () => 'blob:tune');
  t.mock.method(URL, 'revokeObjectURL', (address) => forgotten.push(address));
  globalThis.Audio = Player;
  t.after(() => { delete globalThis.Audio; });
  turn += 1;
  return { ...await import(`../web/tune-player.mjs?${turn}`), asked, forgotten };
}
const settle = () => new Promise((done) => { setTimeout(done, 5); });

test('a tune streams from a server that gives parts of files, which is asked only once', async (t) => {
  const { playerFor, asked } = await musicFrom(t, () => new Response('ab', { status: 206 }));
  const players = [playerFor('/1.webm'), playerFor('/2.webm')];
  await settle();
  assert.deepEqual(players.map(({ src }) => src), ['/1.webm', '/2.webm']);
  assert.equal(playerFor('/3.webm').src, '/3.webm'); // at once, now that it is known
  assert.deepEqual(asked, ['bytes=0-1']);
});

test('from any other the page takes the whole tune, and gives it back at the end', async (t) => {
  const { playerFor, dropPlayer, asked, forgotten } = await musicFrom(t, () => new Response('all of it'));
  const player = playerFor('/1.webm');
  await settle();
  assert.equal(player.src, 'blob:tune');
  assert.deepEqual(asked, ['bytes=0-1', 'all']);
  dropPlayer(player);
  assert.deepEqual([player.src, player.calls, forgotten], ['', ['pause', 'load'], ['blob:tune']]);
});

test('a tune that nobody wants any more isn\'t loaded', async (t) => {
  const { playerFor, dropPlayer } = await musicFrom(t, () => new Response('all of it'));
  const player = playerFor('/1.webm');
  dropPlayer(player);
  await settle();
  assert.equal(player.src, '');
});

test('without an answer the player gets the address itself, and the next tune asks again', async (t) => {
  let isThere = false;
  const { playerFor, asked } = await musicFrom(t, () => {
    if (!isThere) throw new TypeError('no connection');
    return new Response('ab', { status: 206 });
  });
  const first = playerFor('/1.webm');
  await settle();
  assert.equal(first.src, '/1.webm');
  isThere = true;
  const second = playerFor('/2.webm');
  await settle();
  assert.equal(second.src, '/2.webm');
  assert.equal(asked.length, 2);
});

test('music that isn\'t loaded yet begins as soon as it is there, unless the player has paused meanwhile', async (t) => {
  await musicFrom(t, () => new Response('all of it'));
  class Node {
    gain = { value: 1, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} };

    connect(next) { return next; }

    disconnect() {}
  }
  Object.assign(globalThis, { GainNode: Node, MediaElementAudioSourceNode: Node, AudioContext: class { state = 'running'; currentTime = 0; } });
  t.after(() => { for (const name of ['GainNode', 'MediaElementAudioSourceNode', 'AudioContext']) delete globalThis[name]; });
  const { Sound } = await import('../web/sound.mjs');
  const sound = new Sound({ music: 1, voice: 1, effects: 1 });

  sound.music(5, 1, 0);
  const { player } = sound.tune;
  assert.deepEqual([player.src, player.calls], ['', []]);
  await settle();
  assert.deepEqual([player.src, player.calls], ['blob:tune', ['play']]);

  sound.music(6, 1, 0);
  const { player: next } = sound.tune;
  sound.pauseAll();
  await settle();
  assert.deepEqual([next.src, next.calls.filter((call) => call.startsWith('play'))], ['blob:tune', []]);
  sound.resumeAll();
  assert.equal(next.calls.at(-1), 'play');
});
