// The rules of the fights without the fights: a simple arena in which the test itself says who dies.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { Carry } from '../engine/battle/carry.mjs';
import { READY } from '../engine/battle/fight.mjs';
import { readLines } from '../engine/battle/lines.mjs';
import { Speech } from '../engine/battle/speech.mjs';
import { FightTalk } from '../engine/battle/talk.mjs';
import { typeOf } from '../engine/figure.mjs';
import { Stage } from '../engine/stage.mjs';
import { Silence, Story } from '../engine/story.mjs';
import { GAME, blankPicture, readScript } from './files.mjs';

const FIGHTS = [1, 2, 3, 4, 5, 6, 8, 10, 11, 12, 13, 14, 15, 16, 19, 20, 21];
for (const id of FIGHTS) READY.add(id);

const COMMON = {
  0xf0: 5, 0xf4: 0.1, 0xf8: 0.5, 0xfc: 0.05, 0x100: 90, 0x104: 5.5, 0x108: 220, 0x10c: 20, 0x1d8: 11000, 0x1dc: 0.5, 0x230: 60,
};

class FakeFighter {
  gone = false;
  loading = false;
  busy = false;
  state = 1;
  death = null;
  holder = null;
  mind = null;
  mindOff = false;
  noDamageFlag = false;
  syncRuns = true;
  sync = 1;
  syncTarget = 1;
  hp = 100;
  hpMax = 100;
  position = [0, 0, 0];
  heard = [];

  constructor(arena, options) {
    this.arena = arena;
    this.id = -1;
    Object.assign(this, options, { type: typeOf(options.n, options.simple) });
  }

  catchUp() {}

  move({ x, y, z }) {
    this.position = [x, y, z].map((part, i) => part ?? this.position[i]);
    return true;
  }

  setMind(mind) {
    this.mind = mind;
    mind.start?.();
  }

  setSync(value) { this.sync = value; }

  hold(force) { this.heard.push(['hold', force]); }

  letGoOfScript() { this.scriptHold = false; }

  get thinks() { return Boolean(this.mind) && !this.mindOff && !this.scriptHold && !this.death; }

  walkTo(place, options) {
    this.heard.push(['walkTo', place, options]);
    this.walks = true;
    return Boolean(this.mind);
  }

  die() {
    this.hp = 0;
    this.death = { over: true };
  }
}
for (const name of ['rotate', 'resize', 'turnTo', 'play', 'collide', 'show', 'shadow', 'thicken', 'setFace', 'ghost', 'trail', 'linkTo']) {
  FakeFighter.prototype[name] = function hear(...args) {
    this.heard.push([name, ...args]);
    return true;
  };
}

const camera = () => {
  const heard = [];
  const all = Object.fromEntries(['rail', 'setRail', 'lcl', 'follow'].map((name) => [name, (...args) => heard.push([name, ...args]) > 0]));
  return { ...all, heard, fov: 45 };
};

class FakeArena {
  speed = 1;
  audio = new Silence();
  characters = [];
  current = null;
  player = null;
  place = null;
  camera = null;
  loading = false;
  cameraBusy = false;
  steps = 0;
  circle = false;
  padSteps = 0;
  pad = { step: () => { this.padSteps += 1; }, held: (name) => name === 'circle' && this.circle };

  get fighters() { return this.characters.filter(({ type }) => type >= 4); }

  get present() { return this.fighters.filter(({ away }) => !away); }

  get objects() { return this.characters.filter(({ type }) => type === 3); }

  cmn(offset) {
    assert.ok(offset in COMMON, `no value at ${offset}`);
    return COMMON[offset];
  }

  find(n, id = -1) {
    return this.characters.find((one) => (n === -1 || one.n === n) && (id === -1 || one.id === id)) ?? null;
  }

  make(options) {
    this.current = this.find(options.n, options.id ?? -1);
    if (!this.current) {
      this.current = new FakeFighter(this, options);
      this.characters.push(this.current);
    }
    return true;
  }

  ready() { return true; }

  select({ n = -1, id = -1 }) {
    this.current = this.find(n, id);
    return true;
  }

  remove() {
    this.current.gone = true;
    this.characters = this.characters.filter(({ gone }) => !gone);
    this.current = null;
    return true;
  }

  makePlace(n) {
    const parts = new Map();
    this.place = {
      n, parts,
      playPart: (name, how) => { parts.set(name, how); return true; },
      haltPart: () => true,
      partTime: () => 0,
      partStands: () => true,
      nodePosition: () => null,
    };
    this.camera = camera();
    return true;
  }

  update() { this.steps += 1; }
}
for (const name of ['setFog', 'setFocus', 'setBlur', 'setLens', 'cameraTo', 'cameraAlong', 'animateFilter', 'shake', 'setSpeed']) {
  FakeArena.prototype[name] = () => true;
}

/** The part of the player's mind in fight 2 that the rules know: `<chrmani id=7>`. */
class FakeTutorial {
  bits = new Set();
  step = -1;
  lastAttack = -1;

  constructor(arena) { this.arena = arena; }

  start() { this.arena.fight.tutorial = this; }

  allows(bit) { return this.bits.has(bit); }

  nextStep() {
    this.step += 1;
    this.bits.add(this.step);
  }
}

class Player {
  constructor(id, owner) { Object.assign(this, { id, owner }); }

  start() { this.owner.arena.player = this.owner; }
}

/** Voices last as long as the test says, and it hears all names. */
class Ears extends Silence {
  said = [];
  sounding = false;
  held = false;
  speak(name) { this.said.push(name); this.sounding = true; }
  speaking() { return this.sounding; }
  pauseAll() { this.held = true; }
  resumeAll() { this.held = false; }
}

/** `scripts` go before those of the disc. */
function begin(scripts, { lines = [], ...options } = {}) {
  const heard = [];
  const story = new Story({
    script: (path) => scripts[path] ?? readScript(path),
    stage: new Stage(blankPicture),
    audio: new Ears(),
    lines,
    random: () => 0.3,
    makeArena: () => new FakeArena(),
    makeMind: (id, owner) => {
      if (id > 200) return null;
      if (id >= 100) return { id };
      const mind = id === 7 ? Object.assign(new FakeTutorial(owner.arena), { owner }) : new Player(id, owner);
      if (id === 7) mind.start = () => { owner.arena.player = owner; owner.arena.fight.tutorial = mind; };
      return mind;
    },
    listen: (event, detail) => heard.push([event, detail]),
    ...options,
  });
  story.start({ name: 't' });
  return { story, heard };
}

const until = (story, done, most = 5000) => {
  for (let i = 0; !done(); i += 1) {
    if (i > most) assert.fail(`waited too long at ${story.location}, ${story.battle?.phase}`);
    story.update();
  }
};
const run = (story, steps) => { for (let i = 0; i < steps; i += 1) story.update(); };
const troubles = (heard) => heard.filter(([event]) => ['dropped', 'unknown', 'missing'].includes(event));

/** A fight of the test's own: `start` and `end` are its scripts. */
function fightOf(start, { end = '<adv after>', ...scripts } = {}, options) {
  const { story, heard } = begin({
    'adv/t': '<battle 1> n[90]=1;', 'adv/after': '<wait 1000>', 'btl/001/start': start, 'btl/001/end': end,
    ...Object.fromEntries(Object.entries(scripts).map(([name, text]) => [`btl/${name}`, text])),
  }, options);
  story.update();
  return { story, heard, fight: story.battle, arena: story.battle.arena };
}

// The scene

test('a fight has its number, nothing decided, and no way back into the story', () => {
  const { story, fight, heard } = fightOf('n[90]=n[11]; n[91]=n[10]; <wait 1000>');
  assert.equal(story.battle, fight);
  assert.equal(story.world, fight.arena);
  assert.equal(story.inCutscene, 1);
  assert.equal(fight.arena.fight, fight);
  assert.deepEqual(heard.filter(([event]) => event === 'fight'), [['fight', { id: 1, played: true }]]);
  assert.equal(fight.arena.steps, 0, 'the arena starts with the next step');
  story.update();
  assert.deepEqual([story.variables.number(90), story.variables.number(91), fight.arena.steps], [1, 0, 1]);
  assert.equal(story.returnTo, null);
});

test('events are tested from the step after the one that finds the start script over', () => {
  const { story, fight } = fightOf('<event win><Always></event><wait 2>');
  const phases = [];
  while (story.battle) {
    phases.push(fight.phase);
    story.update();
  }
  // The script runs in steps 1 to 4, step 5 finds it over, step 6 tests, and the end script leads on in the same step.
  assert.deepEqual(phases, ['script', 'script', 'script', 'script', 'script', 'script']);
  assert.equal(story.script.name, 'adv/after');
  assert.equal(story.variables.number(10), 1);
});

test('won and lost in the same step: the later event counts, and the end script runs once', () => {
  const { story, heard } = fightOf('<event win><Always></event><event lose><Always></event>', { end: 'n[90]+=1; <wait 3> <adv after>' });
  until(story, () => !story.battle);
  assert.deepEqual([story.variables.number(10), story.variables.number(90)], [2, 1]);
  assert.equal(heard.filter(([event, { name }]) => event === 'file' && name === 'btl/001/end').length, 1);
});

test('at the end all windows close and nobody thinks any more', () => {
  const { story, fight, arena } = fightOf(
    '<chrmake n=101><make Gauge><make Talk><battlebegin><event lose><DieCharacter chr=101></event>', { end: '<wait 100><adv after>' },
  );
  until(story, () => fight.phase === 'fight');
  assert.deepEqual(fight.hud, [{ kind: 'Gauge', bacillus: false, closing: false }, { kind: 'Talk', bacillus: false, closing: false }]);
  arena.find(101).die();
  story.update();
  assert.deepEqual([fight.phase, fight.result, story.variables.number(10)], ['end', 2, 2]);
  assert.ok(fight.hud.every(({ closing }) => closing) && fight.talk.closing);
  assert.equal(arena.find(101).mindOff, true);
});

test('scripts of events run side by side, each with its own character and timer', () => {
  const { story, fight, arena, heard } = fightOf(`
    <chrmake n=101><chrmake n=102>
    <event s=one><Always></event><event s=two><Always></event>`, {
    one: '<chrsel n=101><timerreset><wait 5><chrpos x=1><timerwait 10> n[91]=1',
    two: '<chrpos x=9><chrsel n=102><wait 5><chrpos x=2><wait 30> n[92]=1',
  });
  until(story, () => fight.events.length === 2 && fight.events.every(({ runner }) => runner));
  const [one, two] = fight.events.map(({ runner }) => runner);
  run(story, 8);
  assert.deepEqual([arena.find(101).position[0], arena.find(102).position[0]], [1, 2]);
  assert.equal(troubles(heard).length, 1, 'a new script has no character yet');
  assert.equal(one.timer, two.timer - 1, '`<timerreset>` came after the step was counted');
  until(story, () => story.variables.number(91) === 1);
  assert.equal(story.variables.number(92), 0);
  until(story, () => story.variables.number(92) === 1);
  run(story, 2);
  assert.equal(fight.events.length, 0, 'an event goes with its script');
});

test('when any script is over, all fighters think again', () => {
  const { story, fight, arena } = fightOf('<chrmake n=101><chrmani id=1><event s=one><RestTime time=5></event>', { one: '<chrsel n=101><chrmani id=2>' });
  until(story, () => arena.find(101)?.mind);
  assert.equal(arena.find(101).mindOff, true, 'until the script is over');
  story.update();
  assert.equal(arena.find(101).mindOff, false);
  until(story, () => arena.find(101).mind.id === 2);
  assert.equal(arena.find(101).mindOff, true);
  run(story, 1);
  assert.equal(arena.find(101).mindOff, false);
  assert.equal(fight.phase, 'fight');
});

test('a script that is opened clears what belongs to one scene', () => {
  const { story } = fightOf('n[30]=5; n[3]=4; f[800]=1; n[12]=7; <event s=one><Always></event>', { one: '<wait 5>' });
  run(story, 5);
  assert.deepEqual([30, 3, 12].map((i) => story.variables.number(i)), [0, 0, 7]);
  assert.equal(story.variables.flag(800), 0);
});

test('an end that leads nowhere goes to the title', () => {
  const { story } = fightOf('<event win><Always></event>', { end: '' });
  until(story, () => story.over);
  assert.equal(story.over, 'title');
});

test('in a pause everything rests, all sound too', () => {
  const { story, fight, arena } = fightOf('<pausehelp first/second><chrmake n=101><chrmani id=1><battlebegin><wait 1000>');
  run(story, 3);
  assert.deepEqual(fight.help, ['first', 'second']);
  fight.pause();
  const { steps } = arena;
  run(story, 10);
  assert.deepEqual([arena.steps, story.audio.held, fight.canPause], [steps, true, false]);
  fight.resume();
  assert.equal(fight.canPause, true);
  run(story, 1);
  assert.deepEqual([arena.steps, story.audio.held], [steps + 1, false]);
});

test('there is a pause only while the player has the controls', () => {
  const { story, fight, arena } = fightOf(
    '<chrmake n=101><make Talk><wait 20><chrmani id=1><wait 20> n[90]=1; <battlebegin><wait 20><event lose><DieCharacter chr=101></event>',
    { end: '<wait 100><adv after>' },
  );
  while (!story.variables.number(90)) {
    assert.equal(fight.canPause, false, 'before `<battlebegin>`');
    fight.pause();
    assert.equal(fight.paused, false);
    story.update();
  }
  run(story, 2);
  assert.deepEqual([fight.phase, fight.canPause], ['script', true], 'the start script may still talk');
  until(story, () => fight.phase === 'fight');
  const player = arena.find(101);
  for (const [name, holds, free] of [['mindOff', true, false], ['scriptHold', true, false], ['death', { over: false }, null]]) {
    player[name] = holds;
    assert.equal(fight.canPause, false, name);
    player[name] = free;
    assert.equal(fight.canPause, true, name);
  }
  fight.frozen = true;
  assert.equal(fight.canPause, false, 'a big text');
  fight.frozen = false;
  player.die();
  story.update();
  assert.deepEqual([fight.phase, fight.canPause], ['end', false]);
});

test('no fight can be saved, and the save before it stays good', () => {
  const { story } = begin({ 'adv/t': '<m 5>あ：「い」<battle 1>', 'btl/001/start': '<wait 1000>' });
  until(story, () => story.window.waiting);
  const save = JSON.parse(JSON.stringify(story.save()));
  const { savePoint } = story;
  story.press();
  until(story, () => story.battle);
  for (let i = 0; i < 20; i += 1) {
    story.update();
    assert.equal(story.canSave, false);
  }
  assert.equal(story.savePoint, savePoint);
  story.load(save);
  assert.deepEqual([story.battle, story.inCutscene, story.script.name], [null, null, 'adv/t']);
  until(story, () => story.window.waiting);
  assert.equal(story.window.lines[0], 'い');
});

test('a fight that is not played counts as won at once', () => {
  for (const prepare of [(story) => { story.playsFights = false; }, () => READY.delete(1)]) {
    const { story, heard } = begin({ 'adv/t': '<wait 1><battle 1>', 'btl/001/end': '<btlstate capture> n[90]=n[10]; <wait 100>' });
    prepare(story);
    until(story, () => story.request);
    assert.deepEqual([story.request.type, story.request.id, story.battle], ['fight', 1, null]);
    story.answer();
    story.update();
    assert.deepEqual([story.script.name, story.variables.number(90)], ['btl/001/end', 1]);
    assert.deepEqual(troubles(heard), []);
  }
  READY.add(1);
});

// Giving up and trying again

test('a fight can be given up at any time, and counts as won', () => {
  const start = '<chrmake n=101><btlstate restore><wait 20><event lose><DieCharacter chr=101></event>';
  for (const steps of [1, 10, 40, 60]) {
    const { story, fight, arena } = fightOf(start, { end: 'n[90]=n[10]; if (n[10]==2) { <wait 5> <gameover continue=1> } <wait 5><adv after>' });
    if (steps > 40) arena.find(101)?.die();
    run(story, steps);
    if (steps > 40) {
      arena.find(101).die();
      until(story, () => story.request);
    }
    story.skipFight();
    assert.deepEqual([story.request, fight.result, story.variables.number(10)], [null, 1, 1]);
    assert.equal(fight.canPause, false, 'it is decided');
    until(story, () => !story.battle, 20);
    assert.deepEqual([story.script.name, story.variables.number(90), story.over], ['adv/after', 1, null]);
  }
});

test('after a lost fight: yes begins it again with all that the story knows, no leads to the title', () => {
  const lost = () => {
    const { story, fight } = fightOf('n[90]+=1; <event lose><Always></event>', { end: 'f[5000]=1; <gameover continue=1> n[91]=1; <adv after>' });
    until(story, () => story.request);
    assert.deepEqual([story.request.type, story.request.id], ['continue', 1]);
    const { steps } = fight.arena;
    run(story, 10);
    assert.equal(fight.arena.steps, steps + 10, 'the world goes on behind the question');
    assert.equal(story.variables.number(91), 0, 'and the script does not');
    return { story, fight };
  };
  const again = lost();
  again.story.answer(true);
  assert.notEqual(again.story.battle, again.fight);
  assert.deepEqual([again.story.battle.id, again.story.variables.number(10), again.story.request], [1, 0, null]);
  run(again.story, 1);
  assert.deepEqual([again.story.variables.number(90), again.story.variables.flag(5000)], [2, 1]);
  const { story } = lost();
  story.answer(false);
  assert.equal(story.over, 'title');
});

// Conditions

/** `[condition, what is not enough, what is, what has to be so from the start]` */
const CONDITIONS = [
  ['<Always>', null],
  ['<cond>', null],
  ['<KillAllEnemy>', (arena) => arena.fighters.slice(0, -1).forEach((one) => one.die()), (arena) => arena.fighters.at(-1).die()],
  ['<DieCharacter chr=208 id=4>', (arena) => arena.find(208, 3).die(), (arena) => arena.find(208, 4).die()],
  ['<DieCharacter chr=999>', null],
  ['<HPforUnder chr=201 percent=50>', (arena) => { arena.find(201).hp = 50; }, (arena) => { arena.find(201).hp = 49; }],
  ['<DamageCharacter chr=101>', (arena) => { arena.find(101).state = 16; }, (arena) => { arena.find(101).state = 1; }],
  ['<DiePlayer>', (arena) => { arena.find(101).death = { over: false }; }, (arena) => arena.find(101).die()],
  ['<VoiceWait>', () => {}, (arena) => { arena.fight.speaking = () => 0; }, (fight) => { fight.speaking = () => 1; }],
  ['<CatchCharacter chr1=101 chr2=316>', (arena) => { arena.find(316).holder = arena.find(101); arena.find(101).state = 12; },
    (arena) => { arena.find(101).state = 2; }],
  ['<CatchCharacteDistanceNear chr1=101 chr2=201 distance=500><and><cond>', (arena) => arena.find(201).move({ x: 300, y: 401 }),
    (arena) => arena.find(201).move({ x: 300, y: 400 })],
  ['<DownAllBowlingPin>', (arena) => { arena.fight.bowling = { result: 1 }; }, (arena) => { arena.fight.bowling = { result: 0 }; }],
  ['<DownNotAllBowlingPin>', (arena) => { arena.fight.bowling = { result: 0 }; }, (arena) => { arena.fight.bowling = { result: 1 }; }],
  ['<PullTwoFeeler>', (arena) => { arena.find(213).pulledArms = 0; }, (arena) => { arena.find(213).pulledArms = 2; }],
  ['<DieEva02WithSword type=0>', (arena) => { arena.find(105).openHits = 0; }, (arena) => arena.find(105).die()],
  ['<DieEva02WithSword type=1>', (arena) => { arena.find(105).openHits = 0; }, (arena) => arena.find(105).die()],
  ['<Always><and><DiePlayer>', () => {}, (arena) => arena.find(101).die()],
  ['<L><Always><or><DiePlayer><R><and><L><DiePlayer><R>', () => {}, (arena) => arena.find(101).die()],
];
const CAST = `<chrmake n=101 friend><chrmani id=1><chrmake n=105><chrmake n=201><chrpos x=5000><chrmake n=202><chrmake n=213>
  <chrmake n=208 id=3><chrmake n=208 id=4><chrmake n=316>`;

for (const [condition, before, after, prepare] of CONDITIONS) {
  test(`${condition.replaceAll('><', '> <')} is true when it should be`, () => {
    const { story, fight, arena, heard } = fightOf(`${CAST}<event win>${condition}</event>`, { end: '<wait 1000>' });
    prepare?.(fight);
    until(story, () => fight.phase !== 'script');
    if (after) {
      assert.equal(fight.result, 0);
      before(arena);
      run(story, 5);
      assert.equal(fight.result, 0, 'not yet');
      after(arena);
      run(story, 1);
    }
    assert.equal(fight.result, 1);
    assert.deepEqual(troubles(heard), []);
  });
}

test('catching something holds on to it', () => {
  const { story, fight, arena } = fightOf(`${CAST}<event s=one><CatchCharacter chr1=101 chr2=316></event>`, { one: '<wait 9>' });
  until(story, () => fight.phase === 'fight');
  Object.assign(arena.find(316), { holder: arena.find(101) });
  arena.find(101).state = 2;
  run(story, 1);
  assert.deepEqual(arena.find(101).heard.at(-1), ['hold', false]);
});

test('the player who is dying has not died yet, but it is too late to win', () => {
  const { story, fight, arena } = fightOf(`${CAST}<event win><HPforUnder chr=201 percent=50><and><NotDiePlayer></event>`);
  until(story, () => fight.phase === 'fight');
  arena.player.death = { over: false };
  arena.find(201).hp = 1;
  run(story, 3);
  assert.equal(fight.result, 0);
  arena.player.death = null;
  run(story, 1);
  assert.equal(fight.result, 1);
});

test('a time to wait counts only while events are tested', () => {
  const { story, fight } = fightOf('<event win><RestTime time=30></event><wait 50>', { end: '<wait 100>' });
  until(story, () => fight.phase === 'fight');
  let steps = 1;
  for (; !fight.result; steps += 1) story.update();
  assert.equal(steps, 30);
});

test('`and` binds more tightly than `or`, and what is not needed is not asked', () => {
  const { story, fight } = fightOf(`${CAST}<event win><Always><or><DiePlayer><and><DiePlayer></event>
    <event lose><DiePlayer><and><RestTime time=2></event>`, { end: '<wait 100>' });
  until(story, () => fight.result);
  assert.equal(fight.result, 1);
});

test('an event with a mistake in it is left out', () => {
  const { story, fight, heard } = fightOf('<event win><Always><Always></event><event win><and></event><event win><L><Always></event><event win><chrpos x=1></event>');
  run(story, 5);
  assert.deepEqual([fight.events.length, fight.result], [0, 0]);
  assert.equal(troubles(heard).filter(([event]) => event === 'dropped').length, 4);
});

// The tutorial

test('each lesson of the tutorial is over when it has been done', () => {
  const { story, fight, arena } = fightOf('<chrmake n=101><chrmani id=7><event s=one><Tutorial></event>', { one: '<event s=one><Tutorial></event> n[90]+=1' });
  until(story, () => fight.phase === 'fight');
  const eva = arena.find(101);
  const { tutorial } = fight;
  const act = (state, steps = 1) => { eva.state = state; run(story, steps); };
  const count = () => { run(story, 3); return story.variables.number(90); };
  tutorial.nextStep();
  act(3, 40);
  act(1);
  act(3, 59);
  assert.equal(count() , 1, 'a second without a break');
  tutorial.nextStep();
  act(1, 2);
  for (const state of [7, 1, 12]) act(state);
  assert.equal(story.variables.number(90), 1, 'the grab goes on');
  act(1);
  assert.equal(count(), 2);
  tutorial.nextStep();
  act(5);
  act(1);
  tutorial.lastAttack = 0;
  act(13);
  tutorial.lastAttack = 1;
  act(13);
  assert.equal(story.variables.number(90), 2, 'the kick goes on');
  act(1);
  assert.equal(count(), 3);
  tutorial.nextStep();
  act(3, 100);
  assert.equal(count(), 3, 'the last one is the fight itself');
});

// Commands

test('the commands of a fight reach what they are for', () => {
  const { story, fight, arena, heard } = fightOf(`
    <mapmake n=2>
    <chrmake n=101 anm=2 player friend sword><chrmani id=1><chrnodamage on><chrsynchroratestop on><chrsynchrorate rate=120>
    <chrmake n=214 enemy id=3 soundevent slavenum=2 slavecap=5>
    <chrmake n=302 CCharacter>
    <camchr n=101 comp=0 final><camchr><camrail n=101 comp=0 zshift><camrail><camrail_inactive><camrail_inactive n=4 off><cammode LCL>
    <point x=1 y=2 z=3.5><point x=4 y=5 z=6><point set=Way><point set=Way>
    <mapanm c=door e=50><mapanm c=door s=50 e=100 loop=-1 nowait>
    <wait 1000>`);
  run(story, 20);
  const eva = arena.find(101);
  assert.deepEqual([eva.side, eva.set, [...eva.words], eva.slaves], [1, 2, ['sword'], undefined]);
  assert.deepEqual([eva.noDamageFlag, eva.syncRuns, eva.sync, eva.mindOff, eva.mind.id], [true, false, 1.2, true, 1]);
  const angel = arena.find(214, 3);
  assert.deepEqual([angel.side, [...angel.words], angel.slaves], [2, ['soundevent'], { count: 2, every: 5, blend: 'add' }]);
  assert.equal(arena.find(302).side, 0);
  assert.deepEqual(arena.camera.heard, [
    ['follow', eva, { frames: 0, final: true }], ['follow', null, { frames: 60, final: false }],
    ['rail', eva, { frames: 0, zshift: true }], ['rail', null, { frames: 60, zshift: false }],
    ['setRail', 0, false], ['setRail', 4, true], ['lcl'],
  ]);
  assert.deepEqual(fight.points('Way'), [[1, 2, 3.5], [4, 5, 6]]);
  assert.deepEqual(fight.points('Nowhere'), []);
  assert.deepEqual(arena.place.parts.get('door'), { from: 50, to: 100, loops: -1 });
  assert.deepEqual(troubles(heard).map(([event, { name }]) => [event, name]), [['dropped', 'point']]);
});

test('a script waits for one that walks, and paints or fogs it', () => {
  const { story, arena, heard } = fightOf(`<chrmake n=101><chrmani id=1><chrfog off><chrmove x=100 z=-50 run> n[90]=1;
    <chrmove x=1 nowait> n[90]=2; <wait 1000>`);
  until(story, () => arena.find(101)?.walks);
  const eva = arena.find(101);
  assert.equal(eva.foggy, false);
  assert.deepEqual(eva.heard.at(-1), ['walkTo', [100, 0, -50], { near: 16, run: true }]);
  run(story, 20);
  assert.equal(story.variables.number(90), 0);
  eva.walks = false;
  until(story, () => story.variables.number(90) === 2, 5);
  assert.deepEqual(troubles(heard), []);
});

test('an event with a script takes its fighters from the place where a script hung them', () => {
  const { story, arena } = fightOf('<chrmake n=101><event s=one><RestTime time=3></event>', { one: '<wait 3>' });
  until(story, () => arena.find(101));
  run(story, 4);
  arena.find(101).scriptHold = true;
  run(story, 12);
  assert.equal(arena.find(101).scriptHold, false);
});

test('every window is made once and in order, and the Talk window does as it is told', () => {
  const { story, fight, heard } = fightOf(`<make Gauge><make GaugeBasillus><make Radar><make Continuation><make AnalogStick>
    <make AnalogStick2><make BowlingWindow><make Talk><make Talk><talk x=100 y=200><talk chr -1><talk show2><talk voicewait=30>
    <talk あ><wait 200><talk hide2><wait 200><talk clear><talk delete><wait 5><talk show><wait 1000>`);
  until(story, () => fight.hud.length === 8);
  assert.deepEqual(fight.hud.map(({ kind, bacillus }) => (bacillus ? `${kind} bacillus` : kind)),
    ['Gauge', 'Gauge bacillus', 'Radar', 'Continuation', 'AnalogStick', 'AnalogStick2', 'BowlingWindow', 'Talk']);
  const { talk } = fight;
  until(story, () => talk.letters.length === 1);
  assert.deepEqual([talk.x, talk.y, talk.shown, talk.bandShown, talk.portraitShown, talk.voiceWait], [100, 200, true, false, false, 30]);
  until(story, () => !talk.shown);
  until(story, () => talk.closing);
  assert.equal(fight.hud.at(-1).closing, true);
  run(story, 10);
  assert.deepEqual(troubles(heard).map(([, { name }]) => name), ['talk'], 'nothing reaches a window that has gone');
});

test('commands that do not fit are dropped', () => {
  const { story, heard } = fightOf(`<chrmake n=301><chrmani id=1><chrsynchroratestop on><chrmake n=101><chrmani id=999><chrsynchrorate>
    <camrail n=101><mapanm c=door e=5><note 1 1 1><btlstate mode_sound><make Nothing><talk show><wait 1000>`);
  run(story, 10);
  assert.deepEqual(troubles(heard).map(([, { name }]) => name),
    ['chrmani', 'chrsynchroratestop', 'chrmani', 'chrsynchrorate', 'camrail', 'mapanm', 'note', 'btlstate', 'make', 'talk']);
});

test('notes last whole frames and the rest is not lost', () => {
  const { story, fight } = fightOf('<make MusicGameManager><note 0 0 4><note 3 2 2><note 1 5 1><note 2 4 3><note end><wait 1000>');
  run(story, 3);
  assert.deepEqual(fight.hud, [{ kind: 'MusicGameManager', bacillus: false, closing: false }]);
  assert.deepEqual(fight.music.notes.map(({ lever, sound, frames, start }) => [lever, sound, frames, start]),
    [[0, 0, 161, 0], [3, 2, 80, 161], [1, 5, 40, 241], [2, 4, 121, 281]]);
});

test('the pins come nearer until it is too late', () => {
  const start = '<mapmake n=2><chrmake n=303 id=1><chrmake n=303 id=2><chrmake n=302><make BowlingManager><wait 1000>';
  const { story, fight, arena } = fightOf(start);
  run(story, 20);
  const { bowling } = fight;
  assert.deepEqual([bowling.result, bowling.pins.length, bowling.ball.n], [-1, 2, 302]);
  assert.deepEqual(arena.place.parts.get('PinRoute'), { from: 0, speed: 0.5 });
  const { way } = bowling;
  run(story, 10);
  assert.equal(bowling.way, way + 5);
  for (const pin of bowling.pins) pin.down = true;
  bowling.setWay(11000);
  run(story, 1);
  assert.equal(bowling.result, 0);
  run(story, 10);
  assert.equal(bowling.result, 0, 'it is decided once');
  const late = fightOf(start);
  run(late.story, 20);
  for (const pin of late.fight.bowling.pins) pin.down = true;
  late.fight.bowling.setWay(11000.5);
  run(late.story, 1);
  assert.equal(late.fight.bowling.result, 1, 'too late counts for more');
});

test('the player aims from the stance on until the hammer is gone', () => {
  const { story, fight, arena } = fightOf('<mapmake n=2><chrmake n=101><chrmake n=303 id=1><chrmake n=302><make BowlingManager><wait 1000>');
  run(story, 20);
  const player = arena.find(101);
  arena.player = player;
  const aims = (change) => {
    Object.assign(player, change);
    run(story, 1);
    return fight.bowling.isAiming;
  };
  assert.equal(aims({ state: 2, slot: 67, held: null }), false, 'with nothing in her hands');
  assert.equal(aims({ state: 1, slot: 1, held: fight.bowling.ball }), false);
  assert.equal(aims({ state: 2, slot: 67 }), true);
  assert.equal(aims({ state: 2, slot: 70 }), true, 'also when she lets it be');
  assert.equal(aims({ state: 11, slot: 69 }), true);
  assert.equal(aims({ held: null }), false);
});

test('points go along from one fight to the next', () => {
  const evas = '<chrmake n=101><chrmake n=104><chrpos x=0 y=0 z=0>';
  const scripts = {
    'adv/t': '<btlstate mode_sound><battle 202>', 'btl/202/start': '<battle 5>',
    'btl/005/start': `${evas}<event win><RestTime time=5></event>`, 'btl/005/end': '<btlstate capture><battle 6>',
    'btl/006/start': `${evas}<btlstate restore><wait 1000>`,
  };
  const { story, heard } = begin(scripts);
  until(story, () => story.battle?.id === 5 && story.battle.phase === 'fight');
  const before = [101, 104].map((n) => story.battle.arena.find(n));
  Object.assign(before[0], { hp: 31, sync: 1.5, syncTarget: 1.6, position: [1, 2, 3] });
  Object.assign(before[1], { hp: 77, position: [4, 5, 6] });
  until(story, () => story.battle?.id === 6);
  run(story, 5);
  const [eva, friend] = [101, 104].map((n) => story.battle.arena.find(n));
  assert.deepEqual([eva.hp, eva.sync, eva.syncTarget, eva.position], [31, 1.5, 1.6, [1, 2, 3]]);
  assert.deepEqual([friend.hp, friend.position], [77, [4, 5, 6]]);
  assert.deepEqual(troubles(heard), []);
});

test('what was carried is given back once, and in the bowling with the way of the pins', () => {
  const carry = new Carry();
  const arena = new FakeArena();
  arena.make({ n: 101 });
  const ways = [];
  const bowling = { way: 400, setWay: (way) => ways.push(way) };
  const eva = arena.find(101);
  carry.capture({ arena, bowling });
  carry.restore({ arena, bowling });
  assert.deepEqual(ways, [], 'not unless the story asks for it');
  carry.prepare('bowling');
  Object.assign(eva, { hp: 40, position: [1, 1, 1] });
  carry.capture({ arena, bowling });
  Object.assign(eva, { hp: 100, position: [0, 0, 0] });
  carry.restore({ arena, bowling });
  assert.deepEqual([eva.hp, eva.position, ways], [40, [0, 0, 0], [400]]);
  eva.hp = 100;
  carry.restore({ arena, bowling });
  assert.equal(eva.hp, 100);
  carry.capture({ arena, bowling, givenUp: true });
  carry.restore({ arena, bowling });
  assert.deepEqual([eva.hp, ways.length], [100, 1], 'one that was given up hands nothing on');
});

// The Talk window and what fighters say

/** A fight with a window, whose texts are typed one letter a step. */
function talkOf(options) {
  const all = fightOf('<make Talk><wait 5>', {}, options);
  until(all.story, () => all.fight.phase === 'fight');
  return { ...all, talk: all.fight.talk };
}

test('the letters of a text come one after the other, and the script waits until it is read', () => {
  const { story, heard } = fightOf('<make Talk><talk chr 1><talk show><talk 走れ><talk wait> n[90]=1; <talk hide><wait 1000>');
  until(story, () => story.battle.talk?.text === '走れ');
  const { talk } = story.battle;
  assert.equal(talk.portrait, 1);
  until(story, () => talk.letters.length === 2 && talk.letters.every((alpha) => alpha >= 1));
  assert.equal(story.variables.number(90), 0, 'still time to read');
  until(story, () => story.variables.number(90) === 1);
  assert.deepEqual(troubles(heard), []);
});

test('a text in the middle of the screen stops everything but the window, until circle or its time is over', () => {
  for (const circle of [false, true]) {
    const { story, fight, arena } = fightOf('<make Talk><talk 『移動』/できます text><talk wait> n[90]=1; <wait 1000>');
    until(story, () => fight.frozen);
    assert.deepEqual(fight.talk.centre.lines, ['『移動』', 'できます']);
    const { steps } = arena;
    let frozen = 0;
    while (fight.frozen) {
      arena.circle = circle && frozen > 60;
      story.update();
      frozen += 1;
      assert.ok(frozen < 3700, 'it ends by itself, after a minute');
    }
    assert.equal(arena.steps, steps);
    assert.equal(arena.padSteps, steps + frozen, 'but the buttons are read');
    if (circle) assert.ok(frozen < 200, `${frozen}`);
    until(story, () => story.variables.number(90) === 1);
    assert.ok(arena.steps > steps);
  }
});

const SPOKEN = { voice: 1, line: 2, kind: 3, speaker: 1, autohide: false }; // the band stays, so more can be asked for
const LINES = ['', 'voice0001', 'やった！', 'voice0002', 'まだよ'];

test('what a fighter says is heard and read, and a new one waits for it', () => {
  const { story, fight, talk } = talkOf({ lines: LINES });
  assert.equal(fight.speaking(), 0);
  assert.equal(fight.say(SPOKEN), true);
  until(story, () => story.audio.said.length, 200);
  assert.deepEqual([story.audio.said, talk.text, talk.state], [['voice0001'], 'やった！', 'typing'], 'the voice waits for the band');
  assert.equal(talk.portrait, 1);
  assert.deepEqual([fight.speaking(1), fight.speaking(2, 1), fight.speaking(2, 3)], [1, 1, 0], 'somebody else may talk over a voice');
  assert.equal(fight.say({ ...SPOKEN, voice: 3, line: 4 }), false, 'but not while the text is there');
  assert.equal(fight.say({ ...SPOKEN, kind: 5, voice: 3 }), true, 'an urgent voice is taken');
  run(story, 5);
  assert.deepEqual(story.audio.said, ['voice0001'], 'but nobody interrupts himself');
  story.audio.sounding = false;
  run(story, 2);
  assert.deepEqual(story.audio.said, ['voice0001', 'voice0002']);
});

test('nobody says anything once the fight is decided, and there is no window without `<make Talk>`', () => {
  const { story, fight } = talkOf({ lines: LINES });
  fight.result = 1;
  fight.say(SPOKEN);
  run(story, 60);
  assert.deepEqual(story.audio.said, []);
  const bare = fightOf('<wait 1>', {}, { lines: LINES });
  until(bare.story, () => bare.fight.phase === 'fight');
  bare.fight.say(SPOKEN);
  run(bare.story, 60);
  assert.equal(bare.fight.talk, null);
});

test('a request for a line that does not exist is harmless', () => {
  const { story, fight } = talkOf();
  assert.doesNotThrow(() => {
    fight.say({ ...SPOKEN, voice: 9999, line: 9999 });
    run(story, 60);
  });
});

// The strings of the program

test('the strings of the program are read, and a file that is too short gives none', () => {
  for (const size of [0, 100, 0x351000]) assert.ok(readLines(new Uint8Array(size)).every((line) => line === ''));
  const lines = readLines(readFileSync(join(GAME, 'disc', 'SLPM_665.74')));
  assert.equal(lines.length, 164);
  assert.ok(lines.every((line) => typeof line === 'string' && !line.includes('�')));
});

// All fights with the scripts of the disc

const die = (n, id) => (arena) => arena.find(n, id).die();
const playerDies = (arena) => arena.player.die();
const allAngelsDie = (arena) => { for (const one of arena.fighters) if (one.type === 6) one.die(); };
const again = (id) => ({ asks: id });

/** What wins and loses each fight, and where the story goes from there: rules.md 8. */
const WAYS = {
  1: { win: allAngelsDie, won: 'adv/01/02', lose: die(2), lost: again(1) },
  2: { won: 'adv/01/10', lost: 'adv/01/10' }, // the tutorial, below
  3: { win: allAngelsDie, won: 'adv/05/10end', lose: playerDies, lost: 'adv/05/10end' },
  4: { win: (arena) => { arena.find(214).hp = 49; }, won: 'adv/05/13', lose: playerDies, lost: again(4) },
  5: { win: (arena) => { arena.find(214).hp = 79; }, won: 'btl/202/start', lose: die(104), lost: again(5) },
  6: { win: die(214), won: 'adv/05/15', lose: playerDies, lost: 'adv/05/15' },
  8: { win: die(208, 4), won: 'adv/06/04', lose: playerDies, lost: 'adv/06/04' },
  10: {
    win: (arena) => { Object.assign(arena.find(316), { holder: arena.player }); arena.player.state = 2; },
    won: 'btl/308/start',
    lose: (arena) => { arena.fight.bowling.result = 1; },
    lost: again(10),
  },
  21: { win: (arena) => { arena.find(317).position = arena.player.position.map((part) => part + 100); }, won: 'btl/307/start', lose: playerDies, lost: again(10) },
  11: { win: (arena) => { arena.fight.bowling.result = 0; }, won: 'adv/06/07', lose: playerDies, lost: again(10) },
  12: {
    win: (arena) => { arena.find(105).openHits = 0; arena.find(105).death = { over: true }; }, won: 'btl/409/start',
    lose: (arena) => { arena.find(105).openHits = 3; arena.find(105).die(); }, lost: again(12),
  },
  13: { win: allAngelsDie, won: 'adv/07/09', lose: playerDies, lost: again(13) },
  14: {
    win: (arena) => { Object.assign(arena.find(219), { holder: arena.find(1) }); arena.find(1).state = 2; },
    won: 'adv/14/01/03', lose: playerDies, lost: 'adv/14/01/03',
  },
  15: { win: die(4, 1), won: 'btl/505/start', lose: playerDies, lost: 'btl/505/start' },
  16: { win: allAngelsDie, won: 'adv/16/05', lose: playerDies, lost: again(16) },
  19: { win: die(106), won: 'btl/510/start', lose: playerDies, lost: again(19) },
  20: { win: die(107), won: 'adv/17/05', lose: playerDies, lost: again(20) },
};

/** Nothing on its own decides a fight: everybody stands apart, and the piles of the bowling are up. */
function spread(arena) {
  arena.characters.forEach((one, i) => { one.position = [i * 5000, 0, 0]; });
  for (const one of arena.fighters) one.openHits = 9;
}

function startFight(id) {
  const all = begin({ 'adv/t': `<battle ${id}>` });
  const { story } = all;
  until(story, () => story.battle?.phase === 'fight', 20000);
  assert.equal(story.battle.id, id);
  return { ...all, fight: story.battle, arena: story.battle.arena };
}

/** Does what the scripts of the tutorial ask for. */
function learn({ story, fight, arena }) {
  const eva = arena.player;
  const act = (state, steps = 1) => { eva.state = state; run(story, steps); };
  const DO = [
    () => { act(3, 70); act(1); },
    () => { act(7); act(1); act(12); act(1); },
    () => { act(5); act(1); fight.tutorial.lastAttack = 0; act(13); fight.tutorial.lastAttack = 1; act(13); act(1); },
  ];
  DO.forEach((lesson, step) => {
    until(story, () => {
      story.audio.sounding = false;
      return fight.tutorial.step === step && !fight.frozen && fight.events.length === 1 && !fight.events[0].runner;
    }, 20000);
    playerDiesInVain(fight, arena);
    lesson();
  });
  until(story, () => {
    story.audio.sounding = false;
    return fight.events.length === 2 && fight.events.every(({ runner }) => !runner);
  }, 20000);
}

function playerDiesInVain(fight, arena) {
  arena.player.death = { over: true };
  fight.story.update();
  assert.equal(fight.result, 0, 'no one can lose in the tutorial');
  arena.player.death = null;
}

function finish(story, wanted) {
  if (typeof wanted === 'string') {
    until(story, () => !story.battle, 3000);
    assert.equal(story.script.name, wanted);
    assert.equal(story.over, null);
    return;
  }
  until(story, () => story.request, 3000);
  assert.deepEqual([story.request.type, story.request.id], ['continue', wanted.asks]);
  story.answer(true);
  assert.equal(story.battle.id, wanted.asks);
  assert.equal(story.variables.number(10), 0);
}

for (const id of FIGHTS) {
  for (const result of ['win', 'lose']) {
    test(`fight ${id}: ${result}`, () => {
      const all = startFight(id);
      const { story, fight, arena, heard } = all;
      spread(arena);
      const way = WAYS[id];
      const isWin = result === 'win';
      if (id === 2) {
        learn(all);
        if (isWin) allAngelsDie(arena);
        else playerDies(arena);
      } else {
        run(story, 30);
        assert.equal(fight.result, 0, 'nothing is decided yet');
        way[result](arena);
      }
      until(story, () => {
        story.audio.sounding = false;
        return fight.result;
      }, 3000);
      assert.deepEqual([fight.result, story.variables.number(10)], isWin ? [1, 1] : [2, 2]);
      const wanted = isWin ? way.won : way.lost;
      finish(story, wanted);
      if (typeof wanted === 'string') assert.equal(story.variables.number(10), wanted.startsWith('btl/') ? 0 : fight.result);
      if (id === 1 && isWin) assert.equal(story.variables.number(12), 1001000);
      assert.deepEqual(troubles(heard), [], 'every command of the disc is known and does something');
      assert.equal(story.canSave, story.inCutscene === null && story.canSave);
    });
  }
}
