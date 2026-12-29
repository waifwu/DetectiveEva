// The player's mind in the bowling, number 5 (0x33b250): the common one, until she takes aim with the hammer. Then the
// stick only turns her, and after a throw nobody does anything until the hammer lies still. Addresses are the
// original's, SLPM_665.74.

import { STATE } from '../states.mjs';
import { joined } from '../turns.mjs';
import { PlayerMind } from './player.mjs';

const ARROW = 410;
const DEGREE = 0.017453292;
const CHANGE = 60; // steps, from one camera to the next
const STILL = 1; // m/s
const DARK = { color: 'black', close: 10, open: 60 };

export class BowlerMind extends PlayerMind {
  #aims = false;
  #aimsNext = false;
  #thrown = null; // the hammer, from the button on until the picture is hers again
  #fade = null; // 'closes', then 'black': only then is nothing to be seen any more
  #letsGo = false; // she has put it down after all
  #arrow = null;

  get #bowling() { return this.arena.fight?.bowling ?? null; }

  /** One of two states, and what is chosen counts from the next step on. */
  think(dt) {
    this.#aims = this.#aimsNext;
    if (this.#aims) this.#aim();
    else if (this.#thrown) this.#watchHammer();
    else super.think(dt);
  }

  stop() {
    super.stop();
    if (this.#arrow) this.#arrow.gone = true;
    if (this.#fade) this.#stage?.open(0);
    this.#fade = null;
  }

  onRemoved(other) {
    super.onRemoved(other);
    if (this.#arrow === other) this.#arrow = null;
  }

  // Without aim (0x33b5a0)

  /** With the hammer the first press only gets her ready (0x33ba50). */
  throwIt() {
    const { owner, arena } = this;
    if (!owner.hasHammer) {
      super.throwIt();
      return;
    }
    if (owner.state === STATE.ride) return;
    owner.getReady();
    arena.camera?.aim?.({ frames: CHANGE });
    this.#aimsNext = true;
  }

  /** The picture goes along with the hammer, and once that is slow it comes back through black. */
  #watchHammer() {
    const { owner, arena: { camera } } = this;
    const bowling = this.#bowling;
    if (!camera?.subject) this.#thrown = null;
    else if (!bowling?.ballInFlight) {
      if (owner.held) return;
      camera.ball(this.#thrown, { frames: CHANGE });
      if (bowling) bowling.ballInFlight = true;
    } else {
      const isBlack = this.#fade === 'black'; // since the last step
      const [x, , z] = camera.subject.velocity;
      if (this.#fade && !this.#stage?.cover.level.busy) this.#fade = 'black';
      if (x * x + z * z >= STILL) return;
      if (isBlack) this.#comeBack(camera, bowling);
      else if (!this.#fade) this.#goDark();
    }
  }

  get #stage() { return this.arena.fight?.story?.stage ?? null; }

  #goDark() {
    this.#stage?.close(DARK.color, DARK.close);
    this.#fade = 'closes';
  }

  #comeBack(camera, bowling) {
    if (!camera.rail(this.owner, { frames: 0 })) camera.follow(this.owner, { frames: 0 });
    this.#stage?.open(DARK.open);
    this.#fade = null;
    this.#thrown = null;
    bowling.ballInFlight = false;
  }

  // Aiming (0x33b740)

  #aim() {
    const { owner, pad } = this;
    if (pad.held('grab') && owner.held) {
      owner.aim();
      this.#letsGo = false;
    } else if (!this.#letsGo) {
      owner.stopAiming();
      this.#letsGo = true;
    }
    if (this.#letsGo) {
      if (!owner.held) this.#endAim();
      this.#dropArrow();
      return;
    }
    this.#showArrow();
    owner.turnToward(0, joined(owner.turn, [0, -pad.stick[0] * DEGREE, 0, 1]));
    if (!pad.pressed('square')) return;
    if (!owner.bowl()) return; // the original goes on, and waits for a hammer that she still holds (0x33b9cc)
    this.#dropArrow();
    this.#thrown = owner.held;
    this.#endAim();
  }

  #endAim() {
    this.arena.camera?.rail(null, { frames: CHANGE });
    this.#aimsNext = false;
  }

  #showArrow() {
    const { owner, arena } = this;
    this.#arrow ??= arena.makeEffect(ARROW);
    if (!this.#arrow.player?.current) this.#arrow.enqueue({ slot: 1 });
    const [x, y, z] = owner.position;
    this.#arrow.move({ x, y, z });
    this.#arrow.turnLike(owner.turn);
  }

  #dropArrow() {
    if (this.#arrow) this.#arrow.leavesAtEnd = true;
    this.#arrow = null;
  }
}
