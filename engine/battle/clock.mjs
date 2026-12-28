// The clips of a fight, timed as the original times them. It counts seconds in single floats that its processor
// cuts off instead of rounding, so sixtieths add up to a little less than whole frames. Events and
// ends of clips come one step later than with exact numbers.

import { ClipPlayer } from '../../formats/sequence.mjs';

const SECOND = 60;
const SHORTEST = 0.0001; // seconds that are not worth another round (0x288110)

const single = new Float32Array(1);
const bits = new Int32Array(single.buffer);

/** The next single float towards 0. */
export function cut(x) {
  single[0] = x;
  if (Math.abs(single[0]) > Math.abs(x)) bits[0] -= 1;
  return single[0];
}

function inSeconds({ slot, speed = 1, blend = 0, loops = 0, start = 0, end = 0, restart = start }) {
  const [pace, mix, from, to, again] = [speed, blend, start, end, restart].map((frames) => cut(frames / SECOND));
  return { slot, speed: pace, blend: mix, loops, start: from, end: to, restart: again };
}

/** A `ClipPlayer` in seconds. Who asks gives and gets frames of 1/60 second. */
export class FightClips {
  #player;

  /**
   * `sequence`: the `SequencePlayer` with the events. `host`: `begin(slot, blend)`, `show(frame, mode)` and
   * `glide(frames)` as in `ClipPlayer`, `seconds(slot)` for the length of a clip, and
   * `fileOf(slot)`, because events go by the number of the file.
   */
  constructor(sequence, host) {
    this.#player = new ClipPlayer({
      length: (slot) => host.seconds(slot),
      begin: (slot, blend) => host.begin(slot, blend * SECOND),
      show: (time, mode) => host.show(time * SECOND, mode),
      glide: (seconds) => host.glide(seconds * SECOND),
      sequence: {
        finish: () => sequence.finish(),
        advance(slot, span) {
          const frames = { from: 0, to: cut(span.to * SECOND) };
          const jumps = sequence.advance(host.fileOf(slot), frames);
          span.from = jumps ? cut(frames.from / SECOND) : span.to;
          if (jumps) span.to = cut(frames.to / SECOND);
          return jumps;
        },
      },
    }, { cut, shortest: SHORTEST });
  }

  /** The first clip of the queue, or null. */
  get current() { return this.#player.current; }

  /** The same once it has started. */
  get running() { return this.#player.running; }

  get done() { return this.#player.done; }

  /** How fast all its clips go, 1 is normal. */
  get speed() { return this.#player.speed; }

  set speed(speed) { this.#player.speed = speed; }

  /** Frames into the clip, below 0 while it is mixed in. */
  get time() { return cut(this.#player.time * SECOND); }

  set time(frames) { this.#player.time = cut(frames / SECOND); }

  /** Frames in a step of the running clip, or null without one. */
  get pace() { return this.running && this.running.speed * SECOND; }

  set pace(speed) { if (this.running) this.running.speed = cut(speed / SECOND); }

  /** Puts a clip at the end of the queue (0x287e60). */
  add(clip) { return this.#player.add(inSeconds(clip)); }

  /** As `ClipPlayer.request`. */
  request(clip, options) { return this.#player.request(inSeconds(clip), options); }

  /** Drops them all. The running one still gives its last events. */
  clear() { this.#player.clear(); }

  update(dt) { this.#player.update(dt); }
}
