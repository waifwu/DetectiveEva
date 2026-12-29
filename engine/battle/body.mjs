// The body of everything that takes part in a fight, types 3 and up: a mass point, the ground under it, others and
// walls around it, and the shapes that hit and can be hit (0x30b4f0, 0x2f9b10). Addresses are the original's, SLPM_665.74.

import { HIT, Solids, castRay } from '../../formats/hits.mjs';
import { startParticles, stepParticles } from '../../formats/particles.mjs';
import { Character, MOVES } from '../figure.mjs';
import { createMatrix } from '../matrix.mjs';
import { FightClips, cut } from './clock.mjs';
import { upright, yawOf } from './turns.mjs';

/** Seconds in a step of the mass points. In slow motion there are fewer steps (0x279af0). */
export const STEP = 1 / 60;
const GRAVITY = -9.80665;
const CM = 100;
const REST = 0.01; // m/s. Slower ones on the ground stick
const RESTITUTION = 0.5; // 0x2791b0
const AIR = { density: 1.2, viscosity: 1.8e-5 };

const GROUND_GAP = 1;
const STAND = 2;
const FEET = [800, 801, 802, 803];
const DUST = { particle: 4, life: 30 };
const QUIET = 60;
const HOVER = { step: 10, part: 0.1 };
const MOST_MEMORIES = 20;
const ALL_SHAPES = 0xffff;
export const ATTACK_BITS = 0xf00f;
const BODY_BITS = 0xf0;
const FIRST_BODY_BITS = 0x10;
const IN_SPACE = 1; // flag of a sound
const DOWN = [0, -1, 0];
const SLOTS_OF_CUTSCENES = 200; // 0x2ead70

/** The clip sets from 10 on belong to cutscenes. */
export const isOfFights = (set) => set < 10;

export const AIR_STATE = { ground: 0, falling: 1, hovering: 2 };

/** Events of clips that only fights have, by number: a name and its values. */
const EVENTS = {
  6: ['gravity', 'on'],
  7: ['chain', 'need:f', 'idleFrame:f'],
  8: ['attack', 'id'],
  11: ['fall', 'bounces', 'keys:f'],
  12: ['hover', 'on'],
  13: ['release', 'force:f', 'yaw:f', 'pitch:f'],
  14: ['invincible', 'on'],
  22: ['strikeHeld', 'id'],
  23: ['superArmor', 'on'],
  25: ['grounded', 'on'],
};

/** `keys` takes all values that are left. */
function readEvent({ number, words }) {
  const [type, ...fields] = EVENTS[number] ?? [];
  if (!type) return null;
  const view = new DataView(new Uint32Array(words).buffer);
  const event = { type };
  fields.forEach((field, i) => {
    const [name, float] = field.split(':');
    const read = (at) => (float ? view.getFloat32(at * 4, true) : view.getInt32(at * 4, true));
    event[name] = name === 'keys' ? words.slice(i).map((_, k) => read(i + k)) : read(i);
  });
  return event;
}

/** A mass point in kg, m/s and N (0x279230). */
export class MassPoint {
  velocity = [0, 0, 0];
  moved = [0, 0, 0]; // cm, until somebody takes it
  force = [0, 0, 0]; // for the next step
  weight = 0;
  drag = 0; // kg/s
  contact = false; // on the ground, which holds it and rubs
  fixed = false;
  airDrag = true;

  constructor({ mass, radius = 0.5, friction = { still: 0, sliding: 0 }, air = AIR }) {
    this.mass = mass;
    this.radius = radius; // m, for the air
    this.friction = friction;
    this.air = air;
    this.pull(true);
  }

  copy() {
    const copy = Object.assign(new MassPoint(this), this);
    for (const key of ['velocity', 'moved', 'force']) copy[key] = [...this[key]];
    return copy;
  }

  /** Switches gravity (0x278f70). */
  pull(on) {
    const weight = on ? this.mass * GRAVITY : 0;
    this.force[1] += weight - this.weight;
    this.weight = weight;
  }

  /** N s, all in the next step (0x278ff0). */
  push(impulse) {
    for (let i = 0; i < 3; i += 1) this.force[i] += impulse[i] / STEP;
  }

  step() {
    const { velocity, force, moved, mass } = this;
    const speed = Math.hypot(...velocity);
    if (this.airDrag && speed > 0) this.#slow(this.#airDrag(speed) * STEP);
    if (this.drag !== 0) this.#slow(this.drag);
    if (this.contact) this.#rub(speed);
    if (!this.fixed) {
      for (let i = 0; i < 3; i += 1) {
        velocity[i] += (force[i] * STEP) / mass;
        moved[i] += velocity[i] * STEP * CM;
      }
    }
    this.force = [0, this.weight, 0];
  }

  /** Mirrored at the ground, at half the speed (0x279050). */
  bounce() {
    const { velocity } = this;
    velocity[1] = -velocity[1];
    for (let i = 0; i < 3; i += 1) velocity[i] *= RESTITUTION;
  }

  #slow(factor) {
    for (let i = 0; i < 3; i += 1) this.force[i] -= this.velocity[i] * factor;
  }

  #airDrag(speed) {
    const { radius, air: { density, viscosity } } = this;
    return (Math.PI / 4) * radius * radius * density * speed + (6 * Math.PI * viscosity * radius) / density;
  }

  #rub(speed) {
    const { velocity, force, friction, mass } = this;
    const load = Math.abs(force[1]);
    if (force[1] < 0) force[1] = 0;
    if (speed < REST) {
      if (Math.hypot(...force) >= friction.still * load) return;
      force.fill(0);
      velocity.fill(0);
      return;
    }
    const along = Math.hypot(velocity[0], velocity[2]);
    if (!(along > 0)) return;
    const brake = Math.min(friction.sliding * load, (along * mass) / STEP) / along;
    force[0] -= velocity[0] * brake;
    force[2] -= velocity[2] * brake;
  }
}

/** A spring between two mass points that know where they are: `at` in cm, `rest` in m (0x279650). */
export function pullTogether(a, b, { rest, strength, damping }) {
  for (let i = 0; i < 3; i += 1) along[i] = b.at[i] - a.at[i];
  const length = Math.hypot(along[0], along[1], along[2]);
  if (!(length > 0)) return;
  let speed = 0;
  for (let i = 0; i < 3; i += 1) {
    along[i] /= length;
    speed += along[i] * (a.velocity[i] - b.velocity[i]);
  }
  const force = strength * (length / CM - rest) - damping * speed;
  for (let i = 0; i < 3; i += 1) {
    a.force[i] += along[i] * force;
    b.force[i] -= along[i] * force;
  }
}
const along = [0, 0, 0]; // a soft thing has 28 springs, so they make no garbage

/**
 * What fighters and objects have in common. `World` calls the same steps as for any `Character`, and
 * some are of fights only: `afterPhysics`, `takeHit`. The names are those of specs/names.md.
 */
export class Bodied extends Character {
  #from = null; // where it stood, while it takes its step
  #puffs = [];

  side = 0; // 0 none, 1 friend, 2 enemy
  words; // of `<chrmake>`

  rec = null; // its line in the table of characters. Those with the same number share it
  holdDistance = 0;
  hpFraction = 0; // less than a point
  body = null;
  shapes = null; // everything of it that hits or can be hit

  /** Where it wants to stand after this step. Clips, minds and the mass point move this one. */
  want = [0, 0, 0];
  throwForce = [0, 0, 0];

  air = AIR_STATE.ground;
  fallPhase = 0; // even: going up, odd: coming down
  bounces = 0;
  phaseFresh = false;
  flyer = false;
  flyerDown = 0;
  hoverHeight = Infinity;
  hoverStep = HOVER.step;
  ground = 0; // the height it stands at
  standsOn = null;
  standsOnPersons = false; // +0x210: on everybody of a type below 4, and on nobody else
  standsOnNobody = false; // +0x214
  mover = null; // `move(body)` in place of the common step over the ground (+0x240). The bowling has one

  holder = null;
  grabbing = false;
  attackBits = 0; // which shapes strike now
  bodyBits = FIRST_BODY_BITS; // which can be hit
  hitMemory = []; // blows that it doesn't feel again: `{ attacker, mask, left }`

  invincible = false;
  noDamageFlag = false;
  /** Not there for minds and for the lock (+0xb6). `hidden` is the set of its meshes that aren't drawn. */
  away = false;
  inWater = false;
  signal = 0;
  eventFrame = 0;
  dust = 0;
  quietLandings = QUIET;
  death = null; // `{ over, remove, run(dt) }` from the moment that it has no points left

  constructor(world, options) {
    super(world, options);
    this.side = options.side ?? 0;
    this.words = options.words ?? new Set();
    this.want = [...this.position];
  }

  // What it is

  /** How many slots for clips it has (vt 0x44). */
  get slotCount() { return 120; }

  get slots() { return isOfFights(this.set) ? this.slotCount : SLOTS_OF_CUTSCENES; }

  /** All its clips have to be there, because a request looks whether there is one. */
  get loading() {
    if (super.loading || this.world.loadingTables) return true;
    if (this.player) return false;
    let isWaiting = false;
    for (let slot = 1; slot < this.slots; slot += 1) if (!this.isHere(slot)) isWaiting = true; // asks for all at once
    return isWaiting;
  }

  hasClip(slot) { return this.clipFiles(slot).clip.data !== null; }

  get hp() { return this.rec?.hp ?? 0; }

  set hp(points) { this.rec.hp = Math.min(Math.max(Math.trunc(points), 0), this.rec.hpMax); }

  get hpMax() { return this.rec?.hpMax ?? 0; }

  get yaw() { return yawOf(this.turn); }

  get velocity() { return this.body.velocity; }

  /** The clip that runs: `over` is true once nothing comes after it. */
  get clip() {
    const { player } = this;
    return { slot: player?.running?.slot ?? 0, frame: player?.time ?? 0, speed: player?.pace ?? 0, over: !player?.current };
  }

  /** Where effects and sounds of it are (vt 0xb8). */
  get centre() { return this.position; }

  get fixed() { return this.body?.fixed ?? super.fixed; }

  get airborne() { return this.air !== AIR_STATE.ground; }

  get wades() { return this.player !== null && super.wades; }

  // Setting up

  createPlayer(sequence) {
    return new FightClips(sequence, {
      seconds: (slot) => Math.max(0, ...(this.clipFiles(slot).clip.data ?? []).map(({ duration }) => duration)),
      begin: (slot, blend) => this.skeleton.begin(this.clipFiles(slot).clip.data, blend),
      show: (frame, mode) => this.#wanting(() => this.skeleton.show(frame, mode)),
      glide: (frames) => this.#wanting(() => this.skeleton.glide(frames)),
      fileOf: (slot) => this.fileOf(slot),
    });
  }

  /** The way of the clips only changes what it wants. It gets there with its step over the ground (0x30af40). */
  #wanting(show) {
    const { skeleton } = this;
    const before = skeleton.position;
    show();
    if (skeleton.position === before) return;
    for (let i = 0; i < 3; i += 1) this.want[i] = cut(this.want[i] + skeleton.position[i] - before[i]);
    skeleton.position = before;
  }

  /** Once all files are there (0x30af40, 0x30b100). */
  setUp() {
    this.rec ??= this.world.recordOf(this.n);
    const { rec } = this;
    this.holdDistance = rec.holdDistance;
    this.body ??= new MassPoint({
      mass: rec.weight > 0 ? rec.weight : 1,
      radius: rec.dragRadius / CM,
      friction: { still: rec.staticFriction, sliding: rec.slidingFriction },
      air: this.world.place?.air,
    });
    this.body.fixed = !(rec.weight > 0);
    this.body.contact = true;
    this.shapes = new Solids(this.files.hits?.data ?? { nodes: [] }, ALL_SHAPES);
    this.flyer = rec.flying;
    if (this.flyer) this.setAir(AIR_STATE.hovering);
  }

  // Being put somewhere

  move(place) {
    super.move(place);
    this.want = [...this.position];
    this.hull?.place(this.frames);
    this.placeShapes();
    return true;
  }

  setPosition([x, y, z]) { this.move({ x, y, z }); }

  setTurn(turn) { this.skeleton.rotation = [...turn]; }

  standUpright() { this.skeleton.rotation = upright(this.turn); }

  /** Between the clips and the ground: a node of the place carries it along. */
  followLink() {
    super.followLink();
    if (this.link) this.want = [...this.position];
  }

  // The steps of one frame

  /** Order 5100. */
  think(dt) {
    if (this.player) this.update(dt);
  }

  /** What all bodies do first (0x30b4f0). */
  update(dt) {
    for (const entry of this.hitMemory) entry.left -= dt;
    this.hitMemory = this.hitMemory.filter(({ left }) => left > 0);
    if (this.fallPhase !== 0) this.#watchFall();
    if (this.flyer && !this.holder) this.#hover();
    while (this.dust >= 1) {
      this.#puff();
      this.dust -= 1;
    }
    if (this.quietLandings > 0) this.quietLandings -= dt;
    if (this.death) {
      if (!this.death.over) this.death.run(dt);
      if (this.death.remove) this.gone = true;
    }
  }

  #watchFall() {
    if (this.phaseFresh) this.phaseFresh = false;
    else if (this.fallPhase % 2 === 1 && this.velocity[1] < 0) this.timeFall();
  }

  #hover() {
    if (this.air === AIR_STATE.ground && this.flyerDown === 0) this.setAir(AIR_STATE.hovering);
    if (this.air === AIR_STATE.hovering && this.flyerDown === 0 && this.hoverHeight !== Infinity) {
      this.want[1] += Math.min((this.hoverHeight - this.position[1]) * HOVER.part, this.hoverStep);
    }
    if (this.flyerDown < 0) this.flyerDown += 1;
  }

  /** Order 6000: so many steps of 1/60 second. */
  drop(steps) {
    for (let i = 0; i < steps; i += 1) this.body?.step();
  }

  /** Order 6100 (0x30b7b0). */
  afterPhysics() {
    const { body, want } = this;
    for (let i = 0; i < 3; i += 1) want[i] = cut(want[i] + body.moved[i]);
    body.moved = [0, 0, 0];
  }

  /** 0x30b860. */
  setAir(air) {
    if (this.air === air) return;
    const { body } = this;
    const falling = this.air === AIR_STATE.falling;
    body.contact = air === AIR_STATE.ground;
    body.pull(air !== AIR_STATE.hovering);
    if (air === AIR_STATE.hovering) this.fallPhase = 0;
    if (air === AIR_STATE.ground && falling && !this.#land()) return;
    this.air = air;
  }

  /** False if it goes up again. */
  #land() {
    const { body, world } = this;
    if (Math.abs(body.velocity[1]) > world.cmn(0x244)) this.raiseDust(this.position[1]);
    if (this.bounces === 0) {
      body.velocity[1] = 0;
      this.fallPhase = 0;
      return true;
    }
    this.bounces -= 1;
    body.bounce();
    if (body.velocity[1] > 0.1) {
      body.contact = false;
      this.timeFall();
      return false;
    }
    this.bounces = 0;
    this.fallPhase = 0;
    return true;
  }

  /** At the start of a flight, at each top and each bounce. Fighters stretch their clip over it. */
  timeFall() {}

  // The step over the ground (0x2f9b10). `Step` in world.mjs leads it

  get stood() { return this.#from ?? [this.position[0], this.position[2]]; }

  get moves() {
    const [x, z] = this.#from ? this.#from : [this.want[0], this.want[2]];
    return Math.hypot(this.position[0] - x, this.position[2] - z) > MOVES;
  }

  /** It hasn't gone anywhere yet, so its shapes are where the clip has put them. */
  placeSolids() {
    this.hull.place(this.frames);
    this.hullAt = [this.position[0], this.position[2]];
  }

  /** From here to `stay` it stands where it wants to be. */
  setOut() {
    const [x, y, z] = this.position;
    this.#from = [x, z];
    this.skeleton.position = [...this.want];
    this.hull?.move(0, 0, this.want[1] - y);
  }

  goTo(x, z) { super.goTo(cut(x), cut(z)); }

  stay() {
    this.#from = null;
    this.want = [...this.position];
  }

  stand() {
    if (!this.collides.height) return;
    const { height, on } = this.world.groundOf(this);
    this.ground = height + STAND;
    this.floor = this.ground;
    this.standsOn = on;
    let y = this.position[1];
    if (this.air === AIR_STATE.hovering) {
      y = Math.max(y, this.ground);
    } else if (y > this.ground + GROUND_GAP) {
      this.setAir(AIR_STATE.falling);
    } else {
      this.setAir(AIR_STATE.ground);
      y = this.ground;
    }
    this.hull?.move(0, 0, y - this.position[1]); // who comes after it bumps into it up there
    this.skeleton.position = [this.position[0], y, this.position[2]];
  }

  /** Whether that one could stand on this one. */
  carries(other) {
    if (!this.player || !this.hull || other.standsOnNobody) return false;
    if (other.standsOnPersons ? this.type >= 4 : !this.traits.carries) return false;
    return other.holder !== this && other.held !== this && this.standsOn !== other;
  }

  /** From where the ground is looked for (+0x1ec). */
  get foot() { return this.position; }

  /** How far below a point its shapes begin, or null. */
  below(from) {
    return castRay(this.files.hits?.data ?? null, from, DOWN, HIT.wall, this.frames);
  }

  /** m/s, for those that bounce off each other: the soft ones and the ball (vt 0xb4, 0xb0). */
  get bumpSpeed() { return [0, 0, 0]; }

  bounceOff() {}

  // Hits. Who strikes whom, and what it costs, is combat.mjs

  /** The shapes follow the bones once everybody stands. */
  placeShapes() {
    this.shapes?.place(this.frames);
  }

  /** The bits of that attacker that have hit this one a moment ago (0x2dff50). */
  alreadyHitBits(attacker) {
    return this.hitMemory.reduce((bits, entry) => (entry.attacker === attacker ? bits | entry.mask : bits), 0);
  }

  /** 0x30c320. */
  remember(attacker, mask, frames) {
    const known = this.hitMemory.find((entry) => entry.attacker === attacker && entry.mask === mask);
    if (known) known.left = Math.max(known.left, frames);
    else if (this.hitMemory.length < MOST_MEMORIES) this.hitMemory.push({ attacker, mask, left: frames });
  }

  /** Whether that blow goes through it (0x30c0a0). */
  ignoresHit(attacker, attack, mask) {
    if (this.hitMemory.some((entry) => entry.attacker === attacker && entry.mask === mask)) return true;
    if (this.invincible && !attack.ignoreInvincible) return true;
    return attack.ignoreFriends && this.isFriend(attacker);
  }

  /** Blows land, but the points don't count (vt 0xd8). */
  get losesNoPoints() { return this.noDamageFlag; }

  /** 0x30be30. */
  loseHp(points) {
    if (this.death || this.losesNoPoints || points === 0) return;
    this.changeHp(-points);
    if (this.hp < 1) this.die();
  }

  /** Whether they are on the same side. Those without a side are nobody's friend. */
  isFriend(other) { return other === this || (this.side !== 0 && this.side === other.side); }

  /** N s, at a point in the world if there is one (vt 0x100 of objects). */
  shove(impulse) { this.body.push(impulse); }

  /** Whole points at once, parts of them once they add up (0x2fb310, 0x2fb350). */
  changeHp(points) {
    const { rec } = this;
    const sum = cut(this.hpFraction + cut(points));
    const whole = Number.isInteger(points) ? points : Math.floor(sum);
    if (!Number.isInteger(points)) this.hpFraction = cut(sum - whole);
    if (whole === 0) return;
    const hp = rec.hp + whole;
    if (hp < 1 || hp >= rec.hpMax) this.hpFraction = 0;
    this.hp = hp;
  }

  // Told by others

  /** Somebody has been taken out of the world. */
  onRemoved(other) {
    this.hitMemory = this.hitMemory.filter(({ attacker }) => attacker !== other);
    if (this.holder === other) this.holder = null;
    if (this.standsOn === other) this.standsOn = null;
  }

  // Events of its clips

  heed(event, frame) {
    this.eventFrame = frame;
    const known = event.type === 'fight' ? readEvent(event) : event;
    if (known) this.onEvent(known);
  }

  /** `{ type, ... }`. A class handles its own and passes the rest on (0x30ba00, 0x2f4e10). */
  onEvent(event) {
    switch (event.type) {
      case 'value': this.signal = event.value; break;
      case 'flags': this.#switchShapes(event); break;
      case 'gravity': this.body.pull(event.on !== 0); break;
      case 'invincible': this.invincible = event.on !== 0; break;
      case 'grounded': this.flyerDown = event.on !== 0 ? 1 : -2; break;
      case 'sound': this.#sound(event); break;
      default: super.heed(event);
    }
  }

  #switchShapes({ on, bits }) {
    const change = (now, some) => (on !== 0 ? now | some : now & ~some);
    if (bits & ATTACK_BITS) this.attackBits = change(this.attackBits, bits & ATTACK_BITS);
    if (bits & BODY_BITS) this.bodyBits = change(this.bodyBits, bits);
  }

  /** `at`: where it is, for sounds that are fainter from afar (0x2b22a0). */
  #sound({ id, flags, volume }) {
    const n = this.changeSound(id);
    if (n > 0) this.world.audio?.effect?.({ n, volume, at: flags & IN_SPACE ? [...this.position] : null });
  }

  /** Another number for a sound of its clips, or 0 for none (vt 0x54). */
  changeSound(n) { return n; }

  // Dust

  /** Not in the first second (0x30c190). */
  raiseDust(y) {
    if (this.quietLandings <= 0) super.raiseDust(y);
  }

  /** Under each foot, for half a second (0x30b4f0). */
  #puff() {
    for (const id of FEET) {
      const [x, , z] = this.nodePosition([0, 0, 0], id) ?? [];
      if (x !== undefined) this.emit(DUST.particle, [x, this.ground, z], DUST.life);
    }
  }

  /** Particles of file `n` come out of that place for so many steps, wherever it goes itself (0x352bf0). */
  emit(n, [x, y, z], steps) {
    const file = this.world.assets.particles(n);
    if (!file.data) return;
    const matrix = createMatrix();
    [matrix[12], matrix[13], matrix[14]] = [x, y, z];
    const emitter = { kind: file.data, state: startParticles(this.world.draw), matrix };
    this.emitters.push(emitter);
    this.#puffs.push({ emitter, left: steps });
  }

  finish(dt) {
    super.finish(dt);
    for (const puff of this.#puffs) {
      const { kind, state, matrix } = puff.emitter;
      stepParticles(kind, state, { frames: dt, emitting: puff.left > 0, matrix, random: this.world.draw });
      puff.left -= dt;
    }
    const isOver = ({ left, emitter }) => left <= 0 && emitter.state.particles.length === 0;
    const over = this.#puffs.filter(isOver).map(({ emitter }) => emitter);
    if (over.length === 0) return;
    this.emitters = this.emitters.filter((emitter) => !over.includes(emitter));
    this.#puffs = this.#puffs.filter((puff) => !isOver(puff));
  }
}
