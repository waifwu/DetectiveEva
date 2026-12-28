// The angel of the tutorial, 201 (0x31d460): it can take the shape of Eva 01 and that of a house. A shape is a model with
// its clips, its bodies and its blows, but there is only one angel with one row of points. In a shape that isn't its own
// no blow costs it any, and each one makes it itself again. Addresses are the original's, SLPM_665.74.

import { Solids } from '../../../formats/hits.mjs';
import { filesOf } from '../../figure.mjs';
import { Fighter } from '../fighter.mjs';
import { STATE } from '../states.mjs';
import { wrap } from '../turns.mjs';
import { effectFiles } from './effect-files.mjs';

/** What it can be, and its number then (0x450530). */
export const SHAPE = { own: 0, eva: 1, house: 2 };
const NUMBERS = [201, 101, 216];

const CHANGES = 442; // the effect
const STANDS = 1; // the clip
const FEELER = [60, 61]; // the clips in which it reaches out and sucks
const SUCKS_FOR = 0x248; // in cmnparam, steps
const LETS = 0.87266463; // it is caught only by somebody within 50 degrees of its view
const ALL_SHAPES = 0xffff;

/** What a shape has of its own. While the angel is another one it is laid aside, but its clips run on. */
const OWN = ['n', 'files', 'layout', 'skeleton', 'player', 'hull', 'hullAt', 'shapes', 'sources', 'emitters', 'hidden', 'materials', 'textures'];

export class StripedAngel extends Fighter {
  #files; // of the other shapes and of the effect, so that they are here in time
  #aside = new Map(); // shape -> what it has of its own
  #clips = new Map(); // number -> slot -> its files
  #feelerOut = false;
  #sucked = 0;

  shape = SHAPE.own;
  /** The feeler has struck somebody, who hangs on it from then on. */
  hasVictim = false;
  /** How far away from it, in cm. */
  victimDistance = 0;
  /** It draws something in. That ends by itself. */
  sucks = false;

  constructor(world, options) {
    super(world, options);
    this.#files = [...effectFiles(world.assets, CHANGES), ...NUMBERS.slice(1).flatMap((n) => this.#filesOf(n))];
  }

  #filesOf(n) {
    const { assets } = this.world;
    const files = Object.values(filesOf(assets, n, this.set, this.type)).filter((handle) => handle);
    for (let slot = 1; slot < this.slots; slot += 1) files.push(assets.clip(n, this.set, slot), assets.curves(n, this.set, slot));
    return files;
  }

  /** 0x31dc90. */
  get loading() { return super.loading || this.#files.some(({ ready }) => !ready); }

  /** Its weight, how it turns and how it falls stay the same. */
  get traits() { return this.files.traits?.data?.get(NUMBERS[SHAPE.own]) ?? super.traits; }

  clipFiles(slot) {
    if (!this.#clips.has(this.n)) this.#clips.set(this.n, new Map());
    const clips = this.#clips.get(this.n);
    if (!clips.has(slot)) {
      const { assets } = this.world;
      clips.set(slot, { clip: assets.clip(this.n, this.set, slot), curves: assets.curves(this.n, this.set, slot) });
    }
    return clips.get(slot);
  }

  // Its shapes

  /** All three are made at once (0x31e2a0). */
  setUp() {
    if (this.body) {
      this.shapes = new Solids(this.files.hits?.data ?? { nodes: [] }, ALL_SHAPES);
      this.player.add({ slot: STANDS, loops: -1 });
      return;
    }
    super.setUp();
    const own = this.#takeOff();
    for (const shape of [SHAPE.eva, SHAPE.house]) {
      Object.assign(this, { hidden: new Set(), materials: new Map(), textures: new Map(), emitters: [], sources: [] });
      this.become(NUMBERS[shape]);
      this.#aside.set(shape, this.#takeOff());
    }
    Object.assign(this, own);
  }

  #takeOff() {
    const { height, radius } = this;
    return { ...Object.fromEntries(OWN.map((name) => [name, this[name]])), height, radius };
  }

  /** Where it stands, whatever it was doing (0x31e820). */
  changeShape(shape) {
    const { height, radius, position, turn } = this;
    this.player.clear();
    this.#aside.set(this.shape, this.#takeOff());
    Object.assign(this, this.#aside.get(shape));
    this.#aside.delete(shape);
    Object.assign(this.skeleton, { position: [...position], rotation: [...turn] });
    this.player.add({ slot: STANDS, loops: -1 });
    Object.assign(this, {
      shape, nextState: STATE.idle, nextSlot: STANDS, stance: 0, noDamageFlag: shape !== SHAPE.own,
      height: Math.max(this.height, height), radius: Math.max(this.radius, radius),
    });
  }

  /** The shapes that it doesn't have now go on with their clips too. */
  animate(dt) {
    super.animate(dt);
    if (!this.player) return;
    const { want } = this;
    const now = this.#takeOff();
    for (const other of this.#aside.values()) {
      Object.assign(this, other, { want: [...want] });
      other.player.update(dt);
    }
    Object.assign(this, now, { want });
  }

  /** The effect in which it does so, or null. It goes by itself. */
  makeCloud() {
    const [x, y, z] = this.position;
    const cloud = this.world.makeEffect(CHANGES, { once: true });
    cloud.enqueue({ slot: 1 });
    cloud.move({ x, y, z });
    cloud.turnLike(this.turn);
    return cloud;
  }

  // Its feeler

  /** 0x31e7d0. */
  putFeelerOut() {
    this.#feelerOut = true;
    this.#sucked = 0;
  }

  takeFeelerIn() { this.#feelerOut = false; }

  /** The feeler has struck that one, who can do nothing now but hang on it. For the player's mind (0x33abf0). */
  catchWithFeeler(victim) {
    if (!this.#feelerOut) return;
    this.hasVictim = true;
    this.sucks = true;
    this.victimDistance = Math.hypot(victim.position[0] - this.position[0], victim.position[2] - this.position[2]);
    victim.mindOff = true;
    victim.hurt(1);
  }

  /** At a house. */
  suck() {
    this.sucks = true;
    this.#sucked = 0;
  }

  // What is different from other fighters

  /** 0x31e730. */
  update(dt) {
    if (this.sucks) {
      this.#sucked += dt;
      if (this.#sucked > this.world.cmn(SUCKS_FOR)) this.sucks = false;
    }
    const { holder } = this;
    if (this.shape === SHAPE.eva && holder) { // nobody can hold the false Eva
      this.wrestle(dt);
      holder.shakenOff();
      this.shakenOff();
    }
    super.update(dt);
  }

  /** With its feeler out it can only flinch (0x31ea50). */
  takeHit(attacker, mask) {
    if (this.shape === SHAPE.own && this.state === STATE.attack && FEELER.includes(this.slot)) this.hurtPart(0);
    return super.takeHit(attacker, mask);
  }

  /** 0x31eaf0. */
  getGrabbed(by) {
    this.takeFeelerIn();
    if (this.shape === SHAPE.house || this.mind?.state === 'flee') return false;
    if ((this.shape === SHAPE.eva || this.state === STATE.walk) && !this.#sees(by)) return false;
    return super.getGrabbed(by);
  }

  /** 0x323f90. */
  #sees({ position: [x, , z] }) {
    const [ownX, , ownZ] = this.position;
    return Math.abs(wrap(Math.atan2(ownX - x, ownZ - z) - this.yaw)) <= LETS;
  }
}
