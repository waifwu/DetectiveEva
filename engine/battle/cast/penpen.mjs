// Penpen, 219, who has to be caught in fight 14 (0x313760). He is not held by the hands of a clip for two: once he is
// caught he lies between them. Addresses are the original's, SLPM_665.74.

import { Fighter } from '../fighter.mjs';
import { middleOfHands } from '../hold.mjs';

const CAUGHT = 1; // the stance
const CLIPS = { 2: 69, 102: 69 }; // by slot. Two for it, which are the same
const WALKS = 0x100; // the shapes that bump into others
const STEAM = { particle: 33, steps: 30 };

export class Penpen extends Fighter {
  standsOnNobody = true; // 0x313890
  /** He ran into something. His mind puts it back. */
  bumped = false;
  #isCaught = false;
  #steams = false;

  constructor(world, options) {
    super(world, options);
    world.assets.particles(STEAM.particle); // so that it is here in time
  }

  /** 0x313ac0. */
  fileOf(slot) { return CLIPS[slot] ?? slot; }

  /** 0x3138d0. */
  update(dt) {
    super.update(dt);
    if (this.#isCaught && this.holder) {
      const [x, , z] = middleOfHands(this.holder);
      this.setPosition([x, this.ground, z]);
      this.world.fight?.talk?.hide();
    }
    if (this.#steams) this.emit(STEAM.particle, this.position, STEAM.steps);
  }

  /** 0x313af0. */
  onEvent(event) {
    if (event.type === 'value') this.#steams = event.value > 0;
    else super.onEvent(event);
  }

  /** Only from behind, and without a clip of his own (0x3139d0). */
  getGrabbed(by) {
    if (!this.mind?.canBeCaught) return false;
    this.setStance(CAUGHT);
    by.catchPenpen();
    this.mindOff = true;
    this.#isCaught = true;
    return true;
  }

  /** While he charges he goes through Shinji and strikes everything else (0x313a30). */
  touchesCharacter(other, touch) {
    const isTarget = other === this.mind?.target;
    if (!this.mind?.isCharging) {
      if (!isTarget) this.bumped = true;
      return false;
    }
    if (isTarget) return true;
    this.world.touching = touch;
    other.takeHit(this, WALKS);
    return false;
  }

  /** 0x313a90. */
  touchesWall() {
    this.bumped = true;
    return false;
  }
}
