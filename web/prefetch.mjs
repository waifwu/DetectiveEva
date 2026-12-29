// Loads what the story will ask for next while the player reads or chooses: pictures, voices, effects, music, and the files
// of the next cutscene or fight. engine/lookahead.mjs says what comes, the nearest first. Of that a window is kept
// loading, with the game's own loaders. So the scene finds it all where it looks for it. Two small things load at a time, and
// next to them a large one: a scene has up to 10 MB, and the pictures of the next lines must not wait for it. Tunes come after
// scenes and fights, because they stream: they start all the same, while a scene that isn't there holds the player up.
//
// The window is worked out anew whenever the player has something to read or to choose, and it moves on each time
// the story asks for a thing in it: a cutscene, in which nobody waits for the player, stays a window ahead, too.

import { needKey } from '../engine/lookahead.mjs';

/** How many of each kind the window holds. That is well inside of what `Pictures` and `Sound` keep. */
export const WINDOW = { picture: 12, voice: 8, effect: 6, jingle: 1, music: 1, scene: 1, fight: 1 };
/** Kinds that load side by side: how many at a time, and which of them go first. The others go by how near they are. */
const LANES = [
  { kinds: ['picture', 'voice', 'effect', 'jingle'], atOnce: 2 },
  { kinds: ['scene', 'fight', 'music'], first: ['scene', 'fight'], atOnce: 1 },
].map((lane) => ({ first: [], ...lane }));
const FEW = 24; // needs left, at which it looks further

export class Prefetcher {
  #look;
  #load;
  #wants;
  #needs = [];
  #places = new Map(); // by key: where in `#needs`
  #from = 0; // where the window starts
  #isWhole = true;
  #queue = [];
  #running = LANES.map(() => 0);
  #next = null; // the place to look from, once the look that is on is over
  #isLooking = false;
  #era = 0;

  /**
   * `look(place)` is that of `LookAhead.run`. `load` has a loader for each kind, which gets a name and gives a promise.
   * `wants(need)` can pass over one for now, such as voices while the player skips.
   */
  constructor({ look, load, wants = () => true }) {
    this.#look = look;
    this.#load = load;
    this.#wants = wants;
  }

  /** The end of what is known comes near, and there is more behind it. Not before the story has taken something of it. */
  get isShort() {
    return this.#from > 0 && !this.#isWhole && !this.#isLooking && this.#needs.length - this.#from < FEW;
  }

  /** The story stands here now, see `placeOf`. Gives a promise for when the window is worked out. */
  async ahead(place) {
    if (!place) return;
    this.#next = place;
    if (this.#isLooking) return;
    this.#isLooking = true;
    try {
      while (this.#next) await this.#lookFrom(this.#next);
    } finally {
      this.#isLooking = false; // also after an error, or nothing would be loaded ahead any more
    }
  }

  async #lookFrom(place) {
    const era = this.#era;
    this.#next = null;
    const { needs, isWhole } = await this.#look(place);
    if (era !== this.#era || this.#next) return; // the game has gone on meanwhile
    this.#needs = needs;
    this.#places = new Map(needs.map(({ key }, i) => [key, i]));
    this.#isWhole = isWhole;
    this.#from = 0;
    this.#plan();
  }

  /** The story has asked for this one. */
  took(kind, name) {
    const at = this.#places.get(needKey(kind, name));
    if (at === undefined || at < this.#from) return;
    this.#from = at + 1;
    this.#plan();
  }

  /** The story has ended. What is on its way still arrives. */
  clear() {
    this.#era += 1;
    this.#next = null;
    this.#needs = [];
    this.#places.clear();
    this.#from = 0;
    this.#isWhole = true;
    this.#queue = [];
  }

  /** What is in the window takes the place of what was still waiting. */
  #plan() {
    const room = { ...WINDOW };
    this.#queue = this.#needs.slice(this.#from).filter((need) => {
      if (!room[need.kind] || !this.#wants(need)) return false;
      room[need.kind] -= 1;
      return true;
    });
    this.#pump();
  }

  #pump() {
    LANES.forEach(({ kinds, first, atOnce }, lane) => {
      while (this.#running[lane] < atOnce) {
        const need = this.#queue.find(({ kind }) => first.includes(kind)) ?? this.#queue.find(({ kind }) => kinds.includes(kind));
        if (!need) break;
        this.#queue.splice(this.#queue.indexOf(need), 1);
        this.#running[lane] += 1;
        this.#loadOne(need, lane);
      }
    });
  }

  async #loadOne({ kind, name }, lane) {
    try {
      await this.#load[kind](name);
    } catch {
      // The story will ask again, and say what is missing.
    }
    this.#running[lane] -= 1;
    this.#pump();
  }
}
