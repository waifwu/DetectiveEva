// Blows: who strikes whom in a step, what it costs, and what is seen and heard of it. How the one who is struck
// reacts is in its own class. Addresses are the original's, SLPM_665.74.
//
// A hit is `{ attacker, victim, result, blow, real, raw }`: `blow` is the size of the reaction that really plays,
// `raw` the points before a guard, `real` those that count.
//
// A class can have its own say in what is shown: `changeMark(mark)` and `changeHitSound(n)` of the attacker,
// `ownMark(mark)` of the victim (vt 0x38, 0x40, 0x3c).

import { HIT as SHAPE } from '../../formats/hits.mjs';
import { EFFECT_SET, filesOf } from '../figure.mjs';
import { turnFromDegrees } from '../matrix.mjs';
import { ATTACK_BITS, isOfFights } from './body.mjs';
import { cut } from './clock.mjs';
import { turnAlong } from './turns.mjs';

export const RESULT = { hit: 1, noPoints: 2, guarded: 3, ignored: 4 };

const FIRST_BODY = 0x10; // the shapes by which one is caught
const OBJECT = 3; // from this type up the sync rate counts
const EVA = 5;
const NORMAL = 1; // of `calc`
const RULE = { none: 1, countsHits: 2 }; // `damageRule` of the victim
const NO_WAY = turnFromDegrees([0, 0, 0, 1], -90, 0, 0); // what the original makes of a blow without force
const MARK = { byDamage: 432, middle: 433, strong: 434, guarded: 438 };

// Who strikes whom

/** Order 6300, once everybody stands: all shapes that strike now against all bodies (0x2f96b0). */
export function hitPass(arena) {
  const bodies = [...arena.fighters, ...arena.objects].filter(({ shapes }) => shapes);
  for (const one of bodies) {
    if (one.attackBits === 0) continue;
    for (const other of bodies) {
      if (other === one) continue;
      if (one.grabbing) reachFor(arena, one, other);
      else tryToStrike(arena, one, other);
    }
  }
  for (const effect of arena.effects) if (effect.shapes && effect.attackBits !== 0) strikeWithEffect(arena, effect, bodies);
}

/** A blow is felt once. Its shapes still touch in the next steps. */
function tryToStrike(arena, one, other) {
  const bits = one.attackBits & ~other.alreadyHitBits(one);
  if (bits === 0 || other.bodyBits === 0) return;
  const touch = arena.overlap(one, bits, other, other.bodyBits);
  if (touch) other.takeHit(one, touch[0].mask);
}

/** The first one in its hands that it can hold in the way that its clip is made for. */
function reachFor(arena, one, other) {
  if (one.held || one.holdType !== other.rec.caught) return;
  if (arena.overlap(one, one.attackBits, other, FIRST_BODY)) one.seize(other);
}

function strikeWithEffect(arena, effect, bodies) {
  for (const other of bodies) {
    if (other !== effect.owner && isOfFights(other.set)) tryToStrike(arena, effect, other);
  }
  const { place } = arena;
  if (effect.hitsMap && place?.walls && effect.shapes.touch(place.walls, ATTACK_BITS, SHAPE.wall)) effect.touchesMap();
}

// What it costs

/** One blow (0x30bb90). `mask`: the bits of the shapes that struck, 0 in a clip for two, which always lands. */
export function strike(victim, attacker, mask, guarded) {
  const attack = attacker.attackRecord();
  const hit = { attacker, victim, result: RESULT.ignored, blow: 0, real: 0, raw: 0 };
  if (mask !== 0) {
    if (victim.ignoresHit(attacker, attack, mask)) return hit;
    victim.remember(attacker, mask, stepsOf(attack.invincibleFrames, attacker.player));
  }
  hit.result = RESULT.noPoints;
  if (attack.calc !== NORMAL) return hit;
  Object.assign(hit, pointsOf(victim, attacker, attack, guarded));
  const { world } = victim;
  victim.loseHp(hit.real, attacker, guarded);
  victim.addSync(world.cmn(guarded ? 0x34 : 0x38), world.cmn(0));
  hit.result = guarded ? RESULT.guarded : RESULT.hit;
  return hit;
}

/** How long so many frames of the running clip last. In single floats, or an even number of steps gets one more. */
function stepsOf(frames, player) {
  const pace = player?.pace;
  return pace ? cut(cut(frames / Math.fround(pace / 60)) * Math.fround(1 / 60)) : frames;
}

function pointsOf(victim, attacker, attack, guarded) {
  switch (victim.rec.damageRule) {
    case RULE.none: return { raw: 0, real: 0 };
    case RULE.countsHits: return { raw: 1, real: guarded ? 0 : 1 };
    default: {
      const raw = attack.power + attack.extraPower * syncLevel(attacker);
      return { raw, real: guarded ? 1 : raw };
    }
  }
}

/** 0 to 3: how often the extra power of an attack counts. */
function syncLevel(attacker) {
  if (attacker.type < OBJECT) return 0;
  const rate = attacker.damageSync();
  const { cmn } = attacker.world;
  return [cmn(0x64), cmn(0x68), cmn(0x6c)].filter((least) => rate >= least).length;
}

// What is seen and heard of it

/** So that the first blow of a fight doesn't have to wait for its mark. */
export function loadMarks(assets) {
  for (const n of Object.values(MARK)) filesOf(assets, n, EFFECT_SET, 2);
}

/** The mark and the sound where the shapes have met (0x30bec0). `impulse`: which way the blow went. */
export function showHit(hit, impulse) {
  const { attacker, victim } = hit;
  const attack = attacker.attackRecord();
  const place = victim.world.touching ? meetingPoint(victim.world.touching) : victim.centre;
  const mark = attack.mark && markOf(hit, attack.mark);
  if (mark) showMark(victim.world, mark, place, impulse);
  const n = attack.sound && soundOf(hit, attack.sound);
  if (n) victim.world.audio?.effect?.({ n, volume: 1, at: [...place] });
}

function markOf({ attacker, victim, result, real }, n) {
  const first = attacker.changeMark?.(n) ?? n;
  const mark = victim.ownMark?.(first) ?? first;
  if (result === RESULT.guarded) return MARK.guarded;
  if (mark !== MARK.byDamage) return mark;
  const { cmn } = victim.world;
  if (real >= cmn(0x184)) return MARK.strong;
  return real >= cmn(0x180) ? MARK.middle : mark;
}

function soundOf({ attacker, victim, result }, n) {
  const sound = attacker.changeHitSound?.(n) ?? n;
  if (result !== RESULT.guarded) return sound;
  return victim.world.cmn(victim.type === EVA ? 0x168 : 0x16c);
}

/** An effect that plays once, turned to where the blow came from (0x2fe120). */
export function showMark(world, n, [x, y, z], way = null) {
  const mark = world.makeEffect(n, { once: true });
  mark.move({ x, y, z });
  if (way) mark.turnLike(way.some((part) => part !== 0) ? turnAlong(way.map((part) => -part)) : NO_WAY);
  mark.enqueue({ slot: 1 });
  return mark;
}

/**
 * Where two solids, `[of the attacker, of the victim]`, meet (0x297380). On a ball: its point towards the attacker's
 * middle. On a box: where the line from that middle to the box's own comes into it.
 */
export function meetingPoint([one, other]) {
  const way = one.at.map((part, i) => part - other.at[i]);
  const length = Math.hypot(...way);
  if (length === 0) return [...other.at];
  const back = way.map((part) => part / length);
  const distance = other.box ? outOf(other, back) : other.radius;
  return other.at.map((part, i) => part + back[i] * distance);
}

/** How far it is from the middle of a box to its side on that way. */
function outOf({ half, axes }, [x, y, z]) {
  return Math.min(...half.map((size, i) => size / Math.abs(x * axes[i * 3] + y * axes[i * 3 + 1] + z * axes[i * 3 + 2])));
}
