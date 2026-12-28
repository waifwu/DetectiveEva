// The bacillus of fight 13, 217 (vtable 0x484420): a ball that hops about, sticks to walls, and leaps at Eva 01 to sit
// on her. Only her stamp costs it points. Addresses are the original's, SLPM_665.74.

import { AIR_STATE } from '../body.mjs';
import { showHit } from '../combat.mjs';
import { Fighter } from '../fighter.mjs';
import { Trail } from '../../figure.mjs';
import { createMatrix, transform } from '../../matrix.mjs';
import { normalOf } from '../object.mjs';
import { STATE } from '../states.mjs';
import { joined, turnAlong, turnOfYaw } from '../turns.mjs';

const EVA = 5; // the type
const EVA01 = 101;
const BODY = 1001; // its node
const WALKS = 0x100; // the shapes that bump into others
const STAMP = 522; // the clip of Eva 01
const WALL_BOUNCE = 0.7;
const UP = 30; // N s, when it has survived one

const SLOT = { squirm: 40, waits: 41, slipsOff: 10 };
const TRAIL = { count: 32, tags: [BODY, BODY], blend: 'blend', color: [1, 0, 0, 1] };
const EDGES = [[2, 2, 0], [2, -2, 0]]; // of the ribbon, from that node

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const matrix = createMatrix();

/** The red ribbon behind it (0x30cd70). */
class Ribbon extends Trail {
  on = true;

  side(out, character, n) { return character.nodeMatrix(matrix, BODY) && transform(out, matrix, ...EDGES[n]); }
}

export class Bacillus extends Fighter {
  /** It leaps at somebody: whoever it touches is struck (+0x2c9). */
  leaps = false;
  /** It will stick to the next wall that it touches (+0x2ca). */
  willStick = false;
  /** It sticks to one (+0x2cb). */
  sticks = false;
  /** It has struck Eva 01, and sits on her soon (+0x2cc). */
  hasHit = false;
  /** False while it lies under her foot (+0x2cd). */
  isLoose = true;

  setUp() {
    super.setUp();
    this.showTrail(true);
  }

  /** A new one each time. */
  showTrail(on) { this.trails = on ? [new Ribbon(TRAIL)] : []; }

  // What it bumps into

  /** 0x30d020. True: the wall is not in its way. */
  touchesWall(touch) {
    if (this.air === AIR_STATE.ground) {
      this.setTurn(joined(this.turn, turnOfYaw(Math.PI)));
      return false;
    }
    if (this.willStick) {
      this.sticks = true;
      this.body.velocity.fill(0);
      this.setAir(AIR_STATE.falling);
      this.willStick = false;
      return false;
    }
    if (this.leaps) {
      this.world.touching = touch;
      showHit({ attacker: this, victim: this, result: 0, blow: 0, real: 0, raw: 0 }, this.push);
      this.leaps = false;
    }
    return this.#mirror(this.#normal(touch));
  }

  /** Off it goes again, slower. */
  #mirror(normal) {
    const { velocity } = this;
    const speed = Math.hypot(...velocity);
    if (speed === 0) return true;
    const back = velocity.map((part) => -part / speed);
    const along = dot(normal, back);
    if (along < 0) return false;
    const left = speed * this.rec.bounce * WALL_BOUNCE;
    this.body.velocity = back.map((part, i) => (2 * along * normal[i] - part) * left);
    return true;
  }

  /** 0x30d6f0. True: they don't push each other aside, because each of them bounces off. */
  touchesCharacter(other, touch) {
    if (this.air === AIR_STATE.ground) return false;
    if (other.type === EVA && this.leaps) {
      this.world.touching = touch;
      other.takeHit(this, WALKS);
      this.leaps = false;
      if (other.n === EVA01) this.hasHit = true;
    }
    const normal = this.#normal(touch);
    const [mine, others] = [dot(normal, this.bumpSpeed), dot(normal, other.bumpSpeed)];
    const [a, b] = [this.rec, other.rec];
    const change = ((a.bounce * b.bounce + 1) * (mine - others)) / (a.weight + b.weight);
    const [mineAfter, othersAfter] = [mine - b.weight * change, others + a.weight * change];
    if (othersAfter - mineAfter > 0) return false;
    this.bounceOff(normal, mineAfter);
    other.bounceOff(normal, othersAfter);
    return true;
  }

  /** From the solid that was touched, which is its own one if somebody else has come (0x30d220). */
  #normal(touch) {
    const normal = normalOf(touch[1], this.position);
    const [x, y] = normal;
    // The original's rounding: the top and both sides lean this little to +z. A ball that falls along a wall has gone
    // over the edge of its top before, and then goes away from the wall, else against it, and is slowed.
    if (touch[1].box && (y === 1 || Math.abs(x) === 1)) normal[2] += x === 1 ? 2 ** -24 : 2.5 * 2 ** -23;
    return normal;
  }

  /** From now on it goes with `speed` along the normal, and looks back to where it comes from (0x30d8b0). */
  bounceOff(normal, speed) {
    const { velocity } = this;
    if (!(Math.hypot(...velocity) > 0)) return;
    const along = dot(normal, velocity);
    this.body.velocity = velocity.map((part, i) => part + (speed - along) * normal[i]);
    this.setTurn(turnAlong([this.velocity[0], 0, this.velocity[2]]));
  }

  /** 0x30da70. */
  get bumpSpeed() { return this.velocity; }

  // Under her foot

  /** 0x30dbc0. */
  squirm() {
    this.player.clear();
    this.playScript({ slot: SLOT.squirm });
    this.playScript({ slot: SLOT.waits, loops: -1 });
    this.isLoose = false;
  }

  /** She was too late (0x30dc90). */
  slipOff() {
    this.player.clear();
    this.playScript({ slot: SLOT.slipsOff, loops: 3 });
    this.isLoose = true;
  }

  /** From `place` off somebody who looks along `ahead` (0x30dac0). */
  jumpOff([x, y, z], ahead) {
    this.setPosition([x - ahead[0] * 10, y, z - ahead[2] * 10]);
    this.body.push([ahead[0] * 10, 25, ahead[2] * 10]);
    this.setAir(AIR_STATE.falling);
  }

  /** 0x30dd20. */
  takeHit(attacker, mask) {
    const result = super.takeHit(attacker, mask);
    if (attacker.motionRecord().motionId !== STAMP) return result;
    this.isLoose = true;
    this.setAir(AIR_STATE.falling);
    this.world.audio?.effect?.({ n: this.world.cmn(0x1f8), volume: 1, at: [...this.position] });
    const { body } = this;
    if (this.hp > 0) {
      body.fixed = false;
      body.push([0, UP, 0]);
      this.setTurn(turnAlong([body.force[0], 0, body.force[2]]));
      this.forceIdle();
    } else {
      this.vanished = true;
      this.collides.move = false;
      body.fixed = true;
      body.velocity.fill(0);
      this.state = STATE.dying;
      this.player.clear();
    }
    return result;
  }

  /** Nothing else hurts it (0x30dec0). */
  loseHp(points, attacker, guarded) {
    if (attacker.motionRecord().motionId !== STAMP) return;
    this.state = STATE.down;
    super.loseHp(points, attacker, guarded);
  }
}
