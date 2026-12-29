// `.asd` files: what happens at which moment of an animation, and the queue that plays clips.
// All times are frames of 1/60 second.

const MAGIC = 0x20445341; // "ASD "
const VERSION = 0x100; // the last byte may differ (0x2a75e0)
const HEADER = 12;
const AT_END = 2 ** 31;

const float = (view, at) => view.getFloat32(at, true);
const whole = (view, at) => view.getInt32(at, true);

/**
 * Events by number. Those without a name matter in fights only and keep their
 * plain `words`. 1 to 4 work for windows too (0x2a78a0), the rest is for
 * characters (0x2f4e10).
 */
const EVENTS = {
  1: { type: 'value', value: float },
  2: { type: 'jump', frame: float },
  3: { type: 'show', node: whole },
  4: { type: 'hide', node: whole },
  5: { type: 'flags', on: whole, bits: whole },
  9: { type: 'particles', id: whole, on: whole },
  10: { type: 'nodeParticles', node: whole, on: whole },
  15: { type: 'attach', node: whole, parent: whole },
  16: { type: 'prop', id: whole, on: whole },
  17: { type: 'propPosition', node: whole, x: float, y: float, z: float },
  18: { type: 'propRotation', node: whole, x: float, y: float, z: float },
  19: { type: 'propClip', slot: whole, speed: float, blend: float, loops: whole },
  20: { type: 'sound', id: whole, flags: whole, volume: float },
  21: { type: 'soundPosition', node: whole, x: float, y: float, z: float },
  24: { type: 'ghosts', on: whole },
  26: { type: 'moveTexture', node: whole, from: float, to: float },
  27: { type: 'trail', index: whole, on: whole },
};

const viewOf = (data) => (ArrayBuffer.isView(data)
  ? new DataView(data.buffer, data.byteOffset, data.byteLength)
  : new DataView(data));

function readEvent(view, at) {
  const number = view.getUint16(at, true);
  const count = view.getUint8(at + 2);
  const start = at + 4;
  const end = start + count * 4;
  if (end > view.byteLength) throw new Error(`damaged sequence: event at ${at}`);
  const layout = EVENTS[number];
  if (!layout) {
    const words = Array.from({ length: count }, (_, i) => view.getUint32(start + i * 4, true));
    return { event: { type: 'fight', number, words }, end };
  }
  const { type, ...fields } = layout;
  const names = Object.keys(fields);
  if (names.length !== count) throw new Error(`event ${number} with ${count} values`);
  const event = { type };
  names.forEach((name, i) => { event[name] = fields[name](view, start + i * 4); });
  return { event, end };
}

function readBlocks(view, at) {
  const blocks = [];
  for (let last = false; !last;) {
    const block = { frame: float(view, at), events: [] };
    const count = view.getUint16(at + 4, true);
    last = view.getUint8(at + 6) !== 0;
    at += 8;
    for (let i = 0; i < count; i += 1) {
      const { event, end } = readEvent(view, at);
      block.events.push(event);
      at = end;
    }
    blocks.push(block);
  }
  return blocks;
}

/**
 * Reads an `.asd` file. The result has one entry per animation file number: null,
 * or blocks `{ frame, events }` in the order they fire, which is not always by frame.
 * Frame 2 ** 31 is the end of the clip, however it comes. Below 0 is while it is mixed in.
 */
export function readSequence(data) {
  const view = viewOf(data);
  if (view.getUint32(0, true) !== MAGIC || view.getUint32(4, true) >>> 8 !== VERSION) throw new Error('not a sequence file');
  const count = view.getUint16(8, true);
  return Array.from({ length: count }, (_, i) => {
    const start = view.getUint32(HEADER + i * 4, true);
    return start ? readBlocks(view, start) : null;
  });
}

/** Fires the events of the clip that is playing. A block waits for the blocks before it. */
export class SequencePlayer {
  #sequences;
  #onEvent;
  #file = null;
  #events = [];
  #next = 0;
  #now = 0;

  /** `sequences` comes from `readSequence`. `onEvent` gets the event and its block's frame. */
  constructor(sequences, onEvent) {
    this.#sequences = sequences;
    this.#onEvent = onEvent;
  }

  /**
   * Fires what is due at `span.to`. A `jump` event changes the span and
   * gives true: the clip then plays up to `span.from` and goes on at `span.to` (0x2a7690).
   */
  advance(file, span) {
    const { to } = span;
    this.#moveTo(file, to);
    this.#fire(span);
    if (span.to !== to) return true;
    span.from = to;
    return false;
  }

  /** The clip is over or was dropped: fires the events whose frame is 2 ** 31 (0x2a7810). */
  finish() {
    if (this.#file === null) return;
    this.#seek(AT_END);
    this.#fire({ from: 0, to: 0 });
    this.#file = null;
  }

  /**
   * At exactly 0 the events begin anew, as in the original (0x2a7690): once a clip is mixed in, too, and not in a round that
   * begins later than at 0. No clip of the disc shows either.
   */
  #moveTo(file, frame) {
    if (file !== this.#file || frame === 0) {
      this.#file = file;
      this.#events = (this.#sequences[file] ?? [])
        .flatMap((block) => block.events.map((event) => ({ frame: block.frame, event })));
      this.#seek(frame > 0 ? frame : -Infinity);
    }
    this.#now = frame;
  }

  /** To the first block that is not before `frame` (0x2a7500). */
  #seek(frame) {
    const found = this.#events.findIndex((entry) => entry.frame >= frame);
    this.#next = found < 0 ? this.#events.length : found;
    this.#now = frame;
  }

  #fire(span) {
    let jumps = this.#events.length; // more than that would go round for ever
    while (this.#next < this.#events.length && this.#events[this.#next].frame <= this.#now) {
      const { frame, event } = this.#events[this.#next];
      this.#next += 1;
      if (event.type === 'jump' && jumps > 0) {
        jumps -= 1;
        span.from = frame;
        span.to = event.frame;
        this.#seek(event.frame);
      }
      this.#onEvent(event, frame);
    }
  }
}

const SHORTEST = 0.006; // not worth another round
const asItIs = (time) => time;
const MOST_ROUNDS = 1000; // in one step. Only a damaged file or script gets there

/**
 * Plays clips one after the other, as the game's animation object does
 * (0x288110), which counts in seconds instead. This only keeps time. What it needs to
 * know and to show goes through `host`:
 *
 * - `length(slot)`: how many frames the clip has, or 0 if there is none
 * - `begin(slot, blend)`: a clip starts, after `blend` frames of mixing with the pose before
 * - `show(frame, mode)`: pose the bones. Below 0 it is mixing. See `Skeleton` for the modes
 * - `glide(frames)`, if there: so many frames went by while a clip was mixed in. This comes after `show`
 * - `sequence`: a `SequencePlayer`, or nothing
 *
 * Fights need the very step in which something happens. They count in seconds as the original does, with `cut`
 * rounding every sum as it rounds, and `shortest` in seconds.
 */
export class ClipPlayer {
  #host;
  #cut;
  #shortest;
  #queue = [];
  #playing = false;
  #mixing = false;
  #started = false;

  /** Frames into the clip. Colour curves of the same slot follow it (0x2f6670, 0x34cc80). */
  time = 0;
  speed = 1;

  constructor(host, { cut = asItIs, shortest = SHORTEST } = {}) {
    this.#host = host;
    this.#cut = cut;
    this.#shortest = shortest;
  }

  /** The clip that plays, or null. The pose of the last frame stays when the queue is empty. */
  get current() {
    return this.#queue[0] ?? null;
  }

  /** The same once it has started, which it does in the next step (0x288ef0). */
  get running() {
    return this.#playing ? this.current : null;
  }

  /** What `wait` in a script waits for: nothing plays, or it would play for ever (0x2f1de0). */
  get done() {
    return !this.current || this.current.loops === -1;
  }

  /**
   * Puts a clip at the end of the queue (0x287e60). `end` 0 is the whole clip, `loops` -1
   * is for ever, and `restart` is where another round begins. Gives false if it can't be played.
   */
  add({ slot, speed = 1, blend = 0, loops = 0, start = 0, end = 0, restart = start }) {
    if (!this.#host.length(slot) || speed === 0 || blend < 0 || start < 0 || end < 0) return false;
    this.#queue.push({ slot, speed, blend, loops, start, end, restart });
    return true;
  }

  /**
   * What `<chranm>` does (0x2ead70): waits for the clips before it, but not for an
   * endless one. `direct` drops them all. So do other clips over an endless one
   * for `fighter`s, character types 4 and up.
   *
   * An endless clip gives way only once it has started, in the step after it was asked
   * for (0x288ef0). One that still waits its turn holds up all that come behind it.
   */
  request(clip, { direct = false, fighter = false } = {}) {
    const endless = this.#playing && this.current.loops === -1;
    if (direct || (fighter && endless)) this.clear();
    else if (endless) this.#pop();
    return this.add(clip);
  }

  clear() {
    while (this.#queue.length) this.#pop();
  }

  #pop() {
    this.#host.sequence?.finish();
    this.#queue.shift();
    this.#playing = false;
  }

  /** One step of the game, `frames` long. */
  update(frames = 1) {
    const cut = this.#cut;
    let left = 0;
    while (this.#queue.length) {
      const clip = this.#queue[0];
      let ended = false;
      const starting = !this.#playing;
      if (starting) {
        if (!this.#begin(clip)) continue;
      } else {
        // The step after a change of clip is what was left over plus a whole step.
        const step = cut(left + cut(cut(this.speed * clip.speed) * frames));
        if (step === 0) return;
        ({ left, ended } = this.#run(clip, this.time < 0 ? Math.abs(step) : step));
        if (this.#mixing && this.time > clip.start) this.#host.show(clip.start, 'start');
      }
      this.#mixing = this.time < 0;
      this.#host.show(this.time, starting || this.#mixing ? 'start' : 'move');
      // Also in the step it begins in, before what was left over (the end of 0x288110).
      if (this.#mixing) this.#host.glide?.(this.speed * clip.speed * frames);
      if (ended) this.#pop();
      else if (Math.abs(left) < this.#shortest) return;
    }
  }

  #begin(clip) {
    const length = this.#host.length(clip.slot);
    if (clip.end === 0 || clip.end > length) clip.end = length;
    if (clip.start >= clip.end) {
      this.#pop();
      return false;
    }
    if (!this.#started) clip.blend = 0;
    this.time = clip.blend > 0 ? -clip.blend : clip.start;
    this.#playing = true;
    this.#started = true;
    this.#host.begin(clip.slot, clip.blend);
    const span = { from: this.time, to: this.time };
    if (this.#fire(clip, span)) this.#host.show(span.to, 'jump');
    this.time = span.to;
    return true;
  }

  /** Moves the time on. Gives back what is left of the step once a clip is over. */
  #run(clip, step) {
    const cut = this.#cut;
    const forward = step > 0;
    const [first, last] = forward ? [clip.restart, clip.end] : [clip.end, clip.start];
    for (let round = 0; round < MOST_ROUNDS; round += 1) {
      const goal = cut(this.time + step);
      const past = forward ? goal > last : goal < last;
      const left = past ? cut(goal - last) : 0;
      const span = { from: this.time, to: past ? last : goal };
      if (this.#fire(clip, span)) {
        this.#host.show(span.from, this.#mixing ? 'start' : 'move');
        step = cut(step - cut(span.from - this.time));
        this.time = span.to;
        this.#host.show(this.time, 'jump');
        continue;
      }
      if (!past || clip.loops === 0) {
        this.time = span.to;
        return { left, ended: past };
      }
      if (clip.loops !== -1) clip.loops -= 1;
      this.#fire(clip, { from: this.time, to: first });
      this.#host.show(last, 'end');
      this.time = first;
      step = left;
    }
    return { left: 0, ended: false };
  }

  #fire(clip, span) {
    return this.#host.sequence?.advance(clip.slot, span) ?? false;
  }
}
