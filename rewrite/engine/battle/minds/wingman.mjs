// Number 111, Eva 02 beside the player in fight 9, which was cut: it runs after her, and as soon as an angel or a pin is
// near it keeps that one at a distance like in a duel (0x329160). Addresses are the original's, SLPM_665.74.

import { DuelMind } from './duel.mjs';

const ANGEL = 6; // the type. The pins have it, too
const NEAR = 500; // cm, up and down count too
const KEEP = { run: 300, walk: 150, beside: 150 }; // cm from the player

export class WingmanMind extends DuelMind {
  constructor(owner) {
    super(owner);
    this.states.follow = { update: () => this.#follow() };
  }

  /** 0x329340. */
  start() {
    super.start();
    this.#findTarget();
    this.setState('follow');
  }

  /** 0x329610. */
  toIdle() { this.setState('follow'); }

  /** 0x329420. */
  targetLost() {
    this.toIdle();
    this.clear();
  }

  #findTarget() {
    const { position } = this.owner;
    const isNear = (one) => Math.hypot(...one.position.map((part, i) => part - position[i])) <= NEAR;
    this.target = this.nearestEnemy((one) => one.type === ANGEL && one !== this.arena.player && isNear(one));
  }

  /** 0x329460. */
  #follow() {
    if (this.target) this.setState('duel');
    const { player } = this.arena;
    if (!player) return;
    this.#findTarget();
    if (this.walks) return;
    const distance = this.distanceTo(player);
    this.faceCharacter(player);
    if (distance > KEEP.run) this.addFollow(player, { radius: KEEP.beside, run: true });
    else if (distance > KEEP.walk) this.walk(0);
  }
}
