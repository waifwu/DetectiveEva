// Fight 12, from the story in chapter 4 and back into it: Eva 02 has to be caught whenever it staggers, and three
// blows at its sword set it free. The numbers of "as in the original" were measured by running the original's own
// code with the same places, dice and input.
// Run with: node --test rewrite/test/
import assert from 'node:assert/strict';
import test from 'node:test';

import { Assets } from '../engine/assets.mjs';
import { READY } from '../engine/battle/fight.mjs';
import { padAt, parseInput } from '../engine/battle/pad.mjs';
import { STATE } from '../engine/battle/states.mjs';
import { turnOfYaw } from '../engine/battle/turns.mjs';
import { Stage } from '../engine/stage.mjs';
import { Story } from '../engine/story.mjs';
import { readExtras } from '../extras.mjs';
import { createAssets, readData } from './assets.mjs';
import { Clock } from './clock.mjs';
import { picture, readScript } from './files.mjs';
import { SwordPlayer } from './sword-player.mjs';

const SECOND = 60;
const LONGEST = 200 * SECOND;
const ITS_LAST_WORDS = 'snj02001059';
const JINGLE_LOST = 26;

const near = (value, wanted, by, what) => assert.ok(Math.abs(value - wanted) <= by, `${what}: ${value} is not ${wanted}`);

/** Notes what the story asks of the sound, too. */
class Ear extends Clock {
  heard = [];
  voice(name) { this.heard.push(name); super.voice(name); }
  jingle(n) { this.heard.push(n); super.jingle(n); }
}

function tell({ seed = 1, scripts = {}, assets = createAssets() } = {}) {
  const audio = new Ear();
  const heard = [];
  const story = new Story({
    script: (path) => scripts[path] ?? readScript(path),
    stage: new Stage(picture),
    audio,
    assets,
    lines: readExtras().lines,
    random: () => 0.3,
    seed,
    listen: (event, detail) => heard.push([event, detail]),
  });
  const troubles = () => heard.filter(([event]) => ['dropped', 'unknown', 'missing'].includes(event)).map(([event, { name, at }]) => `${event} ${name} ${at}`);
  return { story, audio, troubles };
}

function step({ story, audio }) {
  story.update();
  audio.now += 1;
}

function until(game, happens, most = LONGEST) {
  let steps = 0;
  while (!happens()) {
    assert.ok(steps < most, `waits in vain at ${game.story.location}`);
    step(game);
    steps += 1;
  }
  return steps;
}

/** What the tests want to know of a fight that runs. */
function look(game) {
  const { battle } = game.story;
  const { arena } = battle;
  return { ...game, battle, arena, own: arena.find(101, -1), eva: arena.find(105, -1) };
}

/** The fight alone, at the first step in which the player can do something. */
function begin(options = {}) {
  const game = tell({ ...options, scripts: { 'adv/t': '<battle 12>' } });
  game.story.start({ name: 't' });
  until(game, () => game.story.battle?.phase === 'fight');
  return look(game);
}

/** Lets a player who knows how it is done have the controller, until the fight is decided. */
function play(game, options) {
  const { story } = game;
  const { battle } = story;
  const player = new SwordPlayer(battle.arena, options);
  return until(game, () => {
    if (battle.phase === 'fight') battle.arena.pad.set(player.next());
    return battle.phase === 'end';
  });
}

// The story

test('chapter 4 leads into the fight, and a won one leads on', () => {
  const game = tell({ scripts: { 'adv/t': '<battle 408>' } });
  const { story, troubles } = game;
  assert.ok(READY.has(12));
  story.start({ name: 't' });
  until(game, () => {
    if (story.canSkipCutscene && !story.request) {
      story.askToSkip();
      story.update();
      story.answer(true);
    }
    return story.battle;
  });
  assert.deepEqual([story.battle.id, story.variables.number(11), story.variables.number(10)], [12, 12, 0]);
  until(game, () => story.battle.phase === 'fight');
  const { battle, eva, own } = look(game);
  play(game);
  assert.deepEqual([battle.result, battle.givenUp, story.variables.number(10), eva.openHits], [1, false, 1, 0]);
  assert.ok(eva.hp > 0 && own.hp > 0);
  until(game, () => !story.battle, 2 * SECOND);
  until(game, () => story.inCutscene, SECOND);
  assert.match(story.location, /btl\/409/);
  assert.deepEqual([story.over, troubles()], [null, []]);
});

test('who does nothing is beaten after two minutes, and asked whether to try again', () => {
  const game = begin();
  const { story, audio, battle, own, eva, troubles } = game;
  let beat = 0;
  const steps = until(game, () => {
    beat = 1 - beat;
    game.arena.pad.set(own.state === STATE.down ? { square: beat } : {});
    return own.death;
  });
  assert.ok(steps > 90 * SECOND, `${steps} steps`);
  assert.equal(eva.hp, eva.hpMax);
  until(game, () => battle.phase === 'end', 11 * SECOND);
  assert.deepEqual([battle.result, story.variables.number(10)], [2, 2]);
  audio.heard = [];
  const wait = until(game, () => story.request, 10 * SECOND);
  near(wait, 330, 5, 'steps of the end');
  assert.deepEqual(audio.heard, [ITS_LAST_WORDS, JINGLE_LOST]);
  assert.deepEqual([story.request.type, story.request.id], ['continue', 12]);

  story.answer(true);
  assert.notEqual(story.battle, battle);
  until(game, () => story.battle.phase === 'fight');
  const again = look(game);
  assert.deepEqual([again.own.hp, again.eva.hp, again.eva.openHits, story.variables.number(10)], [100, 350, 3, 0]);
  assert.deepEqual(troubles(), []);
});

test('Eva 02 must not be broken: without points left, by blows or by throwing it down, the fight is lost', () => {
  for (const [hp, options] of [[9, { catches: false }], [24, { button: 'triangle' }]]) {
    const game = begin();
    const { story, battle, eva } = game;
    eva.hp = hp; // 350 points take a while
    play(game, options);
    assert.deepEqual([battle.result, eva.hp, eva.openHits, story.variables.number(10)], [2, 0, 3, 2], options);
    until(game, () => story.request, 10 * SECOND);
    assert.deepEqual([story.request.type, story.request.id], ['continue', 12]);
  }
});

test('a player who has had enough gives up, and the story goes on as if it was won', () => {
  const game = begin();
  const { story, battle } = game;
  story.skipFight();
  assert.deepEqual([battle.givenUp, battle.result], [true, 1]);
  until(game, () => !story.battle, 2 * SECOND);
  until(game, () => story.inCutscene, SECOND);
  assert.match(story.location, /btl\/409/);
});

test('files that come late, as in the page, hold up the start and nothing else', async () => {
  const game = tell({
    scripts: { 'adv/t': '<battle 12>' },
    assets: new Assets((path) => new Promise((resolve) => { setImmediate(() => resolve(readData(path))); })),
  });
  const { story } = game;
  story.start({ name: 't' });
  let steps = 0;
  for (; story.battle?.phase !== 'fight'; steps += 1) {
    assert.ok(steps < 20 * SECOND, `waits in vain at ${story.location}`);
    step(game);
    await new Promise(setImmediate);
  }
  assert.ok(steps < 3 * SECOND, `all files of somebody are asked for at once: ${steps} steps`);
  const { battle, arena, own, eva } = look(game);
  assert.deepEqual([own.hp, eva.hp, eva.openHits, arena.fighters.length], [100, 350, 3, 4]);
  play(game);
  assert.equal(battle.result, 1);
});

// Eva 02

test('fifteen points make it stagger, and only then can it be caught, once', () => {
  const game = begin();
  const { battle, own, eva } = game;
  const said = [];
  battle.say = ({ voice = 0, line = 0 }) => { said.push(voice || line); return true; };
  const strike = (times) => {
    for (let i = 0; i < times; i += 1) {
      eva.takeHit(own, 1);
      eva.hitMemory = [];
    }
  };
  own.attack(0);
  own.commit();
  const points = own.attackRecord().power;
  assert.equal(points, 1);
  assert.equal(eva.getGrabbed(own), false);
  own.setSync(0, true); // no extra points
  strike(14);
  assert.equal(eva.isOpen, false);
  strike(1);
  assert.deepEqual([eva.isOpen, eva.hp, eva.nextSlot, said], [true, 335, 47, [57, 55]]);
  eva.commit();
  assert.equal(eva.getGrabbed(own), false, 'not while it staggers');
  until(game, () => eva.state === STATE.idle, 3 * SECOND);
  assert.equal(eva.slot, 4);
  strike(1);
  assert.equal(eva.isOpen, false, 'one blow too many');
  strike(14);
  assert.equal(eva.isOpen, false, 'it counts anew');
  strike(1);
  assert.equal(eva.isOpen, true);
  eva.commit();
  own.mindOff = true;
  until(game, () => eva.state === STATE.idle, 3 * SECOND);
  eva.mind.stand(); // it would first go where it wanted to
  near(until(game, () => !eva.isOpen, 9 * SECOND), 300, 1, 'steps until it recovers');
});

test('a blow that lands leaves it eight steps for the next one of its combination', () => {
  const { own, eva } = begin();
  eva.onHitGiven({ attacker: eva, victim: own, result: 0, blow: 0, real: 0, raw: 0 });
  eva.askForChain({ need: 0.3, idleFrame: -1 });
  assert.deepEqual([eva.chainWindow, eva.chainWait], [8, 8]); // 0.4 of 20, as single numbers (0x3117a8)
  eva.askForChain({ need: 0.3, idleFrame: -1 });
  assert.equal(eva.chainWindow, 0, 'once for each blow');
});

test('nobody pushes the one that hangs in the hall', () => {
  const { arena } = begin();
  const eva = arena.find(103, -1);
  const before = [...eva.position];
  eva.shove([900, 900, 900]);
  for (let i = 0; i < SECOND; i += 1) arena.update(1);
  assert.deepEqual(eva.position, before);
  assert.ok(eva.fixed && !eva.solids);
});

// As in the original

/**
 * Puts both at a place, with nothing left of what they did, the dice at their beginning and the same rows of chance
 * as there. `run(input, steps, see)` plays it.
 */
function arrange({ own: ownPlace, eva: evaPlace, sync }) {
  const game = begin();
  const { arena, own, eva } = game;
  for (const one of arena.fighters) one.mindOff = true;
  let isWavering = false; // the sync rate: once a second from now on
  arena.dice.below = () => { isWavering = true; return 1; };
  for (let i = 0; i < 100 || !isWavering; i += 1) {
    isWavering = false;
    step(game);
  }
  delete arena.dice.below;
  arena.dice.seed(5);
  let row = 12345;
  const next = (n) => (Math.imul(n, 0x19660d) + 0x3c6ef35f) >>> 0;
  // The tool that runs the original draws no picture, and so none of the numbers of particles that fly already.
  let isFinishing = false;
  arena.draw = () => {
    if (isFinishing && !new Error().stack.includes('startParticles')) return 1;
    row = next(row);
    return row;
  };
  const { look: aim, keepTime } = arena;
  arena.look = () => { aim.call(arena); isFinishing = true; };
  arena.keepTime = () => { isFinishing = false; keepTime.call(arena); };
  for (const [one, [x, z, yaw]] of [[own, ownPlace], [eva, evaPlace]]) {
    one.setPosition([x, 2, z]);
    one.setTurn(turnOfYaw(yaw));
  }
  for (const one of arena.fighters) {
    one.forceIdle();
    one.slot = 99; // so that idle begins anew
  }
  eva.mind.stand();
  own.setSync(sync, true);
  for (const one of arena.fighters) one.mindOff = false;
  return { ...game, run(input, steps, see) {
    const rules = parseInput(input);
    for (let t = 1; t <= steps; t += 1) {
      see.before?.(t);
      arena.pad.set(padAt(rules, t));
      step(game);
      see.after(t);
    }
  } };
}

/** The steps in which something changes, as `[step, ...values]`. */
function changesOf(values) {
  const found = [];
  let last = '';
  return { found, note(t) {
    const now = values();
    if (now.join() !== last) found.push([t, ...now]);
    last = now.join();
  } };
}

const flat = ({ position: [x, , z] }) => [x, z];

const ALONE = {
  own: [[1, 1, 1], [271, 16, 41], [348, 1, 1], [456, 16, 42], [520, 14, 43], [791, 16, 41], [868, 1, 1]],
  eva: [[1, 1, 1], [2, 3, 15], [33, 3, 10], [101, 1, 1], [106, 3, 10], [181, 1, 1], [182, 13, 61], [561, 1, 1], [700, 13, 61]],
  hp: [[1, 100], [270, 98], [317, 96], [347, 94], [455, 91], [790, 89], [835, 87], [865, 85]],
  places: { 100: [[350, 0], [196.8, -254.8]], 260: [[350, 0], [266, -139.8]], 500: [[423.8, 122.8], [301.1, -86.1]], 900: [[430, 133.2], [370.5, 29]] },
};

function comparePlaces({ own, eva }, places, t) {
  places[t]?.forEach((wanted, i) => flat([own, eva][i]).forEach((part, k) => near(part, wanted[k], 1, `step ${t}, ${i ? 'Eva 02' : 'Eva 01'}`)));
}

test('it walks up to her and strikes, step for step as in the original', () => {
  const game = arrange({ own: [350, 0, 0], eva: [14, -519, 0], sync: 0.55 });
  const { own, eva } = game;
  const [hers, its, points] = [() => [own.state, own.slot], () => [eva.state, eva.slot], () => [own.hp]].map(changesOf);
  game.run('', 900, { after(t) {
    for (const row of [hers, its, points]) row.note(t);
    comparePlaces(game, ALONE.places, t);
  } });
  assert.deepEqual({ own: hers.found, eva: its.found, hp: points.found }, { own: ALONE.own, eva: ALONE.eva, hp: ALONE.hp });
});

/** She kicks until it staggers, takes hold of it, and strikes the sword or throws it down. */
const KICKS = Array.from({ length: 18 }, (_, i) => `${5 + i * 14} cross`).join('\n');
const UNTIL_HELD = {
  own: [[1, 1, 1], [5, 13, 61], [226, 1, 1], [229, 13, 61], [278, 1, 1], [375, 12, 100], [425, 2, 102]],
  eva: [
    [1, 13, 61], [81, 16, 40], [154, 1, 1], [155, 13, 61], [171, 16, 40], [244, 1, 1], [245, 13, 60], [263, 16, 47], [371, 1, 4],
    [425, 2, 102],
  ],
  hp: [[1, 350, 3], [80, 347, 3], [111, 344, 3], [170, 341, 3], [219, 338, 3], [262, 335, 3]],
};
const CATCHES = [
  {
    button: 'square',
    own: [[440, 11, 116], [547, 1, 1], [649, 16, 41], [719, 1, 1], [726, 16, 41], [796, 1, 1]],
    eva: [[494, 16, 48], [559, 1, 1], [560, 13, 61]],
    hp: [[493, 335, 2]],
    places: { 260: [[-2.5, -229.8], [-0.1, -349.8]], 424: [[1.4, -277.7], [1.2, -398.4]], 560: [[1.4, -274.7], [1.2, -455.1]] },
  },
  {
    button: 'triangle',
    own: [[440, 11, 115], [551, 1, 1], [715, 16, 40], [782, 1, 1]],
    eva: [[441, 16, 108], [555, 14, 109], [556, 15, 110], [651, 1, 1], [652, 13, 60]],
    hp: [[489, 323, 3]],
    places: { 489: [[1.4, -297.2], [26.5, -424.7]], 600: [[1.4, -292.2], [101.2, -424.8]] },
  },
];

test('caught and struck, it does what it does in the original', () => {
  for (const { button, places, ...rest } of CATCHES) {
    const game = arrange({ own: [0, -200, 0], eva: [0, -330, 3.1], sync: 0.95 });
    const { own, eva } = game;
    const [hers, its, points] = [() => [own.state, own.slot], () => [eva.state, eva.slot], () => [eva.hp, eva.openHits]].map(changesOf);
    game.run(`${KICKS}\n375-700 L2\n440 ${button}`, 800, {
      before(t) {
        if (t !== 371) return;
        own.setPosition([1, 2, -290]);
        own.setTurn(turnOfYaw(0));
      },
      after(t) {
        for (const row of [hers, its, points]) row.note(t);
        comparePlaces(game, places, t);
      },
    });
    for (const [key, { found }] of [['own', hers], ['eva', its], ['hp', points]]) {
      assert.deepEqual(found, [...UNTIL_HELD[key], ...rest[key]], `${button}, ${key}`);
    }
  }
});

test('a hold of three seconds ends with a blow of its own', () => {
  const game = begin();
  const { own, eva } = game;
  eva.setPosition([0, 2, -400]);
  own.setPosition([0, 2, -280]);
  own.setTurn(turnOfYaw(0));
  eva.isOpen = true;
  own.mindOff = true;
  step(game);
  own.grab(2);
  own.commit();
  assert.ok(own.seize(eva));
  until(game, () => {
    own.hold();
    return !own.held;
  }, 5 * SECOND);
  assert.deepEqual([own.hp, own.nextSlot || own.slot, eva.technique, eva.isOpen], [95, 107, 200, false]);
});
