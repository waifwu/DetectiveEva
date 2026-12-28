// The angel that is only a sound, 214. In fights 5 and 6 nobody sees or hits it until the small wave of the fork makes
// it solid (0x31c4e0), and after each of its attacks it is gone again. In the music game it is another one (0x31cb10),
// which shares `HiddenAngel` with this one. Addresses are the original's, SLPM_665.74.

import { RESULT } from '../combat.mjs';
import { Fighter } from '../fighter.mjs';
import { STATE } from '../states.mjs';
import { effectFiles } from './effect-files.mjs';

const EFFECTS = [415, 416, 411, 413]; // of its clips, and 415 is also its answer to the large wave
const ANSWER = 415;
const WAVE = { n: 403, large: 1 }; // `large`: the clip of the one from a building
const CLIP = { appears: 62, dissolves: 63 };
const HINTS = { after: 5, first: 159, last: 161 }; // how many large waves, and the lines
const TEXT = 1; // kinds, as in `speech.mjs`
const BOTH = 3;
const NOBODY = -1;

/** What both have in common (its vtable is 0x486440). */
export class HiddenAngel extends Fighter {
  /** Not there: what that means is up to the class (+0x2c4). `gone` is something else, out of the world. */
  dissolved = true;
  #files; // of the effects, so that they are here in time

  /** 0x31c460. */
  constructor(world, options) {
    super(world, options);
    this.#files = EFFECTS.flatMap((n) => effectFiles(world.assets, n));
  }

  get loading() { return super.loading || this.#files.some(({ ready }) => !ready); }
}

export class SoundAngel extends HiddenAngel {
  #wantsGone = true;
  #isChanging = false; // from the start of clip 62 or 63 to its end
  #hasTold = false; // its mind knows of the wave that it is in
  #waves = 0; // large ones that it was told of
  #hint = null; // the next line, a number or null
  #rest = 0; // steps

  /** 0x31c660. The clips 62 and 63 make it seen and unseen. */
  setUp() {
    super.setUp();
    for (const { node } of this.layout.meshes) this.materials.set(node, { color: null, alpha: 0 });
    this.away = true;
    this.collides.move = false;
  }

  // Being hit

  /** Whether no blow reaches it, whoever strikes (0x31c820 without an attack). */
  get ignoresAll() { return this.dissolved || this.invincible || this.state === STATE.getUp; }

  /** 0x31c820. */
  ignoresHit(attacker, attack, mask) { return super.ignoresHit(attacker, attack, mask) || this.dissolved; }

  /** What goes through it is told to its mind too, once until it can hear again (0x31c6c0). */
  takeHit(attacker, mask) {
    const result = super.takeHit(attacker, mask);
    if (this.#isChanging || this.#hasTold || result !== RESULT.ignored) return result;
    this.mind?.onHitTaken({ attacker, victim: this, result: 0, blow: attacker.attackRecord().blow, real: 0, raw: 0 });
    if (attacker.n === WAVE.n && attacker.clip.slot === WAVE.large) this.#countWave();
    this.#hasTold = true;
    return result;
  }

  /** Whoever only strikes buildings is told in the end that the knee would be better. In fight 5 alone. */
  #countWave() {
    if (!this.words.has('soundevent')) return;
    this.#waves += 1;
    if (this.#waves >= HINTS.after && this.#hint === null && !this.world.fight?.speaking(BOTH, 0)) this.#hint = HINTS.first;
  }

  // Its step

  /** 0x31c850. */
  update(dt) {
    super.update(dt);
    this.#giveHint();
    this.#change();
    if (this.mind?.hears && this.state !== STATE.attack && !this.world.effects.some(({ n }) => n === ANSWER)) this.#hasTold = false;
  }

  /** Three lines, one after the other. Only the last one goes by itself. */
  #giveHint() {
    if (this.#rest > 0) {
      this.#rest -= 1;
      return;
    }
    if (this.#hint === null || this.#hint > HINTS.last) return;
    const line = this.#hint;
    if (!this.world.fight?.say({ line, kind: TEXT, speaker: NOBODY, autohide: line === HINTS.last })) return;
    this.#hint += 1;
    this.#rest = 1;
  }

  /** It is gone as soon as it begins to dissolve, but can be hit only once it has appeared. */
  #change() {
    const running = this.player?.current ? this.clip.slot : 0;
    if (!this.#isChanging) {
      if (running !== CLIP.appears && running !== CLIP.dissolves) return;
      this.#wantsGone = running === CLIP.dissolves;
      if (this.#wantsGone) this.dissolved = true;
      this.away = this.#wantsGone;
      this.collides.move = !this.#wantsGone;
      this.#isChanging = true;
      return;
    }
    if (running === (this.#wantsGone ? CLIP.dissolves : CLIP.appears)) return;
    if (!this.#wantsGone) {
      this.dissolved = false;
      this.away = false;
    }
    this.#isChanging = false;
  }
}
