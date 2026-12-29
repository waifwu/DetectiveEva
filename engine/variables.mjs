import { clip } from './source.mjs';

const FLAGS = 35000;
const NUMBERS = 128;
const STRINGS = 32;
const STRING_BYTES = 63;
// What the original keeps apart from the saves, for every playthrough together (0x354010).
const FINISHED = 14;
const [SEEN_FROM, SEEN_TO] = [19000, 30000]; // pictures seen, then messages read

/**
 * The game's memory: `f[]` on/off flags, `n[]` numbers, `s[]` strings.
 * A few negative indexes read live values instead (0x2c7660, 0x2c7690, 0x2c7720).
 */
export class Variables {
  constructor({ random = Math.random } = {}) {
    this.random = random;
    this.flags = new Uint8Array(FLAGS);
    this.numbers = new Int32Array(NUMBERS);
    this.strings = new Array(STRINGS).fill('');
    /** Script now running, read as `s[-1]`. */
    this.file = '';
    /** Picture now on screen, read as `n[-2]`. */
    this.picture = 0;
    this.numbers[21] = 2; // text speed
    this.numbers[22] = 2; // pause between lines in auto mode
  }

  flag(i) {
    return this.flags[i] ? 1 : 0;
  }

  setFlag(i, on) {
    if (i >= 0 && i < FLAGS) this.flags[i] = on ? 1 : 0;
  }

  number(i) {
    if (i === -1) return Math.floor(this.random() * 0x40000000);
    if (i === -2) return this.picture;
    if (i === -3) return -1;
    return this.numbers[i] ?? 0;
  }

  setNumber(i, value) {
    if (i >= 0 && i < NUMBERS) this.numbers[i] = value;
  }

  string(i) {
    if (i === -1) return this.file;
    return this.strings[i] ?? '';
  }

  setString(i, value) {
    if (i >= 0 && i < STRINGS) this.strings[i] = clip(value, STRING_BYTES);
  }

  /** What stays from one playthrough to the next. */
  get lasting() {
    const seen = [];
    for (let i = SEEN_FROM; i < SEEN_TO; i += 1) if (this.flags[i]) seen.push(i);
    return { finished: this.numbers[FINISHED], seen };
  }

  /** Adds it to what is here: a picture seen in any playthrough stays seen. */
  addLasting({ finished, seen }) {
    this.numbers[FINISHED] = Math.max(this.numbers[FINISHED], finished);
    for (const i of seen) if (i >= SEEN_FROM && i < SEEN_TO) this.flags[i] = 1;
  }

  save() {
    const flags = [];
    for (let i = 0; i < FLAGS; i += 1) { // a hint saves thousands of times
      if (i === SEEN_FROM) i = SEEN_TO;
      if (this.flags[i]) flags.push(i);
    }
    const numbers = {};
    this.numbers.forEach((value, i) => value && (numbers[i] = value));
    return { flags, numbers, strings: [...this.strings] };
  }

  load({ flags, numbers, strings }) {
    this.flags.fill(0);
    for (const i of flags) this.flags[i] = 1;
    this.numbers.fill(0);
    for (const [i, value] of Object.entries(numbers)) this.numbers[i] = value;
    this.strings = [...strings];
  }
}
