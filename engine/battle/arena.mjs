// The world of a fight. It is drawn like that of a cutscene, but its characters are the classes of this folder and
// its frame has the steps of a fight, in the original's order (0x26b5d0, 0x2f94f0, 0x2f96b0).

import { EFFECT_SET } from '../figure.mjs';
import { World } from '../world.mjs';
import { FightCamera } from './cameras.mjs';
import { classOf } from './classes.mjs';
import { hitPass } from './combat.mjs';
import { makeMind } from './minds/index.mjs';
import { Pad } from './pad.mjs';
import { Dice } from './random.mjs';

const OBJECT = 3;
const FIGHTER = 4; // the types from here up
const EFFECT = 2;
const OWN_RECORD = 300; // from this number on nobody shares points with others of the number (0x2fb270)
const SCRIPT_MIND = 200; // waypoints, for whoever a script makes and nobody plays

export class Arena extends World {
  #records = new Map(); // number -> the line in the table that all with that number share
  #owed = 0; // steps of 1/60 second that the mass points still have to make
  #late = []; // `{ one, isNew }`, made, but the script has not yet said where they stand

  /** Random numbers for minds and the sync rate. `draw` and `random` stay those for the eye. */
  dice;
  /** Set by the mind that the player has. */
  player = null;
  /** The buttons (`pad.mjs`). */
  pad = new Pad();
  /** The `Fight` that this is the world of. Tests have none. */
  fight = null;
  /** The two shapes that met last, `[of the one that came, of the other]`, as in `Solids` (0x48a024). */
  touching = null;

  constructor({ seed, random = Math.random, ...options } = {}) {
    super({ random, ...options });
    this.dice = new Dice(seed ?? Math.floor(random() * 2 ** 32));
  }

  // Tables

  get #tables() {
    const { assets } = this;
    return [assets.traits(), assets.attacks(), assets.common()];
  }

  /** Nobody can be made before they are there. */
  get loadingTables() { return !this.#tables.every(({ ready }) => ready); }

  /** One can't be read: then there is no fight. */
  get lacksTables() { return this.#tables.some(({ missing }) => missing); }

  get loading() { return this.loadingTables || super.loading; }

  /** The value at that byte of cmnparam. It can be handed on by itself: the camera does that. */
  cmn = (offset) => this.assets.common().data(offset);

  /** A map from the numbers of clip files to what they do to others, or undefined. */
  attacksOf(n) { return this.assets.attacks().data?.get(n); }

  /** The line of a character, with all its points. */
  recordOf(n) {
    const shared = n < OWN_RECORD ? this.#records.get(n) : null;
    const record = shared ?? { ...this.assets.traits().data.get(n) };
    if (n < OWN_RECORD) this.#records.set(n, record);
    record.hp = record.hpMax;
    return record;
  }

  // Characters

  /** Persons, Evas and angels, the oldest first, also the dead. */
  get fighters() { return this.characters.filter(({ type, body }) => type >= FIGHTER && body); }

  /** Without those who are away, which is whom the original finds when it asks for everybody (0x2fb760, 0x2fba10). */
  get present() { return this.fighters.filter(({ away }) => !away); }

  get objects() { return this.characters.filter(({ type, body }) => type === OBJECT && body); }

  get effects() { return this.characters.filter(({ type, player }) => type === EFFECT && player); }

  reset() {
    super.reset();
    this.player = null;
    this.touching = null;
    this.#records.clear();
    this.#owed = 0;
    this.#late = [];
  }

  /** `words`: what else stands in `<chrmake>`, a Set. `side`: 0 none, 1 friend, 2 enemy. */
  create({ words = new Set(), simple = false, ...options }) {
    const Class = simple ? undefined : classOf({ n: options.n, words, arena: this });
    return super.create({ words, simple, ...options }, Class);
  }

  make({ n, id = -1, set = 0, simple = false, wait = false, slaves = null, side = 0, words = new Set() }) {
    if (!(n >= 0)) return false;
    if (this.find(n, id)) return super.make({ n, id, set, wait });
    this.current = this.create({ n, id, set, simple, slaves, side, words });
    this.cast.push(this.current);
    if (this.current.setMind) this.current.setMind(makeMind(SCRIPT_MIND, this.current));
    if (!wait) {
      this.current.visible = null;
      this.#late.push({ one: this.current, isNew: true });
    }
    return super.make({ n, id, wait });
  }

  /** With shapes it strikes for its `owner`. `once`: it goes when its clip is over. */
  makeEffect(n, { once = false, owner = null } = {}) {
    const effect = this.create({ n, set: EFFECT_SET, once, owner });
    this.characters.push(effect);
    return effect;
  }

  /** Everybody hears who is gone, and lets go of it. */
  clear() {
    const gone = this.characters.filter((one) => one.gone);
    super.clear();
    for (const one of gone) {
      for (const other of this.characters) other.onRemoved?.(one);
      if (this.player === one) this.player = null;
      if (this.camera?.lockTarget === one) this.camera.lockTarget = null;
    }
  }

  /** A new place comes with a camera that knows the ways of the fights. */
  makePlace(n, options) {
    const before = this.place;
    if (!super.makePlace(n, options)) return false;
    if (this.place !== before) this.camera = new FightCamera(this);
    return true;
  }

  // One step

  update(dt = 1) {
    const late = this.#holdBack();
    this.moveFilters(dt);
    this.place?.update(dt);
    const { characters } = this;
    // A clip can make an effect, which then plays from the same step on.
    for (let i = 0; i < characters.length; i += 1) characters[i].animate(dt);
    if (characters.some(({ gone }) => gone)) this.clear(); // whoever goes in its turn is there to the end of the step (0x2f94f0)
    for (const one of this.#inTurn()) one.think(dt);
    for (const one of this.characters) one.followLink();
    this.camera?.followLink();
    this.#fly(dt);
    this.standAll();
    for (const one of this.characters) one.placeShapes?.();
    const turns = this.fighters.map((one) => [one, one.turn]); // a blow turns him round, his hands follow in the next step
    hitPass(this);
    for (const [one, turn] of turns) one.held?.followHolder(turn);
    this.place?.center();
    this.camera?.update(dt, this.steady);
    this.look();
    for (const one of this.characters) one.finish(dt);
    this.keepTime();
    this.characters.push(...late);
  }

  /**
   * Who was just made is not seen and takes no part until the script goes on, a step after it is loaded. It still lies
   * in the middle of the place and would push others away. The original has it come in once it is loaded.
   */
  #holdBack() {
    this.#late = this.#late.filter(({ one, isNew }) => (isNew || one.loading) && this.characters.includes(one));
    for (const entry of this.#late) entry.isNew = false;
    const late = this.#late.map(({ one }) => one);
    if (late.length) this.characters = this.characters.filter((one) => !late.includes(one));
    for (const one of this.characters) one.visible ??= true;
    return late;
  }

  /** Fighters, things, effects and then the rest, each kind from the oldest on. */
  #inTurn() {
    const rank = ({ type }) => (type >= FIGHTER ? 0 : [3, 3, 2, 1][type]);
    return [...this.characters].sort((a, b) => rank(a) - rank(b));
  }

  /** The mass points go on in whole steps, fewer of them in slow motion (0x279af0). */
  #fly(dt) {
    let steps = 0;
    for (this.#owed += dt; this.#owed > 0; this.#owed -= 1) steps += 1;
    const bodies = [...this.fighters, ...this.objects];
    for (const one of [...bodies, ...this.effects]) one.drop?.(steps);
    for (const one of bodies) one.afterPhysics(dt);
  }

  // Where everybody stands

  /** One after the other goes to where it wants to be, as far as the ground, the others and the walls let it (0x2f96b0). */
  standAll() {
    const bodies = [...this.fighters, ...this.objects];
    const solid = bodies.filter(({ solids }) => solids);
    const chance = () => this.dice.next() * 2 ** -32;
    for (const body of solid) body.placeSolids();
    if (solid.some(({ mindsWalls }) => mindsWalls)) this.place?.placeWalls();
    for (const body of bodies) {
      body.held?.followHolder(); // its hands have moved with the clip, and it is in the way there (0x2dfe20)
      if (body.mover) body.mover.move(body);
      else {
        body.setOut();
        this.standOne(body, solid.filter(({ solids }) => solids), chance);
      }
      body.held?.followHolder();
    }
  }

  /** The ground under a body: `{ height, on }`, with the one that it stands on or null (0x2f9b10). */
  groundOf(body) {
    const [x, y, z] = body.foot;
    const map = this.place ? this.place.ground(x, y, z) : 0;
    let [height, on] = [-Infinity, null];
    for (const other of [...this.fighters, ...this.objects]) {
      const below = other !== body && other.carries(body) ? other.below([x, y, z]) : null;
      if (below !== null && y - below > height) [height, on] = [y - below, other];
    }
    return height >= map ? { height, on } : { height: map, on: null };
  }

  // Shapes

  /** Whether shapes of `one` with these bits are in shapes of `other` with those: the first two that are, or null (0x2959b0). */
  overlap(one, bits, other, otherBits) {
    const touch = one.shapes && other.shapes ? one.shapes.touch(other.shapes, bits, otherBits) : null;
    if (touch) this.touching = touch;
    return touch;
  }
}
