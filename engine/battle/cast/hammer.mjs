// The Positron Hammer, 302, with which Eva 01 bowls (0x30e210): its head is a ball that rolls. Addresses are the
// original's, SLPM_665.74.

import { Bone } from '../bone.mjs';
import { FightObject } from '../object.mjs';
import { joined } from '../turns.mjs';

const EVA01 = 101;
const HEAD = 101; // the bone
const FRICTION = { still: 0.2, sliding: 0.2 }; // instead of that in the table (0x30fad0)
const KICK = { part: 0.3, most: 120 }; // N s
const ROLLS = 0.1; // m/s
const STEP = 1.6666666; // cm in a step, for 1 m/s
const SOUND = { n: 1069, slot: 'hammer', fade: 2 };

const back = ([x, y, z, w]) => [-x, -y, -z, w];

/** So many radians about a level axis, the one that a ball rolls about on its way along (x, z). */
function rolled(x, z, angle) {
  const [sin, cos] = [Math.sin(angle / 2), Math.cos(angle / 2)];
  return [z * sin, 0, -x * sin, cos];
}

export class Hammer extends FightObject {
  #head = null;
  #roll = [0, 0, 0, 1]; // how the head is turned in the world
  #last = [0, 0, 0, 1]; // how what it hangs on was turned
  #toucher = null; // who has touched it last
  #loudAt = 0; // m/s, when it began to sound. 0: it is silent

  /** From a throw on, until somebody kicks it. Only then do the pins fall. */
  isThrown = false;

  setUp() {
    super.setUp();
    this.body.friction = { ...FRICTION };
    this.#head = new Bone(this, HEAD);
  }

  getGrabbed(by) {
    const result = super.getGrabbed(by);
    this.velocity.fill(0);
    return result;
  }

  takeHit(attacker, mask) {
    this.#toucher = attacker;
    return super.takeHit(attacker, mask);
  }

  /** Only Eva 01 moves it, along the ground, and never faster than she throws (0x30e720). */
  shove(impulse) {
    if (this.#toucher?.n !== EVA01) return;
    const [x, , z] = impulse.map((part) => part * KICK.part);
    const strength = Math.hypot(x, z);
    const part = strength > KICK.most ? KICK.most / strength : 1;
    this.body.push([x * part, 0, z * part]);
    this.isThrown = false;
  }

  /** It stands upright on its head from then on, and strikes nobody by itself like other things that are thrown (0x30e860). */
  letGo() {
    this.#toucher = this.holder;
    super.letGo();
    const before = this.nodePosition([0, 0, 0], HEAD);
    this.setTurn([0, 0, 0, 1]);
    const after = this.nodePosition([0, 0, 0], HEAD);
    this.setPosition(this.position.map((part, i) => part + before[i] - after[i]));
    this.#last = this.#head.base;
    if (!this.thrower) return;
    this.endThrow();
    this.isThrown = true;
    this.world.fight?.bowling?.countThrow();
  }

  /** 0x30e390. */
  update(dt) {
    super.update(dt);
    const base = this.#head.base;
    this.#roll = joined(joined(back(base), this.#last), this.#roll);
    this.#last = base;
    const [vx, , vz] = this.velocity;
    const speed = Math.hypot(vx, vz);
    if (speed >= ROLLS) this.#roll = joined(rolled(vx / speed, vz / speed, (speed * STEP) / this.radius), this.#roll);
    this.#sound(speed);
    this.#head.turn = joined(back(base), this.#roll);
    const [x, y, z] = this.position;
    this.setPosition([x, Math.max(y, this.ground), z]);
  }

  #sound(speed) {
    const { audio } = this.world;
    if (speed < ROLLS) {
      if (this.#loudAt > 0) audio?.stopSound?.(SOUND.slot, SOUND.fade);
      this.#loudAt = 0;
    } else if (this.#loudAt === 0) {
      audio?.sound?.(SOUND.slot, SOUND.n, { loop: true, volume: 1 });
      this.#loudAt = speed;
    } else audio?.soundVolume?.(SOUND.slot, Math.min(speed / this.#loudAt, 1), SOUND.fade);
  }
}
