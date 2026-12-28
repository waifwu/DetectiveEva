// What stands between `<event>` and `</event>`: conditions with `and`, `or` and brackets (0x2f0920, 0x2f2a80).
// Each gives a test that is asked once in every step.

import { BadArgument } from '../arguments.mjs';
import { cut } from './clock.mjs';

const EVA01 = 101;
const EVA02 = 105;
const FEELERS = 213; // the angel of fight 1
const FIGHTER = 4; // the types from here up are persons, Evas and angels
const OBJECT = 3;
const ANGEL = 6;
const SECOND = cut(1 / 60);
const STATE = { hold: 0x02, walk: 0x03, step: 0x05, jump: 0x07, inAir: 0x08, grab: 0x0c, attack: 0x0d, hurt: 0x10 };
const PUNCH = 0;
const KICK = 1;

/** It is dead, and lies where it fell (0x30bb60). */
const isDown = (one) => Boolean(one?.death?.over);

const who = (args) => args.options({ chr: 'integer', id: 'integer', percent: 'decimal' });

const TESTS = {
  Always: () => () => true,
  cond: () => () => true,

  /** All angels, whatever side they are on (0x2fd150). */
  KillAllEnemy: ({ arena }) => () => arena.fighters.every((one) => one.type !== ANGEL || isDown(one)),

  DieCharacter({ arena }, args) {
    const { chr, id = -1 } = who(args);
    const one = arena.find(chr, id);
    return () => !one || one.gone || one.type < OBJECT || isDown(one);
  },

  HPforUnder({ arena }, args) {
    const { chr, id = -1, percent = 0 } = who(args);
    const one = arena.find(chr, id);
    return () => Boolean(one) && !one.gone && one.hp / one.hpMax < percent * 0.01;
  },

  DamageCharacter({ arena }, args) {
    const { chr, id = -1 } = who(args);
    const one = arena.find(chr, id);
    let wasHurt = false;
    return () => {
      if (!one || one.gone || one.type < FIGHTER) return false;
      if (one.state !== STATE.hurt) return wasHurt;
      wasHurt = true;
      return false;
    };
  },

  RestTime(fight, args) {
    let left = args.options({ time: 'decimal' }).time ?? 0;
    return (dt) => {
      left -= dt;
      return left <= 0;
    };
  },

  DiePlayer: ({ arena }) => () => isDown(arena.player),
  NotDiePlayer: ({ arena }) => () => Boolean(arena.player) && !arena.player.death,

  VoiceWait: (fight) => () => fight.speaking() === 0,

  /** `chr1` holds `chr2`, and keeps it from now on. */
  CatchCharacter({ arena }, args) {
    const { chr1, id1 = -1, chr2, id2 = -1 } = args.options({ chr1: 'integer', id1: 'integer', chr2: 'integer', id2: 'integer' });
    const [one, other] = [arena.find(chr1, id1), arena.find(chr2, id2)];
    return () => {
      if (!one || !other || other.holder !== one || one.state !== STATE.hold) return false;
      one.hold(false);
      return true;
    };
  },

  CatchCharacteDistanceNear({ arena }, args) {
    const { chr1, chr2, distance = 0 } = args.options({ chr1: 'integer', chr2: 'integer', distance: 'decimal' });
    const [one, other] = [arena.find(chr1, -1), arena.find(chr2, -1)];
    return () => Boolean(one) && Boolean(other)
      && Math.hypot(...one.position.map((part, i) => part - other.position[i])) <= distance;
  },

  DownAllBowlingPin: (fight) => () => fight.bowling?.result === 0,
  /** The pins have come too far. */
  DownNotAllBowlingPin: (fight) => () => fight.bowling?.result === 1,

  /** Both arms of the angel are pulled out of Rei. They must have stuck in her before (0x306b90). */
  PullTwoFeeler({ arena }) {
    let begun = false;
    return () => {
      const count = arena.find(FEELERS, -1)?.pulledArms;
      if (count === undefined) return false;
      if (begun) return count >= 2;
      begun = count === 0;
      return false;
    };
  },

  /** 0: the blow that opens Eva 02 has been struck often enough, 1: it is broken before that (0x306fa0). */
  DieEva02WithSword({ arena }, args) {
    const { type = 0 } = args.options({ type: 'integer' });
    return () => {
      const eva = arena.find(EVA02, -1);
      return isDown(eva) && (type === 0 ? eva.openHits < 1 : eva.hp < 1);
    };
  },

  Tutorial: (fight) => lesson(fight),
};

/** Whether the player has done what the last centre text asked for (0x306ce0). `tutorial.tasks` is what is missing, for the help line. */
function lesson(fight) {
  const { arena } = fight;
  const done = { jumps: 0, grabs: 0, punches: 0, kicks: 0, steps: 0 };
  let walked = 0;
  let isIn = false; // in a jump or a step, which counts when it is over
  const count = (what, states, state) => {
    if (states.includes(state)) isIn = true;
    else if (isIn) {
      isIn = false;
      done[what] += 1;
    }
  };
  const TASKS = [
    { move: () => walked > 1 },
    { jump: () => done.jumps > 0, grab: () => done.grabs > 0 },
    { punch: () => done.punches > 0, kick: () => done.kicks > 0, dodge: () => done.steps > 0 },
  ];
  const LESSONS = [
    (state) => {
      walked = state === STATE.walk ? cut(walked + SECOND) : 0;
      return walked > 1;
    },
    (state) => {
      count('jumps', [STATE.jump, STATE.inAir], state);
      if (state === STATE.grab) done.grabs += 1;
      return state !== STATE.grab && done.jumps > 0 && done.grabs > 0;
    },
    (state) => {
      const { lastAttack } = fight.tutorial;
      if (lastAttack === PUNCH) done.punches += 1;
      else if (lastAttack === KICK) done.kicks += 1;
      count('steps', [STATE.step], state);
      return state !== STATE.attack && done.punches > 0 && done.kicks > 0 && done.steps > 0;
    },
  ];
  return () => {
    const eva = arena.find(EVA01, -1);
    const { tutorial } = fight;
    if (!eva || !tutorial) return false;
    const number = highestBit(tutorial);
    const isDone = Boolean(LESSONS[number]?.(eva.state));
    tutorial.tasks = Object.entries(TASKS[number] ?? {}).filter(([, isOver]) => !isOver()).map(([name]) => name);
    return isDone;
  };
}

function highestBit(tutorial) {
  return [0, 1, 2, 3].findLast((bit) => tutorial.allows(bit)) ?? 0;
}

const WORDS = { and: 'and', or: 'or', L: '(', R: ')' };

/** What the words between `<event>` and `</event>` do. All other commands are dropped there. */
export const CONDITIONS = {
  ...Object.fromEntries(Object.entries(WORDS).map(([name, sign]) => [name, ({ runner }) => { runner.event.signs.push(sign); }])),
  ...Object.fromEntries(Object.entries(TESTS).map(([name, make]) => [name, ({ battle, runner }, args) => {
    runner.event.signs.push(make(battle, args));
  }])),
  '/event'({ battle, runner }) {
    const { kind, name, signs } = runner.event;
    runner.event = null;
    battle.events.push({ kind, name, test: join(signs), runner: null });
  },
};

/** One test out of all: `and` binds more tightly than `or`. The one written first is asked first, and the second only if it matters. */
export function join(signs) {
  let at = 0;
  const single = () => {
    const sign = signs[at];
    at += 1;
    if (sign === '(') {
      const inner = either();
      if (signs[at] !== ')') throw new BadArgument('a bracket is never closed');
      at += 1;
      return inner;
    }
    if (typeof sign !== 'function') throw new BadArgument('no condition');
    return sign;
  };
  const chain = (sign, next, both) => () => {
    let test = next();
    while (signs[at] === sign) {
      at += 1;
      test = both(test, next());
    }
    return test;
  };
  const all = chain('and', single, (one, other) => (dt) => one(dt) && other(dt));
  const either = chain('or', all, (one, other) => (dt) => one(dt) || other(dt));
  const test = either();
  if (at < signs.length) throw new BadArgument('more than one condition');
  return test;
}
