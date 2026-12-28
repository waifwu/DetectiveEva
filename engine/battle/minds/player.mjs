// The mind of whoever is played, number 1: from the controller to what the body is asked for (0x3391c0, vtable
// 0x4874e0). The fights with controls of their own have classes that override some of the handlers. A pause is for
// the page, and not in here. Addresses are the original's, SLPM_665.74.

import { AIR_STATE } from '../body.mjs';
import { rumbleOf } from '../cameras.mjs';
import { whatToGrab } from '../hold.mjs';
import { HOLD, SLOT, STATE } from '../states.mjs';
import { turnAlong, turned, turnOfYaw, wrap } from '../turns.mjs';
import { Lock } from './lock.mjs';
import { Mind } from './mind.mjs';

const DEAD_ZONE = 0.3;
const FAR_OUT = 0.9; // from here on he runs, and steps aside
const DRIFT = 3; // cm in a step, in the air
const CLOSE = 20; // cm. He doesn't turn to who is nearer
const LEAN = 0.3; // how much of a jump goes along the stick
const PICK = { out: 0.8, change: 0.5, cone: { spread: 60, step: 30 } }; // the right stick, for another target

const PUNCH = 0; // techniques
const KICK = 1;
const SPECIAL = 2;

const WALKS_ASIDE = [11, 12]; // clips
const RUNS_ASIDE = [16, 17];

const flat = ([x, , z]) => Math.hypot(x, z);

export class PlayerMind extends Mind {
  #ownPad;
  #canStrafe = false;
  #isPicking = false; // the right stick is out
  #picked = 0; // where it pointed at the last search

  lockOn;
  /** How far the left stick is out, 0 to 1.41. */
  out = 0;
  /** Where it points in the world, the other way round, as he looks along his own -z. */
  back = [0, 0, 0];
  /** The same as seen by him. */
  local = [0, 0, 0];
  /** 0 forward, 1 left, 2 right, 3 back, as seen by him. */
  direction = 0;

  /** `pad`: a controller of his own, for a second player. */
  constructor(owner, { pad = null } = {}) {
    super(owner);
    this.#ownPad = pad;
    this.lockOn = new Lock(owner);
  }

  get pad() { return this.#ownPad ?? this.arena.pad; }

  /** 0x3392c0. */
  start() {
    super.start();
    const { owner } = this;
    if (!this.#ownPad) this.arena.player = owner;
    this.#canStrafe = [WALKS_ASIDE, RUNS_ASIDE].some((slots) => slots.every((slot) => owner.hasClip(slot)));
  }

  /** 0x339380. */
  stop() {
    if (!this.#ownPad) this.arena.player = null;
  }

  /** 0x339f00. */
  onHitTaken(hit) {
    const rumble = rumbleOf(hit, this.arena.cmn);
    if (rumble) this.arena.pad.shake(rumble);
  }

  /** 0x3393c0. */
  onRemoved(other) {
    if (this.lockOn.target === other) this.lockOn.release();
  }

  // Its step (0x3393d0)

  think(dt) {
    super.think(dt);
    this.#readStick();
    this.lock(this.pad.held('lock'));
    if (this.arena.camera) this.arena.camera.lockTarget = this.lockOn.target;
    this.#act();
  }

  #readStick() {
    const [right, down] = this.pad.stick;
    const isOut = right * right + down * down > DEAD_ZONE ** 2;
    this.out = isOut ? Math.hypot(right, down) : 0;
    this.back = isOut ? turned(turnOfYaw(this.#yawOfView()), [right, 0, down]) : [0, 0, 0];
    const [x, y, z, w] = this.owner.turn;
    this.local = turned([-x, -y, -z, w], this.back);
    const [side, , along] = this.local;
    if (Math.abs(along) < Math.abs(side)) this.direction = side < 0 ? 2 : 1;
    else this.direction = along < 0 ? 3 : 0;
  }

  /** From the camera as it stands now, which is a step ahead of what is drawn. */
  #yawOfView() {
    const view = this.arena.camera?.view;
    return view ? Math.atan2(view.target[0] - view.eye[0], view.target[2] - view.eye[2]) : 0;
  }

  #act() {
    const { owner, pad } = this;
    if (owner.state === STATE.down) {
      if (['square', 'cross', 'circle', 'triangle'].some((button) => pad.held(button))) this.getUp();
    } else if (owner.state === STATE.jump || owner.state === STATE.holdJump) this.#drift();
    else if (owner.held) this.#useHeld();
    else if (!owner.holder) this.#useHands(); // no button helps against being held
  }

  #drift() {
    const { owner } = this;
    if (owner.air === AIR_STATE.falling) owner.want = owner.want.map((part, i) => part - this.back[i] * DRIFT);
    if (this.pad.pressed('cross')) this.airAttack();
  }

  /** It stays in his hands only as long as the button is held. */
  #useHeld() {
    const { owner, pad } = this;
    if (!pad.held('grab')) {
      owner.endHold();
      return;
    }
    owner.hold();
    this.move();
    if (owner.holdType === HOLD.lifted) {
      if (pad.held('circle')) this.guard();
      if (pad.pressed('triangle')) this.jump(pad.value('triangle'));
      if (pad.pressed('square')) this.throwIt();
    } else if (owner.holdType === HOLD.wrestling) {
      if (pad.pressed('square')) this.wrestleSquare();
      if (pad.pressed('cross')) this.wrestleCross();
      if (pad.pressed('triangle')) this.wrestleTriangle();
    }
  }

  /** The body takes the strongest of all that is asked for in one step. */
  #useHands() {
    const { owner, pad } = this;
    if (pad.held('circle')) {
      if (this.out < FAR_OUT) this.guard();
      else {
        if (pad.held('grab') && this.direction === 0) this.special();
        if (owner.nextState !== STATE.attack) this.step(this.direction);
      }
    }
    if (pad.pressed('square')) this.punch();
    if (pad.pressed('cross')) this.kick();
    if (pad.pressed('grab')) this.grab();
    if (owner.hasClip(SLOT.cower)) {
      if (pad.held('triangle')) this.cower();
    } else if (pad.value('triangle') > 0) this.jump(pad.value('triangle')); // held, he jumps again and again
    if (owner.nextState <= STATE.idle) this.move();
  }

  // Handlers, to be overridden. `guard`, `step(direction)` and `airAttack` are those of every mind

  /** `held`: the button for it (0x339bb0). */
  lock(held) {
    if (held) {
      if (this.pad.pressed('lock')) this.lockOn.begin();
      this.pickTarget();
    } else this.lockOn.release();
    this.lockOn.check();
  }

  /** The right stick points at another one, as seen in the picture. */
  pickTarget() {
    const [right, down] = this.pad.rightStick;
    if (Math.abs(right) <= PICK.out && Math.abs(down) <= PICK.out) {
      this.#isPicking = false;
      return;
    }
    const angle = Math.atan2(right, down);
    if (!this.#isPicking || Math.abs(angle - this.#picked) > PICK.change) {
      this.#picked = angle;
      this.lockOn.search(wrap((this.arena.camera?.yaw ?? 0) + angle - Math.PI), PICK.cone);
    }
    this.#isPicking = true;
  }

  /** Looks at the target at once. Whatever turn was going on goes on from there (0x339de0). */
  faceLock() {
    const { owner } = this;
    const [x, , z] = owner.position;
    const [toX, , toZ] = this.lockOn.target.position;
    if (Math.hypot(x - toX, z - toZ) >= CLOSE) owner.skeleton.rotation = turnAlong([x - toX, 0, z - toZ]);
  }

  /** 0x33a220. */
  punch() { this.#strike(PUNCH); }

  /** 0x33a280. */
  kick() { this.#strike(KICK); }

  /** While the last blow of the same kind asks for it, the button only lets the clip run on. */
  #strike(technique) {
    const { owner } = this;
    if (owner.chainWindow <= 0) owner.attack(technique);
    else if (owner.technique === technique) this.goOnWithChain();
  }

  /** Forward, with guard and grab held (0x339b70). */
  special() { this.owner.attack(SPECIAL); }

  /** Only for who has the clip (0x33a2e0). */
  cower() { this.owner.cower(); }

  /** `pressure`: 0 to 1 (0x33a2f0). */
  jump(pressure) {
    const { back } = this;
    const away = flat(back);
    const lean = Math.min(away, 1) * LEAN;
    const along = lean / (away || 1);
    this.leap([-back[0] * along, 1 - lean, -back[2] * along], (1 + pressure) / 2);
  }

  /** 0x33a400. */
  grab() {
    const { owner } = this;
    if (owner.chainSync() >= this.arena.cmn(0x54)) owner.grab(whatToGrab(owner));
  }

  /** 0x33a470. */
  throwIt() { this.owner.throwHeld(); }

  /** 0x33a480. */
  wrestleSquare() { this.owner.rideAttack(2); }

  /** 0x33a490. */
  wrestleCross() { this.owner.rideAttack(3); }

  wrestleTriangle() {}

  /** 0x33a4a0. */
  move() {
    const { owner } = this;
    const away = flat(this.local);
    if (away === 0) return;
    let { direction } = this;
    if (this.lockOn.target && this.#canStrafe) {
      if (owner.isFree) this.faceLock();
    } else if (!owner.held) {
      if (owner.isFree) this.turnFrom(this.back);
      direction = 0;
    }
    if (away < FAR_OUT) this.walk(direction);
    else this.run(direction);
  }

  /** 0x33a5f0. */
  getUp() {
    if (this.owner.air === AIR_STATE.ground) this.owner.getUp();
  }
}
