// Fight 14, the last one of chapter 14: Shinji catches Penpen in the music room. The numbers of "as in the original" were
// measured by running the original's own code with the same places, dice and input.
// Run with: node --test rewrite/test/
import assert from 'node:assert/strict';
import test from 'node:test';

import { Assets } from '../engine/assets.mjs';
import { READY } from '../engine/battle/fight.mjs';
import { STATE } from '../engine/battle/states.mjs';
import { aimOf, controlsOf } from '../web/windows/hud/glosses.mjs';
import { DEVICES } from '../web/windows/hud/names.mjs';
import { readData } from './assets.mjs';
import { beginAt, changesOf } from './begin-at.mjs';
import { readScript } from './files.mjs';
import { PenpenPlayer } from './penpen-player.mjs';
import { begin, SECOND, skipping, step, tell, until } from './telling.mjs';

const SHINJI = 1;
const PENPEN = 219;
const PIANO = 202;
const DESK = 304;
const WINNING = 7; // a seed with which the player of these tests is quick
const HINT = 5400; // steps until the hint comes

const near = (value, wanted, by, what) => assert.ok(Math.abs(value - wanted) <= by, `${what}: ${value} is not ${wanted}`);
const cast = (arena) => ({ shinji: arena.find(SHINJI, -1), penpen: arena.find(PENPEN, -1), piano: arena.find(PIANO, -1) });

function start(options) {
  const game = begin(14, options);
  return { ...game, ...cast(game.arena) };
}

/** Lets a player have the controller until the fight is decided, and says how many steps it took. */
function play(game) {
  const { battle } = game.story;
  const player = new PenpenPlayer(battle.arena);
  return until(game, () => {
    if (battle.phase === 'fight') battle.arena.pad.set(player.next());
    return battle.phase === 'end';
  });
}

/** Shinji behind him, near enough to reach him, while he does nothing. `z`: 700 is behind all desks. */
function standBehind({ shinji, penpen }, z) {
  penpen.mindOff = true;
  penpen.setPosition([100, 2, z]);
  shinji.setPosition([170, 2, z]);
  for (const one of [shinji, penpen]) one.setTurn([0, Math.SQRT1_2, 0, Math.SQRT1_2]);
}

function goesOn(game) {
  const { story, troubles } = game;
  until(game, () => !story.battle, 2 * SECOND);
  until(game, () => /14\/01\/03/.test(story.location), SECOND);
  assert.deepEqual([story.over, story.request, troubles()], [null, null, []]);
}

// The story

test('chapter 14 leads into the fight, and who has caught him goes on', () => {
  const script = readScript('adv/14/01/02');
  const game = tell({ seed: WINNING, scripts: { 'adv/t': script.slice(script.indexOf('[EXIT]')) } });
  const { story, audio } = game;
  assert.ok(READY.has(14));
  story.start({ name: 't' });
  until(game, skipping(game, () => story.battle));
  assert.deepEqual([story.battle.id, story.variables.number(11), story.variables.number(10)], [14, 14, 0]);
  until(game, () => story.battle.phase === 'fight');
  const { battle } = story;
  const { shinji, penpen, piano } = cast(battle.arena);
  assert.deepEqual([shinji, penpen].map(({ hp, mind }) => [hp, mind.constructor.name]), [[100, 'PenpenCatcherMind'], [100, 'PenpenMind']]);
  assert.deepEqual([battle.arena.objects.filter(({ n }) => n === DESK).length, piano.constructor.name], [18, 'Piano']);
  audio.heard = [];
  const steps = play(game);
  assert.ok(steps > 5 * SECOND && steps < 40 * SECOND, `${steps} steps`);
  assert.deepEqual([battle.result, battle.givenUp, story.variables.number(10)], [1, false, 1]);
  assert.deepEqual([shinji.held === penpen, shinji.hp], [true, 100]);
  goesOn(game);
});

test('he can\'t be hurt: Penpen runs right through him, and the piano only shakes', () => {
  const game = start();
  const { shinji, penpen, piano } = game;
  shinji.mindOff = true;
  shinji.setPosition([-360, 2, -560]);
  penpen.setPosition([-360, 2, -120]);
  penpen.mind.clear();
  penpen.mind.setState('charge');
  const seen = { charge: false, piano: false, nearest: Infinity };
  for (let t = 0; t < 100; t += 1) {
    step(game);
    seen.charge ||= penpen.mind.isCharging;
    seen.piano ||= piano.state === STATE.hurt;
  }
  assert.deepEqual([seen.charge, seen.piano, piano.hp, piano.n], [true, true, 1, PIANO]);
  until(game, () => !penpen.mind.isCharging);
  shinji.setPosition([-60, 2, 60]);
  penpen.setPosition([-60, 2, 170]);
  penpen.mind.setState('charge');
  for (let t = 0; t < 130; t += 1) {
    step(game);
    seen.nearest = Math.min(seen.nearest, Math.hypot(penpen.position[0] - shinji.position[0], penpen.position[2] - shinji.position[2]));
  }
  assert.ok(seen.nearest < 15, `${seen.nearest} cm`);
  assert.deepEqual([shinji.hp, shinji.state], [100, STATE.idle]);
});

test('the mark of his charge is where he runs into the piano, as in the original', () => {
  const game = start();
  const { arena, shinji, penpen, piano } = game;
  shinji.mindOff = true;
  shinji.setPosition([-360, 2, -560]);
  penpen.setPosition([-360, 2, -120]);
  arena.touching = [shinji, shinji].map(({ hull }) => hull.list[0]); // of a blow long ago
  penpen.mind.clear();
  penpen.mind.setState('charge');
  until(game, () => piano.state === STATE.hurt, 3 * SECOND);
  const mark = arena.effects.find(({ n }) => n === 432);
  const far = Math.hypot(mark.position[0] - penpen.position[0], mark.position[2] - penpen.position[2]);
  assert.ok(far < 60, `${far} cm from him`);
});

test('if he did fall it would be lost, and the story would go on just the same', () => {
  const game = start();
  const { story, battle, shinji } = game;
  shinji.loseHp(100);
  until(game, () => battle.phase === 'end', 10 * SECOND);
  assert.deepEqual([battle.result, story.variables.number(10)], [2, 2]);
  goesOn(game);
});

test('a player who has had enough gives up, and the story goes on as if it was won', () => {
  const game = start();
  const { story, battle } = game;
  story.skipFight();
  assert.deepEqual([battle.givenUp, battle.result, story.variables.number(10)], [true, 1, 1]);
  goesOn(game);
});

test('files that come late, as in the page, hold up the start and nothing else', async () => {
  const asked = new Set();
  const game = tell({
    seed: WINNING,
    scripts: { 'adv/t': '<battle 14>' },
    assets: new Assets((path) => new Promise((resolve) => {
      asked.add(path);
      setImmediate(() => resolve(readData(path)));
    })),
  });
  const { story } = game;
  story.start({ name: 't' });
  let steps = 0;
  for (; story.battle?.phase !== 'fight'; steps += 1) {
    assert.ok(steps < 30 * SECOND, `waits in vain at ${story.location}`);
    step(game);
    await new Promise(setImmediate);
  }
  const before = [...asked];
  for (const file of [/ptd\/033/, /ptd\/004/, /chr\/203\//, /chr\/404\//]) assert.ok(before.some((path) => file.test(path)), `${file} is there in time`);
  play(game);
  assert.equal(story.variables.number(10), 1);
});

test('after a minute and a half somebody says how it is done, once', () => {
  const game = start();
  const { battle, penpen } = game;
  penpen.mindOff = true;
  const lines = [];
  let first = 0;
  for (let t = 1; t < HINT + 10 * SECOND; t += 1) {
    step(game);
    const text = battle.talk?.text;
    if (!text || lines.at(-1) === text) continue;
    if (t >= HINT - 1) first ||= t;
    lines.push(text);
  }
  assert.ok(lines.some((text) => text.includes('背後から')), lines.join());
  near(first, HINT, 5, 'steps until the hint');
});

// The two

/** Presses for three steps, and gives whether Shinji has him after a while. */
function press({ arena, shinji, penpen, ...game }, pad, steps = 60) {
  for (let i = 0; i < steps; i += 1) {
    arena.pad.set(i < 3 ? pad : {});
    step(game);
  }
  return shinji.held === penpen;
}

test('from the front he takes hold of a desk, and not of Penpen', () => {
  const game = start();
  const { shinji, penpen, battle } = game;
  standBehind(game, -270);
  penpen.setTurn([0, -Math.SQRT1_2, 0, Math.SQRT1_2]); // now they look at each other
  for (const pad of [{ square: 1 }, { cross: 1 }, { triangle: 1 }]) {
    press(game, pad, 5);
    assert.equal(shinji.state, STATE.idle);
  }
  assert.equal(press(game, { l2: 1 }), false);
  assert.deepEqual([shinji.held?.n, penpen.hp, battle.phase], [DESK, 100, 'fight']);
});

test('from behind it takes a leap, just to reach for him is not enough', () => {
  const game = start();
  const { battle, arena } = game;
  standBehind(game, 700);
  assert.equal(press(game, { l2: 1 }, 100), false);
  assert.equal(battle.phase, 'fight');
  standBehind(game, -270);
  for (let i = 0; i < 20; i += 1) {
    arena.pad.set({ lx: -0.5 });
    step(game);
  }
  assert.equal(press(game, { lx: -0.5, l2: 1 }, 90), true);
  assert.deepEqual([battle.phase, battle.result], ['end', 1]);
});

test('the help speaks only of what works here', () => {
  for (const device of DEVICES) {
    const does = controlsOf(14, device).map((row) => row.does).join();
    assert.doesNotMatch(does, /punch|kick|jump|throw|special/i);
    assert.match(does, /grab/i);
    assert.match(aimOf(14, device), /Pen Pen/);
  }
});

test('he counts as a person, and before he has met anything he turns no farther round than beside a desk on his right', () => {
  const game = start();
  const { arena, penpen } = game;
  assert.equal(penpen.type, 4);
  const asked = [];
  const { mind } = penpen;
  mind.clear();
  mind.setState('stroll');
  penpen.setPosition([100, 2, 700]);
  penpen.bumped = true;
  arena.dice.below = (n) => { asked.push(n); return 0; };
  mind.think(1);
  assert.deepEqual(asked, [80, 80]); // the way out at first, and then the turn
});

// As in the original

/**
 * His looks at the desks go along their undersides, where rounding decides whether he sees them (specs/fight14.md 4.1).
 * When the original was measured he looked from 1 cm higher up, and so he does here.
 */
function looksHigher({ arena, penpen }) {
  let isLooking = false;
  const { think } = penpen.mind;
  penpen.mind.think = (dt) => {
    isLooking = true;
    think.call(penpen.mind, dt);
    isLooking = false;
  };
  for (const desk of arena.objects.filter(({ n }) => n === DESK)) {
    const { frames } = desk;
    desk.frames = (id) => {
      const matrix = frames(id);
      if (matrix && isLooking) matrix[13] -= 1;
      return matrix;
    };
  }
}

const RUNS = [
  {
    what: 'who runs at him is charged at', steps: 340, input: '1-200 ly=1',
    places: { [SHINJI]: [-240, 2, 90, 0], [PENPEN]: [-240, 2, 190, 1.57] }, minds: { [PENPEN]: 'flee' }, bumped: true,
    shinji: [[1, 3, 15], [201, 1, 1]],
    penpen: [[1, 1, 1], [2, 3, 15], [32, 1, 1], [79, 13, 60], [194, 1, 1], [198, 3, 15], [248, 1, 1], [309, 3, 10]],
    at: {
      [SHINJI]: { 40: [-223.7, 249.2], 80: [-193.3, 519.1], 120: [-15.2, 700.7], 160: [141, 701.3], 200: [-65, 720], 320: [-70.7, 732] },
      [PENPEN]: { 40: [-149.6, 335.6], 120: [-220.2, 501.4], 160: [-322.9, 853.3], 240: [-413.4, 581.8], 320: [-428, 521.1] },
    },
  },
  {
    what: 'a leap from behind', steps: 130, input: '1-60 lx=-0.5\n30-32 L2',
    places: { [SHINJI]: [200, 2, -270, 1.57], [PENPEN]: [100, 2, -270, 1.57] }, idle: [PENPEN],
    shinji: [[1, 3, 10], [30, 12, 100], [74, 2, 102]],
    penpen: [[1, 1, 1], [74, 1, 2]],
    at: { [SHINJI]: { 40: [166.3, -292.1], 80: [139.8, -297.7] }, [PENPEN]: { 40: [100, -270], 80: [64.8, -303.1], 120: [65.5, -305.5] } },
  },
  {
    what: 'he lifts a desk, sets it down, and does nothing at the other buttons', steps: 415,
    input: '10-12 L2\n200-202 L2\n230-260 ly=1\n262-264 L2\n330-332 square\n350-352 cross\n360-362 triangle\n370-390 R1\n400-402 circle',
    places: { [SHINJI]: [40, 2, 180, 0], [PENPEN]: [100, 2, -270, 1.57] }, idle: [PENPEN],
    shinji: [[1, 1, 1], [10, 12, 80], [49, 2, 81], [127, 1, 1], [200, 12, 80], [239, 2, 81], [262, 2, 82], [265, 2, 81], [343, 1, 1], [400, 9, 6], [403, 1, 1]],
    penpen: [[1, 1, 1]],
    at: { [SHINJI]: { 100: [40, 180], 400: [40, 180] }, [PENPEN]: { 400: [100, -270] } },
  },
];

for (const { what, input, steps, at, bumped = false, ...run } of RUNS) {
  test(`step for step as in the original: ${what}`, () => {
    const game = beginAt(14, run);
    const { shinji, penpen } = cast(game.arena);
    looksHigher({ ...game, penpen });
    penpen.bumped = bumped;
    const rows = { shinji: changesOf(() => [shinji.state, shinji.slot]), penpen: changesOf(() => [penpen.state, penpen.slot]) };
    game.run(input, steps, (t) => {
      rows.shinji.note(t);
      rows.penpen.note(t);
      for (const one of [shinji, penpen]) {
        at[one.n][t]?.forEach((part, i) => near(one.position[2 * i], part, 2, `step ${t}, ${one.n}, ${'xz'[i]}`));
      }
    });
    assert.deepEqual(rows.shinji.found, run.shinji);
    assert.deepEqual(rows.penpen.found, run.penpen);
    assert.equal(shinji.hp, 100);
  });
}
