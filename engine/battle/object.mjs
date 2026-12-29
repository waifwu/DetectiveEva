// Things in a fight, type 3 (0x2fed70), soft ones among them (0x308b00), and effects that strike for somebody
// (0x2fdbf0). Addresses are the original's, SLPM_665.74.

import { DEFAULT_ATTACK, DEFAULT_MOTION } from '../../formats/parameters.mjs';
import { Solids } from '../../formats/hits.mjs';
import { Character, DEFAULT_CLIP, EFFECT_SET, filesOf } from '../figure.mjs';
import { createMatrix, multiplyTurns, transform, turnOf } from '../matrix.mjs';
import { AIR_STATE, ATTACK_BITS, Bodied, MassPoint, pullTogether } from './body.mjs';
import { FightClips } from './clock.mjs';
import { showHit, strike } from './combat.mjs';
import { blowAlong, joined, turnAlong, turned, turnOfYaw, yawOf } from './turns.mjs';

const NO_POINTS = 2; // results of a blow
const IGNORED = 4;
const WALKS = 0x100; // the shapes that bump into others
const ALL_SHAPES = 0xffff;
const GRIP = 200; // the node of a thing that lies in the hand
const HANDS = [700, 701];
const THROW = 0.1;
const DEATH = { vanish: 0, breaks: 1, burns: 2 };
const PIECES = { speed: 0.5, drag: 0.2 };
const EMBERS = { least: 0.2, step: 0.01 };
const FLAG = { otherHand: 4, breaksOnWalls: 8, breaksOnGround: 0x10 };

const matrix = createMatrix();

/** How a thing ends (0x2ff4f0): it goes, breaks into an effect that stays, or burns and stays itself. */
class End {
  #owner;
  #kind;
  #fire = null;
  #color = 1;

  over;
  remove;

  constructor(owner) {
    this.#owner = owner;
    const { vanish, breakEffect } = owner.rec;
    this.#kind = vanish;
    this.over = vanish !== DEATH.burns;
    this.remove = this.over;
    if (vanish === DEATH.vanish || breakEffect === 0) return;
    this.#fire = owner.world.makeEffect(breakEffect);
    this.#follow();
    this.#fire.enqueue({ slot: 1 });
    if (vanish === DEATH.burns) this.#fire.enqueue({ slot: 2, loops: -1 });
    else this.#fire.flyOnFor(owner);
  }

  run() {
    if (this.#kind !== DEATH.burns) return;
    this.#follow();
    this.#color = Math.max(this.#color - EMBERS.step, EMBERS.least);
    this.#owner.brightness = this.#color;
  }

  #follow() {
    if (!this.#fire) return;
    const { centre: [x, y, z], turn } = this.#owner;
    this.#fire.move({ x, y, z });
    this.#fire.turnLike(turnOfYaw(yawOf(turn)));
  }
}

export class FightObject extends Bodied {
  #kept = null; // what it bumped into before somebody took it
  #throw = null; // `{ by, motion, attack, left }` from a throw to the first thing it hits

  /** 1, and less once it has burned. For the drawing. */
  brightness = 1;

  get slotCount() { return 2; }

  setUp() {
    super.setUp();
    this.player.add({ slot: DEFAULT_CLIP, loops: -1 });
    const { breakEffect } = this.rec;
    if (breakEffect !== 0) filesOf(this.world.assets, breakEffect, EFFECT_SET, 2); // so that they are here in time
  }

  // As an attacker it strikes with the record of who has thrown it

  /** Who has thrown it, as long as it can still hit somebody. */
  get thrower() { return this.#throw?.left > 0 ? this.#throw.by : null; }

  attackRecord() { return this.#throw?.attack ?? DEFAULT_ATTACK; }

  motionRecord() { return this.#throw?.motion ?? DEFAULT_MOTION; }

  onHitGiven() {}

  damageSync() { return 0; }

  addSync() {}

  /** A thing sounds in its own way, whoever throws it (0x2f87c0). */
  changeHitSound(n) { return this.rec.boundSe || n; }

  // Being hit, 0x2fefd0. Things don't reel, they only fly

  takeHit(attacker, mask) {
    const hit = strike(this, attacker, mask, false);
    if (hit.result === IGNORED || hit.result === NO_POINTS) return hit.result;
    const impulse = blowAlong(attacker.turn, attacker.attackRecord());
    if (!this.holder) this.shove(impulse, this.world.touching?.[0].at ?? attacker.position);
    showHit(hit, impulse);
    attacker.onHitGiven(hit);
    return hit.result;
  }

  die() {
    this.death = new End(this);
  }

  // In somebody's hands

  /** 0x2ff160. */
  getGrabbed(by) {
    showHit({ attacker: by, victim: this, result: 0, blow: 0, real: 0, raw: 0 }, blowAlong(by.turn, by.attackRecord()));
    this.#kept = { ...this.collides };
    if (this.collides.map && this.collides.move) this.#join(by);
    Object.assign(this.collides, { map: false, move: false, height: false });
    this.throwForce = [0, 0, 0];
    return true;
  }

  /** Put down, or thrown if it was given a force (0x2ff320). */
  letGo() {
    Object.assign(this.collides, this.#kept);
    this.holder.hull?.part(this.hull);
    this.holder.shapes?.part(this.shapes);
    this.flyer = false;
    if (!(Math.hypot(...this.throwForce) > THROW)) return;
    this.shove(this.throwForce, null);
    const by = this.holder;
    this.#throw = { by, motion: by.motionRecord(), attack: by.attackRecord(), left: 1 };
  }

  limitHolder() {}

  /** Who hits it now hits its holder too, and it is in the way when the holder walks. */
  #join(by) {
    if (this.hull) by.hull?.join(this.hull, this.frames);
    by.shapes?.join(this.shapes, this.frames);
  }

  /** Its grip lies in the hand of the one who holds it (0x2ffc80), and that is where it was when he stood like `turn`. */
  followHolder(turn = this.holder.turn) {
    const { skeleton } = this.holder;
    const now = skeleton.rotation;
    skeleton.rotation = turn;
    const hand = this.holder.nodeMatrix(createMatrix(), HANDS[this.rec.flags & FLAG.otherHand ? 1 : 0]);
    skeleton.rotation = now;
    if (!hand) return;
    const grip = this.nodeMatrix(matrix, GRIP);
    if (!grip) {
      this.setPosition([hand[12], hand[13], hand[14]]);
      this.setTurn([0, 0, 0, 1]);
      return;
    }
    const [x, y, z, w] = turnOf([0, 0, 0, 1], grip);
    const change = multiplyTurns([0, 0, 0, 1], turnOf([0, 0, 0, 1], hand), [-x, -y, -z, w]);
    const mine = multiplyTurns([0, 0, 0, 1], change, this.turn);
    const length = Math.hypot(...mine);
    this.setTurn(mine.map((part) => part / length));
    this.nodeMatrix(matrix, GRIP);
    this.setPosition(this.position.map((part, i) => part + hand[12 + i] - matrix[12 + i]));
  }

  onRemoved(other) {
    super.onRemoved(other);
    if (this.#throw?.by === other) this.#throw.by = null;
  }

  // What a thrown thing hits

  /** Somebody else than the thrower feels it, and the thing itself does too (0x2ff680). */
  hitOther(other) {
    if (!this.#throw?.left || other === this.#throw.by) return;
    other.takeHit(this, WALKS);
    this.#useUp();
    this.takeHit(this, WALKS);
  }

  /** 0x2ff460. */
  touchesWall(touch) {
    if (!this.thrower) return false;
    this.world.touching = touch;
    this.#useUp();
    if (this.rec.flags & FLAG.breaksOnWalls) this.takeHit(this, WALKS);
    else this.#knock();
    return false;
  }

  /** The throw is over (0x2ff620). The thing keeps the attack of it. */
  #useUp() {
    if (this.#throw?.left > 0) this.#throw.left -= 1;
    if (this.#throw?.left === 0) this.#throw.by = null;
  }

  /** The sound that it makes on hard ground (0x2ffc20). */
  #knock() {
    const { boundSe } = this.rec;
    if (boundSe > 0) this.world.audio?.effect?.({ n: boundSe, volume: 1, at: [...this.centre] });
  }

  // For the soft ones

  landHard() {
    this.raiseDust(this.centre[1]);
    this.#knock();
  }

  /** A thrown one that breaks on the ground (0x308f00). Nobody has touched it, so the mark is at its own middle. */
  breakOnGround() {
    if (!(this.rec.flags & FLAG.breaksOnGround) || !this.thrower) return;
    this.world.touching = null;
    this.takeHit(this, WALKS);
    this.#useUp();
  }

  endThrow() { this.#useUp(); }

  get flies() { return this.#throw?.left > 0; }
}

const CORNER = { mass: 1 / 8, drag: 0.2, most: 15 }; // the part of the weight, kg/s, and m/s by one push
const SHARE = { even: 0.01875, along: 0.0125, away: 0.2 };
const SLOW = 0.4; // m/s. A thrown thing that has become so slow does no harm any more
const HALF_ROUND = [1, 0, 0, 0]; // about x
const SINKS = 10; // cm that its lowest corner may lie under the ground of the place
const GROUND_GAP = 1;
const WALL_BOUNCE = 0.7;

function sum(points, key, wanted) {
  const total = [0, 0, 0];
  points.forEach((point, i) => {
    if (wanted(i)) for (let k = 0; k < 3; k += 1) total[k] += point[key][k];
  });
  return total;
}
const minus = (a, b) => a.map((part, i) => part - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v) => {
  const length = Math.hypot(...v) || 1;
  return v.map((part) => part / length);
};

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The turn with these for x, y and z, which can be shorter than 1 (0x27dde0). */
function turnOfAxes(...axes) {
  const [xx, yy, zz] = axes.map((axis, i) => axis[i]);
  const all = xx + yy + zz;
  if (all > 0) {
    const root = Math.sqrt(all + 1);
    const [x, y, z] = axes;
    return [...[y[2] - z[1], z[0] - x[2], x[1] - y[0]].map((part) => part / (2 * root)), root / 2];
  }
  const i = xx > yy && xx > zz ? 0 : yy >= xx && yy > zz ? 1 : 2;
  const [j, k] = [(i + 1) % 3, (i + 2) % 3];
  const root = Math.sqrt(axes[i][i] - axes[j][j] - axes[k][k] + 1);
  const turn = [0, 0, 0, (axes[j][k] - axes[k][j]) / (2 * root)];
  turn[i] = root / 2;
  turn[j] = (axes[i][j] + axes[j][i]) / (2 * root);
  turn[k] = (axes[i][k] + axes[k][i]) / (2 * root);
  return turn;
}

/**
 * How a box lies (0x309230). While it is bent, `up` and `ahead` are not square to each other, and then it matters that
 * the program takes two of the axes the wrong way round and turns the box back afterwards.
 */
export function turnOfBox(up, ahead) {
  const side = cross(ahead, up);
  return unit(joined(turnOfAxes(side, cross(ahead, side), ahead), HALF_ROUND));
}

/** A box of eight mass points with springs between all of them (0x30a230, 0x308f00). */
export class SoftObject extends FightObject {
  #points = [];
  #corners = [];
  #springs = [];
  #last = [0, 0, 0];
  #quiet = 0; // steps until it sounds again
  #middle = [0, 0, 0]; // of the box, from its position

  standsOnPersons = true;

  setUp() {
    super.setUp();
    this.setAir(AIR_STATE.hovering); // its corners fall, not the whole
    const half = this.halfSizes();
    const most = 4 * Math.min(...half);
    const [x, y, z] = half.map((part) => Math.min(part, most));
    this.#corners = Array.from({ length: 8 }, (_, i) => [i & 2 ? x : -x, i & 4 ? 2 * y : 0, i & 1 ? z : -z]);
    const mass = this.rec.weight * CORNER.mass;
    const { air, friction } = this.body;
    this.#points = this.#corners.map((at) => Object.assign(
      new MassPoint({ mass, radius: Math.hypot(x, y, z) / 200, friction, air }), { at: [...at], drag: CORNER.drag },
    ));
    this.#middle = [0, y, 0];
    this.#tie();
    this.#gather();
  }

  /** The ground is looked for from the middle of the box. */
  get foot() { return transform([0, 0, 0], this.base(), ...this.#middle); }

  /** 0x309c60. */
  get centre() {
    const [x, , z] = this.position;
    return [x, Math.min(...this.#points.map(({ at }) => at[1])), z];
  }

  /** Of its first box (0x30a610). */
  halfSizes() {
    return this.files.hits.data?.nodes.flatMap(({ shapes }) => shapes)[0]?.half ?? [1, 1, 1];
  }

  /** The diagonals through the box are springs of their own. */
  #tie() {
    const { springK, springDamp, shearK, shearDamp } = this.rec;
    this.#corners.forEach((a, i) => this.#corners.slice(i + 1).forEach((b, k) => {
      const through = a.every((part, axis) => part !== b[axis]);
      this.#springs.push({
        a: i, b: i + 1 + k, rest: Math.hypot(...minus(a, b)) / 100,
        strength: through ? springK : shearK, damping: through ? springDamp : shearDamp,
      });
    }));
  }

  /** The points come to where the box is, and rest (0x30a120). */
  #gather() {
    const base = this.base();
    this.#points.forEach((point, i) => {
      transform(point.at, base, ...this.#corners[i]);
      point.velocity.fill(0);
    });
    this.#last = [...this.position];
  }

  move(place) {
    super.move(place);
    this.#gather();
    return true;
  }

  setTurn(turn) {
    super.setTurn(turn);
    this.#gather();
  }

  rotate(angles) {
    super.rotate(angles);
    this.#gather();
    return true;
  }

  letGo() {
    super.letGo();
    this.#gather();
  }

  drop(steps) {
    if (this.holder) return;
    for (let i = 0; i < steps; i += 1) {
      for (const spring of this.#springs) pullTogether(this.#points[spring.a], this.#points[spring.b], spring);
      for (const point of this.#points) {
        point.step();
        for (let k = 0; k < 3; k += 1) point.at[k] += point.moved[k];
        point.moved.fill(0);
      }
    }
  }

  /** 0x308f00. */
  update(dt) {
    if (!this.holder) {
      const pushed = minus(this.position, this.#last);
      for (const point of this.#points) point.at = point.at.map((part, i) => part + pushed[i]);
    }
    super.update(dt);
    if (this.holder) return;
    const [loud, hard] = this.#land();
    if (this.#quiet !== 0) this.#quiet -= dt;
    else if (loud) {
      this.landHard();
      this.#quiet = this.world.cmn(0x1b4);
    }
    if (hard) this.breakOnGround();
    this.#shape();
    if (!this.flies) return;
    const speed = Math.hypot(...this.#points[7].velocity);
    if (speed !== 0 && speed < SLOW) this.endThrow();
  }

  /** Each corner on its own. Whether one of them was loud, and whether one was hard enough to break it. */
  #land() {
    let fastest = 0;
    for (const point of this.#points) {
      if (point.at[1] < this.ground) {
        point.at[1] = this.ground;
        if (!point.contact) {
          point.bounce();
          fastest = Math.max(fastest, Math.hypot(...point.velocity));
        }
      }
      point.contact = point.at[1] < this.ground + GROUND_GAP;
    }
    return [fastest >= this.world.cmn(0x1b0), fastest >= this.world.cmn(0x1ac)];
  }

  /** The box goes where its corners are (0x30a640, 0x308f00). */
  #shape() {
    const points = this.#points;
    const bottom = sum(points, 'at', (i) => i < 4);
    const up = unit(minus(sum(points, 'at', (i) => i >= 4), bottom));
    const ahead = unit(minus(sum(points, 'at', (i) => i % 2 === 0), sum(points, 'at', (i) => i % 2 === 1)));
    this.skeleton.rotation = turnOfBox(up, ahead);
    const place = bottom.map((part) => part / 4);
    const lowest = Math.min(...this.#corners.map((corner) => turned(this.turn, corner)[1]));
    const deep = Math.max(this.ground - place[1] - lowest, 0);
    const lift = this.standsOn ? deep : deep - SINKS;
    if (lift > 0) {
      place[1] += lift;
      if (this.standsOn) this.hitOther(this.standsOn);
    }
    this.want = place;
    this.#last = [...place];
  }

  /** 0x309ce0. */
  shove(impulse, at) {
    if (!at) {
      for (const point of this.#points) push(point, impulse.map((part) => part * SHARE.even));
      return;
    }
    const strength = Math.hypot(...impulse) * SHARE.away;
    const ways = this.#points.map((point) => minus(point.at, at));
    const lengths = ways.map((way) => Math.hypot(...way));
    const most = Math.max(...lengths);
    const all = 8 * most - lengths.reduce((total, length) => total + length, 0);
    this.#points.forEach((point, i) => {
      const away = turned(turnAlong(ways[i]), [0, 0, all > 0 ? (strength * (most - lengths[i])) / all : 0]);
      push(point, away.map((part, k) => part + impulse[k] * SHARE.along));
    });
  }

  get bumpSpeed() {
    return sum(this.#points, 'velocity', () => true).map((part) => part / this.#points.length);
  }

  // What it bumps into

  /** Bounces off a wall (0x309730). */
  touchesWall(touch) {
    const normal = normalOf(touch[1], this.foot);
    for (const point of this.#points) {
      const along = dot(point.velocity, normal);
      if (along > 0) continue;
      point.velocity = point.velocity.map((part, i) => (part - 2 * along * normal[i]) * this.rec.bounce * WALL_BOUNCE);
    }
    return super.touchesWall(touch);
  }

  /** Two bodies that bump into each other, by their weights. Only the one that comes along looks at it (0x3095c0). */
  touchesCharacter(other, touch) {
    if (!this.hull.list.includes(touch[0])) return false;
    const normal = normalOf(touch[1], this.foot);
    const [mine, others] = [dot(this.bumpSpeed, normal), dot(other.bumpSpeed, normal)];
    const [a, b] = [this.rec, other.rec];
    const change = ((1 + a.bounce * b.bounce) * (mine - others)) / (a.weight + b.weight);
    const [mineAfter, othersAfter] = [mine - b.weight * change, others + a.weight * change];
    if (othersAfter - mineAfter > 0) return false;
    this.bounceOff(normal, mineAfter);
    other.bounceOff(normal, othersAfter);
    this.world.touching = touch;
    this.hitOther(other);
    return false;
  }

  /** From now on all corners go with `speed` along the normal (0x309870). */
  bounceOff(normal, speed) {
    for (const point of this.#points) {
      const along = dot(point.velocity, normal);
      point.velocity = point.velocity.map((part, i) => part + (speed - along) * normal[i]);
    }
  }
}

function push(point, impulse) {
  const speed = Math.hypot(...impulse) / point.mass;
  const part = speed > CORNER.most ? CORNER.most / speed : 1;
  point.push(impulse.map((one) => one * part));
}

/** Which way the side of a solid looks that the line from `from` to its middle comes through (0x2ff740). */
export function normalOf({ box, at, axes, half }, from) {
  const way = minus(from, at);
  if (!box) return unit(way);
  const sides = [0, 1, 2].map((i) => {
    const axis = [axes[i * 3], axes[i * 3 + 1], axes[i * 3 + 2]];
    const along = dot(way, axis);
    return { axis, sign: along < 0 ? -1 : 1, share: Math.abs(along) / half[i], left: half[i] - Math.abs(along) };
  });
  const isOutside = sides.some(({ share }) => share > 1);
  const { axis, sign } = sides.reduce((best, side) => (
    (isOutside ? side.share > best.share : side.left < best.left) ? side : best));
  return axis.map((part) => part * sign);
}

/** An effect. With shapes it strikes for the one who made it, with the attack of that moment (0x2fde80). */
export class FightEffect extends Character {
  #owner;
  #motion;
  #flight = null; // `{ body, ground }`
  #stood = null; // `{ position, rotation }` when its shapes were placed the last time

  attackBits = 0;
  shapes = null;
  side = 0;
  leavesAtEnd = false; // it goes once its clip is over (+0xe4). One that is made with `once` does so anyway

  constructor(world, options) {
    super(world, options);
    const { owner = null } = options;
    this.#owner = owner;
    this.#motion = owner?.motionRecord?.() ?? null;
    this.side = owner?.side ?? 0;
    this.files.hits = world.assets.hits(this.n);
  }

  get owner() { return this.#owner; }

  setUp() {
    super.setUp();
    const hits = this.files.hits.data;
    if (hits?.nodes.length) this.shapes = new Solids(hits, ALL_SHAPES);
  }

  createPlayer(sequence) {
    return new FightClips(sequence, {
      seconds: (slot) => Math.max(0, ...(this.clipFiles(slot).clip.data ?? []).map(({ duration }) => duration)),
      begin: (slot, blend) => this.skeleton.begin(this.clipFiles(slot).clip.data, blend),
      show: (frame, mode) => this.skeleton.show(frame, mode),
      glide() {},
      fileOf: (slot) => this.fileOf(slot),
    });
  }

  /** As that of a fighter: `over` is true once nothing comes after it. */
  get clip() {
    const { player } = this;
    return { slot: player?.running?.slot ?? 0, frame: player?.time ?? 0, speed: player?.pace ?? 0, over: !player?.current };
  }

  /**
   * If its clip or its owner moves or turns it, its shapes follow a step later: before the blows only the frames of the
   * shapes are brought up to date, not the one that they hang on (0x295790).
   */
  placeShapes() {
    if (!this.shapes) return;
    const { skeleton } = this;
    const { position, rotation } = skeleton;
    Object.assign(skeleton, this.#stood);
    this.shapes.place(this.frames);
    Object.assign(skeleton, { position, rotation });
    this.#stood = { position: [...position], rotation: [...rotation] };
  }

  /** The waves of the fork and of the sound angel grow (0x2f6670). */
  sizeShape(id, radius) { this.shapes?.resize(id, radius); }

  /** The pieces of a broken thing go on with half its speed until they lie on the ground of the place (0x2fd490). */
  flyOnFor({ body: old, bumpSpeed: [x, , z], position, world }) {
    const body = Object.assign(old.copy(), { velocity: [x * PIECES.speed, 0, z * PIECES.speed], moved: [0, 0, 0], drag: PIECES.drag });
    body.pull(true);
    this.#flight = { body, ground: world.place?.ground(...position) ?? 0 };
  }

  /** 0x2fd670. */
  think(dt) {
    super.think(dt);
    if (this.leavesAtEnd && this.player && !this.player.current && !this.requests.length) this.gone = true;
    if (!this.#flight) return;
    const { body, ground } = this.#flight;
    const [x, y, z] = this.position.map((part, i) => part + body.moved[i]);
    body.moved = [0, 0, 0];
    this.move({ x, y: Math.max(y, ground), z });
    if (y <= ground) this.#flight = null;
  }

  drop(steps) {
    for (let i = 0; i < steps; i += 1) this.#flight?.body.step();
  }

  attackRecord() { return this.#motion?.attacks.get(0) ?? DEFAULT_ATTACK; }

  motionRecord() { return this.#motion ?? DEFAULT_MOTION; }

  damageSync() { return this.#owner?.damageSync?.() ?? 0; }

  onHitGiven(hit) { this.#owner?.onHitGiven?.(hit); }

  onRemoved(other) {
    if (this.#owner === other) this.#owner = null;
  }

  heed(event, frame) {
    if (event.type === 'flags') this.#switchShapes(event);
    else super.heed(event, frame);
  }

  #switchShapes({ on, bits }) {
    if (on !== 0) this.attackBits |= bits & ATTACK_BITS;
    else this.attackBits &= ~(bits & ATTACK_BITS);
  }
}
