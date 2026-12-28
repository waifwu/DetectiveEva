// The two sources of chance in a fight. The minds and the sync rate draw from a Mersenne twister, everything
// for the eye from the shared numbers that cutscenes use too (`sharedRandom`, 0x48a07c).

const SIZE = 624;
const AHEAD = 397;
const MIX = 0x9908b0df;
const LEFTMOST = 0x80000000;

/** The Mersenne twister of the program (MT19937). */
export class Dice {
  #state = new Uint32Array(SIZE);
  #next = SIZE;

  constructor(seed = 1) {
    this.seed(seed);
  }

  /** 0x27f700. The original takes the time of day. */
  seed(seed) {
    const state = this.#state;
    state[0] = seed;
    for (let i = 1; i < SIZE; i += 1) state[i] = Math.imul(state[i - 1] ^ (state[i - 1] >>> 30), 0x6c078965) + i;
    this.#next = SIZE;
  }

  /** The next number of 32 bits (0x27f8a0). */
  next() {
    if (this.#next >= SIZE) this.#stir();
    let x = this.#state[this.#next];
    this.#next += 1;
    x ^= x >>> 11;
    x ^= (x << 7) & 0x9d2c5680;
    x ^= (x << 15) & 0xefc60000;
    return (x ^ (x >>> 18)) >>> 0;
  }

  /** A whole number from 0 to n - 1 (0x27f610). Those that are too high are drawn again, so that all are as likely. */
  below(n) {
    if (!(n > 0)) return 0;
    const mask = n === 1 ? 0 : 0xffffffff >>> Math.clz32(n - 1);
    for (;;) {
      const x = (this.next() & mask) >>> 0;
      if (x < n) return x;
    }
  }

  #stir() {
    const state = this.#state;
    for (let i = 0; i < SIZE; i += 1) {
      const x = (state[i] & LEFTMOST) | (state[(i + 1) % SIZE] & ~LEFTMOST);
      state[i] = state[(i + AHEAD) % SIZE] ^ (x >>> 1) ^ (x & 1 ? MIX : 0);
    }
    this.#next = 0;
  }
}
