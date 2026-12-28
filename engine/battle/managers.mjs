// What `<make BowlingManager>` makes: the rules of the special fights with bowling, 10, 21 and 11 (0x33d670). The step
// over the ground that pins and hammer have for themselves is in `bowling-step.mjs`. The manager of fight 4 is in
// `music-game.mjs`. Addresses are the original's, SLPM_665.74.

import { BowlingStep } from './bowling-step.mjs';

const EVA01 = 101;
const PIN = 303; // a fighter of its own class, not a thing
const BALL = 302;
const ROUTE = 'PinRoute'; // the part of place 2 that the pins go along with
const NODE = { first: 100, middle: 104 }; // of that part: one for each pin
const LIMIT = 0x1d8; // cmnparam
const SPEED = 0x1dc;
const THROWS = 2; // then all pins stand there again
const STILL = 1; // m/s
const AIMING = { state: 2, slot: 67 }; // the start of the throwing stance (0x3101b0)

/**
 * Whether the pins are down (0x33d670, 0x33dcb0). It knows the pins and the ball that were made before it.
 * The pins come nearer all the time. When they have come too far, all is lost.
 */
export class BowlingManager {
  #step;

  result = -1; // 0: all pins are down, 1: they have come too far
  way = 0;
  /** From the throwing stance until the ball has left the hands, also if the player thinks better of it (0x310490). */
  isAiming = false;
  /** Of two, as in real bowling. */
  throws = 0;
  /** The player's mind says so: from the throw until the picture is back with Eva 01. The pins wait for it (+0x250). */
  ballInFlight = false;
  /** Between Eva 01 and the middle of the pins. Then none of them begins to strike (+0x251). */
  isWallBetween = false;
  /** Where the line from her through the middle of the pins comes out of the first wall on it, or null. */
  wallEnd = null;
  /** What the pins know of each other: who strikes, whether anybody does, and whether the ray is there (0x48a138). */
  strike = { by: null, isOn: false, hasRay: false };

  constructor(arena) {
    this.arena = arena;
    this.pins = arena.characters.filter(({ n }) => n === PIN);
    this.ball = arena.characters.findLast(({ n }) => n === BALL) ?? null;
    this.pins.forEach((pin, i) => {
      pin.number = i;
      pin.setFace(i + 1);
    });
    this.#step = new BowlingStep(arena, this.#entries);
    this.limit = arena.cmn(LIMIT);
    this.speed = arena.cmn(SPEED);
    this.setWay(0);
  }

  get #entries() { return this.ball ? [...this.pins, this.ball] : [...this.pins]; }

  /** The last thing made isn't asked: that is the ball, or without one a pin. */
  get #asked() { return this.#entries.slice(0, -1); }

  // The way of the pins

  setWay(way) {
    this.way = way;
    this.arena.place?.playPart?.(ROUTE, { from: way, speed: this.speed });
  }

  /** While one of them strikes (0x33dbb0). */
  halt() {
    this.speed = 0;
    this.arena.place?.haltPart?.(ROUTE);
  }

  /** 0x33dc10. */
  goOn() {
    this.speed = this.arena.cmn(SPEED);
    this.setWay(this.way);
  }

  /** Where the pin with that number, 0 to 9, stands now, or null. */
  placeOf(number) {
    return this.arena.place?.nodePosition([0, 0, 0], NODE.first + number, ROUTE) ?? null;
  }

  // Its step (0x33dcb0)

  update(dt) {
    this.#forgetGone();
    if (this.result === -1) {
      this.#judge();
      this.#clearAway();
    }
    this.#step.begin();
    this.way += this.speed * dt;
    this.isWallBetween = this.#findWall();
    this.#watchStance(this.arena.player);
  }

  countThrow() { this.throws += 1; }

  /** 0x340040. */
  #forgetGone() {
    for (const one of this.#entries) if (one.gone) this.#step.remove(one);
    this.pins = this.pins.filter(({ gone }) => !gone);
    if (this.ball?.gone) this.ball = null;
  }

  #watchStance(player) {
    if (player?.held?.n !== BALL) this.isAiming = false;
    else if (player.state === AIMING.state && player.slot === AIMING.slot) this.isAiming = true;
  }

  /** Too far counts for more than all down. */
  #judge() {
    if (this.#asked.every(({ down }) => down)) this.result = 0;
    if (this.way > this.limit) this.result = 1;
  }

  /** Once all is still, the pins that were hit disappear. After the second throw all of them stand there again. */
  #clearAway() {
    const moves = ({ body }) => body && body.velocity[0] ** 2 + body.velocity[2] ** 2 > STILL;
    if (this.ballInFlight || this.#entries.some(moves)) return;
    if (this.throws < THROWS) {
      for (const pin of this.#asked) pin.hide?.(pin.down);
      return;
    }
    for (const pin of this.#asked) if (pin.down) pin.standsAgain = true;
    this.throws = 0;
  }

  /** 0x33d960. */
  #findWall() {
    const middle = this.placeOf(NODE.middle - NODE.first);
    const eva = this.arena.fighters.find(({ n, death }) => n === EVA01 && !death);
    if (!middle || !eva) return false;
    const [x, z] = [middle[0] - eva.position[0], middle[2] - eva.position[2]];
    const distance = Math.hypot(x, z);
    if (distance === 0) return false;
    const way = [x / distance, 0, z / distance];
    const wall = this.arena.place.wallOn(eva.position, way);
    if (wall) this.wallEnd = eva.position.map((part, i) => part + way[i] * wall.far);
    return Boolean(wall) && wall.near < distance;
  }
}
