// How the pins and the hammer of the bowling get over the ground: they have a step of their own, in which they bump
// into each other and bounce off walls (0x33dee0). Addresses are the original's, SLPM_665.74.

import { HIT, Solids, castRay, gatherBalls, meet, nodesNear } from '../../formats/hits.mjs';
import { AIR_STATE } from './body.mjs';
import { cut } from './clock.mjs';

const HAMMER = 302;
const PIN = 303;
const SHAPES = HIT.wall | HIT.ground; // two sizes of the hammer: the greater one meets the pins
const MOVES = 0.1; // cm, and also m/s
const BACK = 3; // cm at a time, out of the one it runs into
const ASIDE = { step: 3, most: 10, free: 1, never: 0.1 };
const WALL = { step: 5, free: 1, never: 1e-5, turn: 0.2268928, tries: 27 };
const LOOK_FROM = 25; // above it, for the ground
const LIFT = 3;
const DOWN = [0, -1, 0];
const LOSS = 0.1; // of the speed towards each other
const LEAST_FALL = 0.1; // m/s
const FALL = 2;
const POWER = 4; // of a pin that the hammer hits. Each one that is hit by another pin has one less
const SOUND = { pin: 1013, knock: 1003 };

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const minus = (a, b) => a.map((part, i) => part - b[i]);
const along = (start, way, amount) => start.map((part, i) => part + way[i] * amount);
const flat = ([x, , z]) => Math.hypot(x, z);
const unit = (v) => {
  const length = Math.hypot(...v) || 1;
  return v.map((part) => part / length);
};

/** One of them, with its shapes where it stands now. */
class Entry {
  #hits;
  #at = null;
  #turn = null;
  #ball = null; // around all its shapes

  met = new Set(); // whom it has run into in this step

  constructor(one) {
    this.one = one;
    this.#hits = one.files?.hits?.data ?? { nodes: [], roots: [] };
    this.solids = new Solids(this.#hits, SHAPES);
  }

  get isHammer() { return this.one.n === HAMMER; }

  get velocity() { return this.one.velocity; }

  set velocity(velocity) { this.one.body.velocity = velocity; }

  /** The shapes follow its bones. */
  settle() {
    const { frames, position } = this.one;
    const { roots } = this.#hits;
    this.solids.place(frames);
    this.#ball = roots.length > 0 ? gatherBalls(roots, frames) : { center: position, radius: 0 };
    this.#at = [...position];
    this.#turn = this.one.turn;
  }

  /** The same if it was moved or turned since then. */
  catchUp() {
    const { position, turn } = this.one;
    if (turn.some((part, i) => part !== this.#turn[i])) this.settle();
    else this.goTo(position);
  }

  get at() { return this.#at; }

  /** Only the shapes. It comes itself at the end of its step. */
  goTo(place) {
    const [x, y, z] = minus(place, this.#at);
    if (x || y || z) this.solids.move(x, z, y);
    this.#ball = { ...this.#ball, center: along(this.#ball.center, [x, y, z], 1) };
    this.#at = [...place];
  }

  /** The first shape of a wall that it is in, as `[mine, theirs]`, or null. */
  touchWall({ hits, walls }) {
    const near = new Set(nodesNear(hits.roots, this.#ball));
    for (const wall of walls.list) {
      const mine = near.has(wall.node) && this.solids.list.find((solid) => (solid.mask & HIT.wall) !== 0 && meet(solid, wall));
      if (mine) return [mine, wall];
    }
    return null;
  }

  /**
   * All pairs of balls that are in each other: the two whose middles are nearest, and the last two that were found,
   * each as `[mine, theirs]`, or null (0x2959b0, 0x340700).
   */
  touch({ solids }) {
    let [nearest, last, least] = [null, null, Infinity];
    for (const mine of this.solids.list) for (const theirs of solids.list) {
      if (!meet(mine, theirs)) continue;
      last = [mine, theirs];
      const apart = Math.hypot(...minus(mine.at, theirs.at));
      if (apart < least) [nearest, least] = [last, apart];
    }
    return last && { nearest, last };
  }

  /** Whether it is in any of those, which may be hidden. */
  touchesAny(entries) {
    return entries.some((other) => other !== this && this.solids.touch(other.solids) !== null);
  }
}

export class BowlingStep {
  #arena;
  #entries;
  #moved = new Set(); // since the clips have placed the shapes. Nobody goes twice in a step

  /** `ones`: the pins in their order, and then the hammer. */
  constructor(arena, ones) {
    this.#arena = arena;
    this.#entries = ones.map((one) => new Entry(one));
    for (const { one } of this.#entries) one.mover = this;
  }

  /** Before each step of the fight: nobody has met anybody yet. */
  begin() {
    for (const { met } of this.#entries) met.clear();
  }

  remove(one) {
    this.#entries = this.#entries.filter((entry) => entry.one !== one);
  }

  /** In place of the step that all others take. */
  move(one) {
    const me = this.#entries.find((entry) => entry.one === one);
    if (!me) return;
    this.#placeShapes(one);
    const from = [one.position[0], one.want[1], one.position[2]];
    const to = [...one.want];
    const way = minus(to, from);
    let place = this.#passOthers(me, from, to, way);
    const { [1]: wanted } = place;
    place = this.#stand(me, place);
    const { at, hasMet } = this.#passWalls(me, place, [to[0], place[1], to[2]], way);
    one.setPosition(at.map(cut));
    // The ground only holds it up. So one that goes on falling wants to be ever lower, until it meets a wall
    if (!hasMet) one.want[1] = wanted;
    me.catchUp();
  }

  #placeShapes(one) {
    const isNewStep = this.#moved.size === 0 || this.#moved.has(one);
    if (isNewStep) this.#moved.clear();
    this.#moved.add(one);
    for (const entry of this.#entries) if (isNewStep) entry.settle(); else entry.catchUp();
  }

  // The others

  #passOthers(me, from, to, way) {
    const moves = Math.hypot(...way) > MOVES;
    let aside = [0, 0, 0];
    me.goTo(to);
    for (const other of this.#entries) {
      if (other === me || !other.one.collides.move) continue;
      const isStill = Math.hypot(...other.velocity) <= MOVES;
      if (!moves && !isStill) continue;
      const touch = me.touch(other);
      if (!touch) continue;
      if (moves) this.#runInto(me, other, { way: unit(way), isStill, touch });
      else if (other.one.air === AIR_STATE.ground) aside = minus(aside, this.#awayTo(other, from));
    }
    if (!moves && flat(aside) > MOVES) this.#goAside(me, unit(aside));
    return me.at;
  }

  #awayTo({ one: { position } }, from) {
    let way = [position[0] - from[0], 0, position[2] - from[2]];
    const { dice } = this.#arena;
    if (flat(way) === 0) way = [dice.next() * 2 ** -32, 0, dice.next() * 2 ** -32];
    return unit(way);
  }

  /** Back to where it doesn't touch the other one any more, unless that one has run into it from behind. */
  #runInto(me, other, { way, isStill, touch }) {
    const [mine, theirs] = touch.nearest;
    const isAhead = dot(way, unit(minus(theirs.at, mine.at))) > 0;
    const last = this.#stepBack(me, other, isAhead || isStill ? way.map((part) => -part) : way, mine.radius);
    if (me.met.has(other)) return;
    this.#bump(me, other, ...(last ?? touch.last));
    me.met.add(other);
    other.met.add(me);
  }

  /** Gives the last pair that touched on the way (0x33f430). */
  #stepBack(me, other, way, most) {
    const start = me.at;
    let pair = null;
    let last = null;
    for (let back = 0; back < most;) {
      back = Math.min(back + BACK, most);
      me.goTo(along(start, way, back));
      if (pair && !meet(...pair)) pair = null;
      pair ??= me.touch(other)?.last ?? null;
      if (!pair) return last;
      last = pair;
    }
    return last;
  }

  /** 0x33f0f0. */
  #goAside(me, way) {
    const start = me.at;
    let { step } = ASIDE;
    let isClosing = false;
    for (let far = step; ; far += step) {
      me.goTo(along(start, way, far));
      if (me.touchesAny(this.#entries)) {
        if (isClosing) step /= 2;
        if (isClosing ? step < ASIDE.never : far >= ASIDE.most) return;
        continue;
      }
      isClosing = true;
      far -= step;
      step /= 2;
      if (step < ASIDE.free) return;
    }
  }

  /** What two that bump into each other do to their speeds. `mine` and `theirs` are balls that touch (0x33f660). */
  #bump(me, other, mine, theirs) {
    const normal = unit(minus(theirs.at, mine.at));
    const [mass, otherMass] = [me.one.body.mass, other.one.body.mass];
    const [a, b] = [me, other].map(({ velocity }) => normal.map((part) => part * dot(velocity, normal)));
    let after = a.map((part, i) => (mass * part + otherMass * b[i] + LOSS * mass * (part - b[i])) / (mass + otherMass));
    let own = after.map((part, i) => part - LOSS * (a[i] - b[i]));
    if (me.isHammer) {
      after = this.#knock(me, other.one, own, after);
      own = [-own[0], 0, -own[2]];
    } else if (other.isHammer) {
      if (other.one.isThrown) topple(me.one, own);
    } else {
      if (other.one.power < 1) other.one.power = Math.max(me.one.power - 1, 0);
      topple(me.one, own);
      topple(other.one, after);
    }
    me.velocity = me.velocity.map((part, i) => part - a[i] + own[i]);
    other.velocity = other.velocity.map((part, i) => part - b[i] + after[i]);
  }

  /** The hammer runs into a pin. Gives what that one gets of its speed: nothing, if nobody has thrown the hammer. */
  #knock(hammer, pin, own, given) {
    if (!hammer.one.isThrown && !pin.down) {
      hammer.one.setPosition(along(hammer.at, given, 1));
      hammer.catchUp();
      pin.power = 0;
      this.#sound(SOUND.knock);
      return [0, 0, 0];
    }
    if (pin.power < 1 && !pin.down) {
      this.#sound(SOUND.pin);
      pin.power = POWER;
    } else {
      if (flat(own) > 1) this.#sound(SOUND.knock);
      pin.power = 0;
    }
    topple(pin, given);
    return given;
  }

  #sound(n) { this.#arena.audio?.effect?.({ n, volume: 1, at: null }); }

  // The ground

  /** Nobody stands on another one here. */
  #stand(me, [x, y, z]) {
    const { one } = me;
    if (one.air === AIR_STATE.hovering) return [x, y, z];
    const { place } = this.#arena;
    const below = place ? castRay(place.hits, [x, y + LOOK_FROM, z], DOWN, HIT.ground, place.frames) : null;
    const ground = Math.max(below === null ? 0 : y + LOOK_FROM - below, 0) + LIFT;
    if (one.n === PIN && one.down) one.liftTo(ground);
    const stands = y <= ground;
    const at = [x, stands ? ground : y, z];
    one.setPosition([x, y, z].map(cut)); // the dust of a hard landing rises from here, even under the ground (0x33e810)
    one.setAir(stands ? AIR_STATE.ground : AIR_STATE.falling);
    if (one.n === PIN && one.down) me.settle();
    me.goTo(at);
    return at;
  }

  // The walls

  /** Back along its way until it is free of a wall, and off with it. One that stands still looks for a place around it. */
  #passWalls(me, place, to, way) {
    const { walls } = this.#arena.place ?? {};
    if (!walls) return { at: place, hasMet: false };
    let moves = Math.hypot(...way) > MOVES;
    let distance = WALL.step;
    let bounced = null;
    let hasMet = false;
    for (let touch = this.#wallAt(me); touch; touch = this.#wallAt(me)) {
      hasMet = true;
      if (!moves) {
        this.#lookAround(me, to, distance, touch);
        break;
      }
      if (me.isHammer && flat(me.velocity) > 1) this.#sound(SOUND.knock);
      const back = unit(way);
      const length = flat(way);
      for (; ; distance += WALL.step) {
        me.goTo(along(to, back, -distance));
        if (!meet(...touch)) break;
        if (length > distance) continue;
        me.goTo(to);
        moves = false;
        break;
      }
      if (!touch[0].box && touch[1].box) bounced = touch;
    }
    if (moves && bounced) this.#bounce(me, ...bounced);
    return { at: me.at, hasMet };
  }

  #wallAt(me) { return me.touchWall(this.#arena.place); }

  /** On ever wider rings, and then nearer again. */
  #lookAround(me, to, from, first) {
    let { step } = WALL;
    let distance = from;
    let [angle, tries, isClosing, touch] = [0, 0, false, first];
    for (;;) {
      if (isClosing || tries >= WALL.tries) {
        tries = 0;
        distance += step;
      }
      me.goTo([to[0] + distance * Math.sin(angle), to[1], to[2] + distance * Math.cos(angle)]);
      if (touch && !meet(...touch)) touch = null;
      touch ??= this.#wallAt(me);
      if (!touch) {
        isClosing = true;
        distance -= step;
        step /= 2;
        if (step < WALL.free) return;
      } else if (isClosing) {
        step /= 2;
        if (step < WALL.never) return;
      } else {
        angle += WALL.turn;
        if (angle > Math.PI) angle -= 2 * Math.PI;
        tries += 1;
      }
    }
  }

  #bounce(me, ball, box) {
    const normal = sideOf(box, ball.at, me.velocity);
    if (!normal) return;
    const into = -dot(normal, me.velocity);
    me.velocity = along(me.velocity, normal, 2 * into);
  }
}

/** A pin begins to fall that way, if it hasn't fallen yet and has the power to (0x30f4a0). */
function topple(pin, velocity) {
  if (pin.down || pin.power === 0) return;
  if (Math.hypot(...velocity) >= LEAST_FALL) pin.topple(unit([velocity[0], 0, velocity[2]]).map((part) => part * FALL));
  else pin.power = 0;
}

/**
 * Which of the four upright sides of a box something with that speed has come through: of those that it goes against,
 * the one nearest to where the line from it to the middle of the box comes in (0x33fc20).
 */
function sideOf({ at, axes, half, scale }, from, velocity) {
  const sides = [0, 1, 2].map((i) => [axes[i * 3], axes[i * 3 + 1], axes[i * 3 + 2]]);
  const size = half.map((part, i) => part * scale[i]);
  const away = minus(from, at);
  const parts = sides.map((side) => dot(away, side));
  // From 0, its own place, to 1, the middle of the box
  const inside = Math.max(0, ...parts.map((part, i) => (Math.abs(part) > size[i] ? 1 - size[i] / Math.abs(part) : 0)));
  const point = parts.map((part) => part * (1 - inside));
  let [best, least] = [sides[0].map((part) => -part * scale[0]), Infinity];
  for (const [i, sign] of [[0, -1], [2, -1], [0, 1], [2, 1]]) {
    const normal = sides[i].map((part) => part * sign * scale[i]); // that is as long as the matrix makes it
    const off = Math.abs(point[i] * sign - size[i]);
    if (dot(normal, velocity) < 0 && off < least) [best, least] = [normal, off];
  }
  return best;
}
