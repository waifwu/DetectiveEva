// The complete Otsugouki of fight 20, 107 (0x312230). It floats, and dives at its target in a straight line. While it
// steps it can't be seen itself, only the dark pictures that follow it. Addresses are the original's, SLPM_665.74.

import { gatherBalls } from '../../../formats/hits.mjs';
import { createMatrix, turnOf } from '../../matrix.mjs';
import { Fighter } from '../fighter.mjs';
import { SLOT, STATE } from '../states.mjs';
import { effectFiles } from './effect-files.mjs';

const BEAM = 439;
const DRAG = 220; // kg/s, once something has pushed it
const PUSHED = 0.1; // m2/s2
const DIVE = { speed: 50, floor: 2 }; // cm in a step, cm above 0
const LANDING = { height: 50, step: 3, technique: 5 };
const LEAPS = [8, 9]; // the techniques that take it up and down
/** Its pictures while it can't be seen or steps aside. Those of the script are for the time when it feels no blow. */
const DARK = { blend: 'blend', colors: [[0, 0, 0, 0.7], [0.1, 0.1, 0.1, 0.5]] };
const SIGNAL = { appear: 0, vanish: 1, dive: 2, endDive: 3 }; // values of its clips

const matrix = createMatrix();

/** `[number of a shape, the groups around it]` for each. */
const groupsOf = (nodes, around = []) => nodes.flatMap(({ shapes, children, center, radius }) => [
  ...shapes.map(({ id }) => [id, around]), ...groupsOf(children, [...around, { center, radius }]),
]);

export class FinalOtsu extends Fighter {
  #files; // of the beam, so that it is here in time
  #ownLook = null; // of its pictures, as the script wants them
  #way = null; // of its dive, 1 long
  #before = null; // where it was before this step of its dive, until its turn to stand somewhere
  #groups = null; // of each of its shapes, by number: the balls around the groups that it is in
  #beam = null;
  #beamNode = null; // it is turned as this node of it is

  constructor(world, options) {
    super(world, options);
    this.#files = effectFiles(world.assets, BEAM);
  }

  /** 0x3123d0. */
  get loading() { return super.loading || this.#files.some(({ ready }) => !ready); }

  /** 0x312420. */
  update(dt) {
    super.update(dt);
    if (this.velocity.reduce((sum, part) => sum + part * part, 0) > PUSHED) this.body.drag = DRAG;
    if (this.ghosts) this.#ownLook ??= { blend: this.ghosts.blend, colors: this.ghosts.look.colors };
    if (this.#way) this.#diveOn(dt);
    this.#turnBeam();
  }

  // Diving

  /** Until it is near the ground or a wall of the place. */
  #diveOn(dt) {
    const { position, world } = this;
    const { far } = world.attacksOf(this.n).get(SLOT.attack);
    if (position[1] <= DIVE.floor || world.place.wallAhead(position, this.#way, far)) {
      if (this.land()) this.endDive();
      return;
    }
    this.#before = position;
    const [x, y, z] = position.map((part, i) => part + this.#way[i] * DIVE.speed * dt);
    this.setPosition([x, Math.max(y, DIVE.floor), z]);
  }

  /**
   * Its shapes are where it is now, but until its own turn to stand somewhere the balls of their groups stay where they
   * were a step ago. Whoever isn't in those doesn't find the shapes in them (0x295790, 0x295aa0).
   */
  placeSolids() {
    super.placeSolids();
    if (!this.#before) return;
    const { skeleton } = this;
    const { position } = skeleton;
    const { roots } = this.files.hits.data;
    skeleton.position = this.#before;
    gatherBalls(roots, this.frames);
    this.#groups = new Map(groupsOf(roots));
    skeleton.position = position;
  }

  setOut() {
    super.setOut();
    this.#before = null;
  }

  touchesCharacter(other, touch) {
    return super.touchesCharacter(other, touch) || (this.#before !== null && !this.#isFoundBy(other, touch));
  }

  #isFoundBy(other, [, { id }]) {
    const { center, radius } = gatherBalls(other.files.hits.data.roots, other.frames);
    return this.#groups.get(id).every((group) => Math.hypot(...group.center.map((part, i) => part - center[i])) < group.radius + radius);
  }

  /** The way is from its mind, and so is how it stands afterwards (0x312910). */
  #startDive() {
    this.#way ??= [...this.mind?.diveWay ?? [0, 0, 0]];
  }

  endDive() {
    if (!this.#way) return;
    this.#way = null;
    this.mind?.onDiveOver?.();
  }

  /** Gives false if it can't (0x312970). */
  land() {
    this.hoverHeight = LANDING.height;
    this.hoverStep = LANDING.step;
    this.setTurn(this.mind?.landingTurn ?? this.turn);
    return this.forceAttack(LANDING.technique);
  }

  // How it looks

  /** 0x3128b0, 0x3127b0. */
  vanish(on) {
    if (on === this.vanished) return;
    this.vanished = on;
    if (!this.ghosts) return;
    this.ghosts.making = on;
    if (on) this.#follow(DARK);
  }

  #follow({ blend, colors }) {
    this.ghosts.blend = blend;
    this.ghosts.look = { colors };
  }

  /** Pictures follow it only while it feels no blow, steps aside or leaps. */
  #startPictures(event) {
    if (!this.ghosts) return;
    if (this.superArmor) this.#follow(this.#ownLook ?? DARK);
    else if (this.state === STATE.step || LEAPS.includes(this.technique)) this.#follow(DARK);
    else return;
    super.onEvent(event);
  }

  #turnBeam() {
    if (this.#beam?.gone) {
      this.#beam = null;
      this.#beamNode = null;
    }
    if (this.#beam && this.#beamNode !== null && this.nodeMatrix(matrix, this.#beamNode)) {
      this.#beam.turnLike(turnOf([0, 0, 0, 1], matrix));
    }
  }

  // Events of its clips (0x312a10)

  onEvent(event) {
    if (event.type === 'ghosts' && event.on !== 0) {
      this.#startPictures(event);
      return;
    }
    // It feels all blows until it has few points left
    if (event.type === 'superArmor' && this.hp / this.hpMax > this.world.cmn(0x1ec)) return;
    if (event.type === 'value') this.#heedSignal(event.value);
    super.onEvent(event);
    if (event.type === 'prop') this.#beam = this.prop;
    if (event.type === 'propRotation') this.#beamNode = event.node;
  }

  #heedSignal(value) {
    if (value === SIGNAL.vanish) this.vanish(true);
    else if (value === SIGNAL.appear) this.vanish(false);
    else if (value === SIGNAL.dive) this.#startDive();
    else if (value === SIGNAL.endDive) this.endDive();
  }
}
