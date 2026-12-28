// Things that break in stages and yet count as angels: the piano, 202 to 207, and the scorer's desk, 208 to 212
// (0x313b70). Each stage is a number of its own with its model, its shapes and its points. Beaten, a stage falls to
// pieces and the next one stands in its place. Only the last one dies. Addresses are the original's, SLPM_665.74.

import { filesOf, typeOf } from '../../figure.mjs';
import { turnFromDegrees } from '../../matrix.mjs';
import { Fighter } from '../fighter.mjs';
import { effectFiles } from './effect-files.mjs';

const HIT = 1; // the result of a blow
const HEAVY = 3; // points
const TURNING = 60; // steps
const SEE_THROUGH = 0.8; // from this share of it on the old stage is drawn that way
const LAST = 2; // so many pieces before the most of them the oldest ones fade
const FADING = 0.01; // in a step
const STANDS = 1; // the clip

const upTo = (n) => Array.from({ length: n }, (_, i) => i + 1);

/** Draws something see-through whatever its model says: it is hidden, and a copy in its pose is drawn like a ghost. */
class Fade {
  blend = 'blend';
  list;

  constructor(one) {
    const copy = { color: [1, 1, 1, 1], pose: (name) => one.pose(name) };
    for (const key of ['position', 'turn', 'scale']) Object.defineProperty(copy, key, { get: () => one[key] });
    this.list = [copy];
    one.vanished = true;
    one.ghosts = this;
  }

  get alpha() { return this.list[0].color[3]; }

  set alpha(alpha) { this.list[0].color[3] = Math.max(alpha, 0); }

  /** The character calls it, as it does with ghosts. */
  update() {}
}

export class BreakingThing extends Fighter {
  #next = []; // handles of all files of the next stage
  #change = null; // `{ look, fade, left }` while it turns into that
  #lying = []; // `{ piece, fade }`, the oldest first

  // What a class says

  /** The number of the last stage (vt 0x110). */
  get lastStage() { return this.n; }

  /** How many pieces lie around at most, and one more. */
  get mostPieces() { return 0; }

  /** The effect of a piece `{ n, clips }`: one of a light blow and one of a heavy one. */
  get pieces() { return {}; }

  /** Which of those clips it plays. */
  pieceClip() { return 1; }

  // Its files. All of the next stage has to be there before it can turn (0x314280)

  setUp() {
    super.setUp();
    const { assets } = this.world;
    this.#next = this.n < this.lastStage ? this.#filesOf(this.n + 1) : [];
    for (const { n, clips } of Object.values(this.pieces)) effectFiles(assets, n, upTo(clips));
  }

  #filesOf(n) {
    const { assets } = this.world;
    const files = Object.values(filesOf(assets, n, this.set, typeOf(n))).filter((handle) => handle);
    for (let slot = 1; slot < this.slots; slot += 1) files.push(assets.clip(n, this.set, slot), assets.curves(n, this.set, slot));
    return files;
  }

  // Being hit

  /** 0x314fa0, 0x3152b0. */
  takeHit(attacker, mask) {
    const result = super.takeHit(attacker, mask);
    if (result === HIT) this.#breakOff(attacker.attackRecord().power);
    return result;
  }

  /** 0x3149b0. */
  #breakOff(power) {
    const isHeavy = power >= HEAVY;
    const count = power === 2 ? 2 : 1;
    const isFull = () => this.#lying.length + count >= this.mostPieces;
    if (isFull()) for (const { piece } of this.#lying.splice(0, count)) piece.gone = true;
    if (isFull()) return;
    const { n } = isHeavy ? this.pieces.heavy : this.pieces.light;
    for (let i = 0; i < count; i += 1) this.#drop(n, this.pieceClip(isHeavy));
  }

  /** It stays where it falls, turned at random (0x314a80). */
  #drop(n, slot) {
    const { world, position: [x, y, z] } = this;
    const piece = world.makeEffect(n);
    piece.move({ x, y, z });
    piece.turnLike(turnFromDegrees([0, 0, 0, 1], 0, world.random() * 360, 0));
    piece.enqueue({ slot, speed: 1 });
    this.#lying.push({ piece, fade: null });
  }

  /** Only falls to pieces, if it isn't the last one (0x314220). */
  die() {
    if (this.n < this.lastStage) this.dying();
    else super.die();
  }

  // One step (0x313d90)

  update(dt) {
    if (this.#change) this.#goOnChanging(dt);
    this.#fadePieces();
    super.update(dt);
    if (this.clip.over && !this.#change && this.n < this.lastStage && this.#next.every(({ ready }) => ready)) this.#startChanging();
  }

  /** The next one stands there at once, and the old one fades away in front of it (0x3146b0). */
  #startChanging() {
    const { world, position: [x, y, z] } = this;
    const look = world.create({ n: this.n + 1, set: this.set, simple: true });
    look.move({ x, y, z });
    look.turnLike(this.turn);
    look.enqueue({ slot: STANDS, speed: 1, loops: -1 });
    world.characters.push(look);
    this.#change = { look, fade: null, left: TURNING };
  }

  #goOnChanging(dt) {
    const change = this.#change;
    change.left = Math.max(change.left - dt, 0);
    const share = change.left / TURNING;
    if (share < SEE_THROUGH) change.fade ??= new Fade(this);
    if (change.fade) change.fade.alpha = share;
    if (change.left > 0 || this.nextState !== 0) return;
    this.#change = null;
    Object.assign(change.look, { gone: true, visible: false });
    Object.assign(this, { vanished: false, ghosts: null, rec: null }); // it takes all points of its new number
    this.become(this.n + 1);
    this.forceIdle();
  }

  #fadePieces() {
    for (const lying of this.#lying.slice(0, Math.max(this.#lying.length - this.mostPieces + LAST, 0))) {
      lying.fade ??= new Fade(lying.piece);
      lying.fade.alpha -= FADING;
    }
  }
}

/** Fights 3 and 14 (0x314eb0). */
export class Piano extends BreakingThing {
  get lastStage() { return 207; }

  get mostPieces() { return this.world.cmn(0xa4); }

  get pieces() { return { light: { n: 404, clips: 6 }, heavy: { n: 405, clips: 4 } }; }

  /** Each stage loses other pieces. */
  pieceClip(isHeavy) { return isHeavy ? Math.min(Math.max(this.n - 202, 1), 4) : this.n - 201; }
}

/** Fight 8 (0x3151c0). */
export class ScorersDesk extends BreakingThing {
  get lastStage() { return 212; }

  get mostPieces() { return this.world.cmn(0xe4); }

  get pieces() { return { light: { n: 420, clips: 1 }, heavy: { n: 421, clips: 1 } }; }
}
