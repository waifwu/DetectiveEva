// What is left of a sound or a tune that has ended, and how sound comes back after a pause of the browser. There is no Web
// Audio here: the nodes only know what they lead to.
// Run with: node --test test/
import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';

const nodes = new Set();

class Param {
  constructor(value = 1) { this.value = value; }

  cancelScheduledValues() {}

  setValueAtTime(value) { this.value = value; }

  linearRampToValueAtTime(value) { this.value = value; }
}

class Node {
  constructor(context, { gain, pan, buffer, mediaElement } = {}) {
    Object.assign(this, { gain: new Param(gain), pan: new Param(pan), buffer, mediaElement, next: null });
    nodes.add(this);
  }

  connect(next) {
    this.next = next;
    return next;
  }

  disconnect() { this.next = null; }
}

/** How many nodes lead to what the player hears. */
const countLive = () => [...nodes].filter((node) => {
  let last = node;
  while (last.next) last = last.next;
  return last !== node && last.isOut;
}).length;

class Source extends Node {
  start() {}

  stop() { this.onended(); }
}

/** `awake()` lets the browser start the sound that was asked for. */
class Context {
  currentTime = 0;
  state = 'running';
  resumed = 0;
  destination = Object.assign(new Node(), { isOut: true });
  awake = () => {};

  suspend() { this.state = 'suspended'; }

  resume() {
    this.resumed += 1;
    return new Promise((resolve) => { this.awake = resolve; }).then(() => { this.state = 'running'; });
  }

  async decodeAudioData() { return { duration: 1 }; }
}

const players = [];
class Player extends EventTarget {
  src = '';
  error = null;

  constructor() {
    super();
    players.push(this);
  }

  async play() {}

  pause() {}

  load() {}

  removeAttribute(name) { this[name] = ''; }
}

const STUBS = {
  AudioContext: Context, GainNode: Node, StereoPannerNode: Node, AudioBufferSourceNode: Source, MediaElementAudioSourceNode: Node, Audio: Player,
};
Object.assign(globalThis, STUBS);
const { Sound, loadTune } = await import('../web/sound.mjs');

const kept = new Set(); // the addresses of whole tunes, which take up memory
let isThere;
beforeEach((t) => {
  isThere = true;
  players.length = 0;
  nodes.clear();
  kept.clear();
  t.mock.method(globalThis, 'fetch', async () => ({ ok: isThere, status: 200, arrayBuffer: async () => new ArrayBuffer(1), blob: async () => ({}) }));
  let number = 0;
  t.mock.method(URL, 'createObjectURL', () => {
    number += 1;
    kept.add(`blob:${number}`);
    return `blob:${number}`;
  });
  t.mock.method(URL, 'revokeObjectURL', (address) => { kept.delete(address); });
});

const settle = () => new Promise((done) => { setTimeout(done, 5); });

/** The sound of the page. The nodes of its groups don't count. */
function makeSound() {
  const sound = new Sound({ music: 1, voice: 1, effects: 1 });
  for (const group of Object.values(sound.groups)) nodes.delete(group);
  return sound;
}

const PLACE = { n: 77, volume: 1, at: [0, 0, 0] };

test('a sound that ends before it plays leaves nothing behind', async () => {
  const sound = makeSound();
  const hasty = sound.effect(PLACE);
  assert.equal(countLive(), 3);
  hasty.stop();
  assert.equal(countLive(), 0, 'stopped while it loads');
  await settle();
  assert.equal(countLive(), 0);

  isThere = false;
  const missing = sound.effect({ ...PLACE, n: 78 });
  await settle();
  assert.deepEqual([missing.ended, countLive()], [true, 0], 'not there');
});

test('a sound that is stopped while it is held leaves nothing behind, and one that goes on does at its end', async () => {
  const sound = makeSound();
  const [stopped, other] = [sound.effect(PLACE), sound.effect(PLACE)];
  await settle();
  sound.hold(true);
  assert.equal(countLive(), 8);
  stopped.stop();
  assert.equal(countLive(), 4);
  sound.hold(false);
  assert.equal(other.ended, false);
  other.source.onended();
  assert.deepEqual([other.ended, countLive()], [true, 0]);
});

test('a tune that has made way is let go, also one that was still waiting for its turn', async (t) => {
  const sound = makeSound();
  sound.music(1, 1, 0);
  await settle();
  assert.deepEqual([kept.size, countLive()], [1, 2]);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  sound.music(2, 1, 30); // waits until the first has faded out
  t.mock.timers.reset();
  await settle();
  assert.equal(kept.size, 2);
  sound.music(3, 1, 0);
  await settle();
  assert.deepEqual([sound.tune.n, kept.size, countLive(), players.filter(({ src }) => src).length], [3, 1, 2, 1]);
  sound.stopAll();
  sound.leavingTune.end();
  assert.deepEqual([kept.size, countLive()], [0, 0]);
});

test('a tune that could not be played when it was loaded ahead is asked for again, and the first try is let go', async () => {
  const sound = makeSound();
  loadTune(4);
  await settle();
  players[0].error = { code: 4 };
  sound.music(4, 1, 0);
  await settle();
  assert.deepEqual([sound.tune.player === players[1], players[0].src, kept.size], [true, '', 1]);
});

test('a sample that was still waiting when the options close is let go, and the tune of the fight goes on', async (t) => {
  const sound = makeSound();
  sound.music(1, 1, 0);
  const { tune } = sound;
  await settle();
  sound.pauseAll();
  sound.sample('music', 2);
  await settle();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  sound.sample('music', 3);
  const waiting = sound.tune;
  assert.notEqual(waiting.next, null);
  let plays = 0;
  tune.player.play = async () => { plays += 1; };
  sound.endSamples();
  assert.equal(sound.tune, tune);
  sound.resumeAll();
  assert.equal(plays, 1);
  t.mock.timers.tick(5000);
  assert.deepEqual([plays, waiting.gain.next, waiting.player.src], [1, null, '']);
  assert.equal(countLive(), 2);
});

test('a key press brings the sound back, however the browser calls its pause', () => {
  for (const state of ['suspended', 'interrupted']) {
    const sound = makeSound();
    sound.context.state = state;
    sound.wake();
    assert.equal(sound.context.resumed, 1, state);
    sound.setAsleep(true); // ends the timer
  }
  const sound = makeSound();
  sound.wake();
  assert.equal(sound.context.resumed, 0);
});

test('a page that goes out of sight again while the sound comes back is still asleep', async () => {
  const sound = makeSound();
  const shot = sound.effect(PLACE);
  sound.battleSpeech = shot;
  await settle();
  sound.setAsleep(true);
  sound.setAsleep(false);
  const { awake } = sound.context;
  sound.setAsleep(true);
  awake();
  await settle();
  sound.context.suspend();
  assert.deepEqual([sound.asleep, sound.speaking()], [true, true], 'nothing has ended');
  sound.setAsleep(false);
  sound.context.awake();
  await settle();
  assert.deepEqual([sound.asleep, sound.speaking()], [false, true]);
  sound.setAsleep(true); // ends the timer
});

test('a tune that plays once and is over does not begin again when the player comes back', async () => {
  const sound = makeSound();
  sound.music(27, 1, 0, false); // of the staff roll
  await settle();
  const { player } = sound.tune;
  let plays = 0;
  player.play = async () => { plays += 1; };
  const comeBack = () => {
    sound.setAsleep(true);
    sound.setAsleep(false);
    sound.hold(true);
    sound.hold(false);
  };
  comeBack();
  assert.equal(plays, 2, 'it goes on in the middle');
  player.ended = true;
  comeBack();
  assert.equal(plays, 2);
  sound.setAsleep(true); // ends the timer
});
