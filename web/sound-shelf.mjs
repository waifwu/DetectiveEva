// Decoded sounds, for as long as there is room for them: those that nobody has asked for the longest go first. One that has
// gone is loaded and decoded again when it is wanted. No page in here, so it runs in tests.

export class Shelf {
  #seconds; // of sound that it keeps
  #load;
  #sounds = new Map(); // by address, the one asked for last at the end: `{ loading, seconds }`, 0 until it is there
  #filled = 0;

  /** `load(url)` gives a promise of an `AudioBuffer`, or of null. */
  constructor(seconds, load) {
    this.#seconds = seconds;
    this.#load = load;
  }

  /** How much sound there is on it now, in seconds. */
  get filled() {
    return this.#filled;
  }

  /** A promise of the sound at an address, or of null if there is none. */
  get(url) {
    const sound = this.#sounds.get(url) ?? this.#begin(url);
    this.#sounds.delete(url);
    this.#sounds.set(url, sound);
    return sound.loading;
  }

  #begin(url) {
    const sound = { loading: null, seconds: 0 };
    sound.loading = this.#load(url).catch(() => null).then((buffer) => {
      if (!buffer) this.#sounds.delete(url); // the next one to ask tries again
      else {
        sound.seconds = buffer.duration;
        this.#filled += sound.seconds;
        this.#makeRoom(sound);
      }
      return buffer;
    });
    return sound;
  }

  /** `latest` has only just come, and stays however long it is. So do those that are still loading. */
  #makeRoom(latest) {
    for (const [url, sound] of this.#sounds) {
      if (this.#filled <= this.#seconds) return;
      if (sound === latest || !sound.seconds) continue;
      this.#sounds.delete(url);
      this.#filled -= sound.seconds;
    }
  }
}
