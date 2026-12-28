// The mind that everybody has from the beginning, number 200, and the base of the computer's minds: it goes to one
// point after the other and then turns to somebody or something (0x3389d0). Addresses are the original's, SLPM_665.74.

import { Mind } from './mind.mjs';
import { angleBetween, joined, turnAlong, turnOfYaw } from '../turns.mjs';

const TURNED = Math.PI / 180; // near enough

export class QueueMind extends Mind {
  /** A new point comes after the others, and doesn't take their place. */
  keeps = true;
  #points = []; // `{ place, radius, run, one }`, the next one first
  #face = null; // `{ one, angle }`

  // Where to go

  get walks() { return this.#points.length > 0; }

  /** To a point of the world, until it is `radius` away (0x339030). */
  addPoint(place, options) { this.#add(place, options, null); }

  /** After `one`, wherever it goes. `offset` is from there, along the axes of the world (0x338f80). */
  addFollow(one, { offset = [0, 0, 0], ...options } = {}) { this.#add(offset, options, one); }

  #add(place, { radius = Infinity, run = false } = {}, one) {
    if (!this.keeps) this.clear();
    this.#points.push({ place, radius, run, one });
  }

  /** Forgets all points (0x3390d0). */
  clear() { this.#points = []; }

  /** For `<chrmove>`. */
  walkTo(place, { near, run }) {
    this.addPoint(place, { radius: near, run });
    return true;
  }

  // Where to look, once there is no point left

  /** False as soon as it looks there. */
  get faces() { return this.#face !== null; }

  /** `angle` radians beside that one (0x339120). */
  faceCharacter(one, angle = 0) { this.#face = { one, angle }; }

  /** 0x339170. */
  faceAngle(yaw) { this.#face = { one: null, angle: yaw }; }

  /** 0x3391b0. */
  stopFacing() { this.#face = null; }

  // Its step

  /** 0x338a90. */
  think(dt) {
    super.think(dt);
    if (this.walks) this.#goOn();
    else if (this.#face && this.owner.isFree) this.#turnOn();
  }

  #goOn() {
    const { position } = this.owner;
    const [{ place, radius, run, one }] = this.#points;
    const from = one?.position ?? [0, 0, 0];
    const back = [position[0] - from[0] - place[0], 0, position[2] - from[2] - place[2]];
    const distance = Math.hypot(back[0], back[2]);
    if (distance > 0) this.turnFrom(back);
    if (run) this.run(0);
    else this.walk(0);
    if (distance <= radius && radius !== Infinity) this.#points.shift();
  }

  #turnOn() {
    const { owner } = this;
    const { one, angle } = this.#face;
    let turn = turnOfYaw(angle);
    if (one) turn = joined(turn, turnAlong([owner.position[0] - one.position[0], 0, owner.position[2] - one.position[2]]));
    if (angleBetween(owner.turn, turn) > TURNED) owner.turnToward(0, turn, true);
    else this.stopFacing();
  }

  /** 0x338a20. */
  onRemoved(other) {
    if (this.#points.some(({ one }) => one === other)) this.clear();
    if (this.#face?.one === other) this.stopFacing();
  }
}
