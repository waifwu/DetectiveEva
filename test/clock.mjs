// Sound for tests that run whole scenes: nothing can be heard, but everything takes as long as the real files do.
import { existsSync, readFileSync } from 'node:fs';
import { extname } from 'node:path';

import { Silence } from '../engine/story.mjs';
import { audioFile } from './files.mjs';

const SECOND = 60;
const lengths = new Map();

/** From the beginning of a FLAC file. */
function secondsOfFlac(data) {
  const rate = data.readUIntBE(18, 3) >> 4;
  return ((data[21] & 15) * 2 ** 32 + data.readUInt32BE(22)) / rate;
}

/** An Opus file says at its last page how many samples it has, at 48000 a second, and at its beginning how many to skip. */
function secondsOfOpus(data) {
  const skip = data.readUInt16LE(data.indexOf('OpusHead') + 10);
  return (Number(data.readBigInt64LE(data.lastIndexOf('OggS') + 6)) - skip) / 48000;
}

const WEBM_DURATION = Buffer.from([0x44, 0x89, 0x88]); // the element's name, and that 8 bytes follow

/** A WebM file says it at its beginning, in ms. */
const secondsOfWebm = (data) => data.readDoubleBE(data.indexOf(WEBM_DURATION) + WEBM_DURATION.length) / 1000;

const READERS = { '.flac': secondsOfFlac, '.opus': secondsOfOpus, '.webm': secondsOfWebm };

/** How long a sound is, in seconds. */
export const secondsOf = (file) => READERS[extname(file)](readFileSync(file));

/** The same in steps. */
export function lengthOf(file) {
  if (!lengths.has(file)) lengths.set(file, Math.ceil(Number((secondsOf(file) * SECOND).toFixed(3))));
  return lengths.get(file);
}

/** Who runs the scene adds 1 to `now` after every step. `log` has all that was started. */
export class Clock extends Silence {
  now = 0;
  log = [];
  #ends = new Map();
  #voiceStart = 0;
  #tune = null; // `{ n, start, stands }`, `stands` where it is in the pause of a fight

  #play(key, file, loop) {
    this.log.push(key);
    this.#ends.set(key, this.now + (loop ? Infinity : lengthOf(file)));
  }

  #playing(key) { return this.#ends.get(key) > this.now; }

  voice(name) {
    this.#play('voice', audioFile.voice(name));
    this.#voiceStart = this.now;
  }
  stopVoice() { this.#ends.delete('voice'); }
  voicePlaying() { return this.#playing('voice'); }
  voicePosition() { return this.voicePlaying() ? this.now - this.#voiceStart : -1; }
  music(n) {
    this.log.push('music');
    if (n !== this.#tune?.n) this.#tune = n ? { n, start: this.now, stands: null } : null;
  }

  /** It goes round for ever, in steps. */
  musicPosition() {
    if (!this.#tune) return -1;
    const { n, start, stands } = this.#tune;
    return stands ?? (this.now - start) % lengthOf(audioFile.music(n));
  }

  pauseAll() { if (this.#tune) this.#tune.stands = this.musicPosition(); }

  resumeAll() {
    if (this.#tune?.stands == null) return;
    this.#tune.start = this.now - this.#tune.stands;
    this.#tune.stands = null;
  }
  jingle(n) { this.#play('jingle', audioFile.music(n)); }
  stopJingle() { this.#ends.delete('jingle'); }
  jinglePlaying() { return this.#playing('jingle'); }
  sound(slot, n, { loop = false } = {}) { this.#play(slot, audioFile.effect(n), loop); }
  stopSound(slot) { this.#ends.delete(slot); }
  /** The slots of the effects that can be heard now. */
  get effects() { return [...this.#ends.keys()].filter((key) => Number.isInteger(key) && this.#playing(key)); }
  stopLoops() { for (const slot of this.effects) if (this.#ends.get(slot) === Infinity) this.stopSound(slot); }
  fadeEffects() { for (const slot of this.effects) this.stopSound(slot); }
  soundPlaying(slot) { return this.#ends.get(slot) !== Infinity && this.#playing(slot); }

  /** Fighters speak over the voices of the scripts. */
  speak(name) {
    const file = audioFile.voice(name);
    if (existsSync(file)) this.#play('speech', file);
  }
  speaking() { return this.#playing('speech'); }
}
