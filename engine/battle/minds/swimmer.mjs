// The player's mind number 6, for fight 15: Shinji in the LCL. A lock comes back by itself after a jump, and he tilts
// up or down as the camera looks (vtable 0x487920). Addresses are the original's, SLPM_665.74.

import { turnFromDegrees } from '../../matrix.mjs';
import { STATE } from '../states.mjs';
import { PlayerMind } from './player.mjs';

const DEGREE = 180 / Math.PI;

export class SwimmerMind extends PlayerMind {
  #remembered = null;

  /** 0x33d270. */
  lock(held) {
    const { lockOn } = this;
    const { state } = this.owner;
    const jumps = state === STATE.jump || state === STATE.holdJump;
    if (jumps && lockOn.target) this.#remembered = lockOn.target;
    if (held && !jumps) {
      if (this.#remembered) lockOn.target = this.#remembered;
      else if (this.pad.pressed('lock')) lockOn.begin();
      this.pickTarget();
    } else lockOn.release();
    if (!jumps) this.#remembered = null;
    lockOn.check();
  }

  /** 0x33d520. */
  faceLock() {
    super.faceLock();
    const { owner } = this;
    const target = this.arena.camera?.view.target;
    if (owner.state !== STATE.walk || !target) return;
    const [x, y, z] = target.map((part, i) => part - owner.position[i]);
    const pitch = Math.atan2(y, Math.hypot(x, z));
    owner.turnToward(0, turnFromDegrees([0, 0, 0, 1], pitch * DEGREE, owner.yaw * DEGREE, 0));
  }
}
