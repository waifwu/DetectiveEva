// The ten pins of the bowling, 303 (0x30ea00): fighters that follow a way of the place, and fall over once the hammer
// or another pin hits them hard enough. Addresses are the original's, SLPM_665.74.

import { turnFromDegrees } from '../../matrix.mjs';
import { Bone } from '../bone.mjs';
import { Fighter } from '../fighter.mjs';
import { FightEffect } from '../object.mjs';
import { joined, turned } from '../turns.mjs';
import { effectFiles } from './effect-files.mjs';

const RAY = 407; // what they strike with
const BODY = 101; // the bone that rolls
const RADIUS = 19.05; // cm, of the ball that it rolls on
const DEGREES = 180 / Math.PI;
const FLAT = [Math.PI / 2, (Math.PI * 3) / 2]; // it lies
const NEARLY = 0.00174533; // a tenth of a degree
const ROCKS = -0.5; // of its speed, each time that it comes past lying
const UPRIGHT = [-90, 0, 0]; // degrees. Its z axis then points up

const unit = (v) => {
  const length = Math.hypot(...v) || 1;
  return v.map((part) => part / length);
};

/** The effect with which a pin strikes. Its clip says when the ray comes. */
export class PinRay extends FightEffect {
  signal = 0;

  heed(event, frame) {
    if (event.type === 'value') this.signal = event.value;
    else super.heed(event, frame);
  }
}

export class Pin extends Fighter {
  #files = effectFiles(this.world.assets, RAY); // so that they are here in time
  #body = null;
  #home = null; // `{ turn, place }` of the bone as the clip has it
  #turn = null; // of the bone, as far as it has rolled
  #fall = [0, 0, 0]; // cm in a step
  #lean = null; // how its body is turned, from upright on
  #isOver = false; // past lying. Not forgotten when it stands again: then it falls the other way at first

  /** 0 to 9, for its place in the row and the face on it. The manager gives it. */
  number = -1;
  /** Hit by the hammer, or by one that was. */
  down = false;
  /** Whether it can still be hit so that it falls, or knock over another one. The hammer gives 4, and each pin one less. */
  power = 0;
  /** It lies still, and is to stand up again (+0x2f6). */
  standsAgain = false;

  get loading() { return super.loading || this.#files.some(({ ready }) => !ready); }

  /** A blow doesn't push it (0x30f430). */
  takeHit(attacker, mask) {
    const force = [...this.body.force];
    const result = super.takeHit(attacker, mask);
    this.body.force = force;
    return result;
  }

  /** Neither seen nor in the way of anybody, nor there for minds (0x30f5e0). */
  hide(isHidden) {
    this.visible = !isHidden;
    this.collides.move = !isHidden;
    this.away = isHidden;
  }

  /** `fall`: which way it falls and how fast, in cm a step (0x30f4a0). */
  topple(fall) {
    this.down = true;
    this.#fall = [...fall];
  }

  /**
   * The body rolls on the ground, and not in it (0x33e744). In each step the clip sets it upright on its foot again.
   * One that lies still stays so until here, and whoever runs into it before that meets an upright pin (0x29d050).
   */
  liftTo(ground) {
    const [x, y, z] = this.#body.place;
    if (y - this.radius < ground) Object.assign(this.#body, { place: [x, this.radius + ground, z], turn: this.#turn });
  }

  /** 0x30ef10. */
  update(dt) {
    super.update(dt);
    if (!this.#body) {
      this.#body = new Bone(this, BODY);
      this.#home = { turn: this.#body.turn, place: this.#body.place };
      this.#turn = this.#home.turn;
      this.#lean = turnFromDegrees([0, 0, 0, 1], ...UPRIGHT);
    }
    if (!this.down) return;
    if (Math.hypot(...this.#fall) > 0) this.#roll();
    else if (this.standsAgain) this.#standUp();
  }

  #standUp() {
    this.#fall = [0, 0, 0];
    this.#lean = turnFromDegrees([0, 0, 0, 1], ...UPRIGHT);
    this.#turn = this.#home.turn;
    Object.assign(this.#body, this.#home);
    this.down = false;
    this.standsAgain = false;
    this.power = 0;
    this.hide(false);
  }

  /** It rocks around lying, slower each time, until it is near enough. */
  #roll() {
    const [x, , z] = this.#fall.map((part) => (part / RADIUS) * DEGREES);
    const roll = turnFromDegrees([0, 0, 0, 1], z, 0, -x);
    this.#turn = unit(joined(roll, this.#turn));
    this.#body.turn = this.#turn;
    this.#lean = unit(joined(roll, this.#lean));
    const angle = Math.acos(Math.min(Math.max(turned(this.#lean, [0, 0, 1])[1], -1), 1));
    if (FLAT.some((flat) => Math.abs(angle - flat) <= NEARLY)) this.#fall = [0, 0, 0];
    const isOver = angle > FLAT[0] && angle < FLAT[1];
    if (isOver === this.#isOver) return;
    this.#isOver = isOver;
    this.#fall = this.#fall.map((part) => part * ROCKS);
  }
}
