// The music game of fight 4, what `<make MusicGameManager>` makes (0x3408b0): arrows come along a rail in time with a
// tune, and the right stick has to lean the way that each one points when it is in the ring. How well that goes decides
// how solid the sound angel is. The page draws `arrows` and `words` (web/windows/hud/tune.mjs).
//
// The clock is the place in the tune that is heard. Where nothing can be heard, the steps are counted instead.
// Addresses are the original's, SLPM_665.74.

import { cut } from './clock.mjs';

const SECOND = 60;
const TUNE = { n: 13, volume: 0.5, length: 3026 }; // `length` only counts where nothing is heard
const INTRO = 400 / SECOND; // the first clip of the rail, in seconds
const CELLIST = 6;
const ANGEL = 214;

const MOST = 12; // arrows and words at a time
const RING = Math.fround(277.2235); // where an arrow is at its own time
const START = -320.856; // where one waits for its window, out of sight
const PACE = Math.fround(2.24); // a step
const ZONE = { from: 265.309, to: Math.fround(280.639) };
const GONE = 392;
const AFTER = 10; // steps that an arrow stays once it was played
const FRESH = -1; // its time isn't running

const AT_REST = 0.3; // of the stick
const FAR = 0.9;
const JUDGEMENT = { none: 0, good: 1, great: 2, bad: 3, missed: 4 };
const NOTES = 2000; // the sounds of the cello from here on
const FADE = 1; // seconds

const WORD = { first: 1000, nearer: 1.5, time: 70, apart: 20, overlap: 50, pause: 2.5 };
const JUMP = 60; // steps. If the clock jumps further than that, the notes are looked up anew

/** 1 far to the left, 2 a little, 3 a little to the right, 4 far (0x342a70). */
function leverOf(lean) {
  if (lean > 0) return lean > FAR ? 4 : Number(lean < FAR) * 3;
  return lean < -FAR ? 1 : Number(lean > -FAR && lean < 0) * 2;
}

const isRight = (lever) => lever >= 3;

export class MusicGameManager {
  notes = []; // `{ lever, sound, frames, start }`, `lever` 0 for a rest
  /** On the way: `{ lever, x, glows }`, and what only this file needs. */
  arrows = [];

  #words = [];
  #next = 0; // of the notes
  #rail = null; // its entry in `fight.hud`, from the beginning of the fight to its end
  #isOver = false;
  #intro = INTRO;
  #hasExplained = false;
  #hasMusic = false;
  #isRunning = false;
  #last = -1; // seconds
  #counted = 0; // steps without a sound
  #cooldown = 0;
  #note = null; // the sound of the cello
  #noteLeft = 0;
  #isFading = false;
  #angel = null;

  constructor(arena) {
    this.arena = arena;
  }

  /** Those that are shown: `{ judgement, z }`. */
  get words() { return this.#words.filter(({ isShown }) => isShown); }

  get #fight() { return this.arena.fight; }

  /** 0x340db0. */
  update(dt) {
    if (this.#isOver) return;
    this.#dropArrows(dt);
    if (this.#rail?.closing) this.#stop();
    else if (this.#isRunning) this.#play(dt);
    else if (this.#fight?.phase === 'fight') this.#begin(dt);
    this.#passOn(dt);
  }

  // Before it begins

  #begin(dt) {
    this.#rail ??= this.#fight.hud.find(({ kind }) => kind === 'MusicGameManager') ?? { closing: false };
    if (!this.notes.length || !this.#fight.talk) return;
    if (this.#hasMusic) {
      this.#isRunning = this.#readClock(0) >= 0;
      return;
    }
    if (this.#intro > 0) this.#intro = cut(this.#intro - cut(dt / SECOND));
    if (!this.#hasExplained) {
      this.#fight.speech.hintsNow = true; // the fight stands still behind it
      this.#hasExplained = true;
    } else if (this.#intro <= 0) this.#startMusic();
  }

  /** Whatever plays yet ends first. */
  #startMusic() {
    const { audio } = this.arena;
    if (!((audio.musicPosition?.() ?? -1) < 0)) return;
    audio.music(TUNE.n, TUNE.volume, 0);
    this.#hasMusic = true;
  }

  /**
   * How far the tune is, in seconds, or below 0 while it hasn't begun. An audio player that can't be heard has no place
   * in it: null.
   */
  #readClock(dt) {
    const heard = this.arena.audio.musicPosition?.() ?? null;
    if (heard === null) this.#counted = (this.#counted + dt) % TUNE.length;
    else this.#counted = heard;
    return this.#counted / SECOND;
  }

  // While it runs

  #play(dt) {
    this.#endNote(dt);
    const now = this.#readClock(dt);
    if (now < 0) return;
    this.#findPlace(now);
    if (this.#cooldown > 0) this.#cooldown = cut(this.#cooldown - dt);
    for (const arrow of this.arrows) if (arrow.isReady) arrow.x = placeOf(arrow, now);
    this.#last = now;
    for (const arrow of this.arrows) arrow.isReady = true;
    this.#startWords(dt);
    if (!(this.#cellist?.hp > 0)) return;
    this.#judge();
    this.#makeArrows();
  }

  get #cellist() { return this.arena.characters.find(({ n }) => n === CELLIST) ?? null; }

  /**
   * From the beginning once the tune has come round. The original's music never jumps, but a browser's may: when it could
   * not start at once, for example.
   */
  #findPlace(now) {
    if (now < this.#last && this.#next >= this.notes.length) {
      this.#next = 0;
      return;
    }
    if (Math.abs(now - this.#last) * SECOND < JUMP || this.#last < 0) return;
    for (const arrow of this.arrows) arrow.left = 0;
    const next = this.notes.findIndex(({ start }) => placeOf({ start }, now) < ZONE.from);
    this.#next = next < 0 ? this.notes.length : next;
  }

  /** A rest has none (0x3417c0). */
  #makeArrows() {
    while (this.#next < this.notes.length && this.arrows.length < MOST) {
      const { lever, sound, start } = this.notes[this.#next];
      this.#next += 1;
      if (lever) {
        this.arrows.push({ lever, sound, start, x: START, glows: false, isReady: false, isJudged: false, left: FRESH });
      }
    }
  }

  /** At the beginning of a step (0x341400). */
  #dropArrows(dt) {
    this.arrows = this.arrows.filter((arrow) => {
      if (arrow.left < 0) return true;
      arrow.left -= dt;
      return arrow.left > 0;
    });
  }

  /** What the windows do in their own turn, after the manager. */
  #passOn(dt) {
    for (const arrow of this.arrows) if (arrow.x >= GONE) arrow.left = 0;
    for (const word of this.#words) if (word.isShown) word.left -= dt;
  }

  // Judging

  /** Where the stick is when an arrow comes into the ring. Neither sooner nor later counts (0x341bb0, 0x3429a0). */
  #judge() {
    const arrow = this.arrows.find(({ isReady, isJudged, left, x }) => (
      isReady && !isJudged && left < 0 && x >= ZONE.from && x <= ZONE.to));
    if (!arrow) return;
    arrow.isJudged = true;
    const [lean] = this.arena.pad.rightStick;
    if (Math.abs(lean) <= AT_REST) {
      this.#tell(JUDGEMENT.missed); // and it flies on
      return;
    }
    arrow.left = AFTER;
    const lever = leverOf(lean);
    if (lever === arrow.lever) this.#sound(arrow, JUDGEMENT.great);
    else if (isRight(lever) === isRight(arrow.lever)) this.#sound(arrow, JUDGEMENT.good);
    else this.#tell(JUDGEMENT.bad);
  }

  #sound(arrow, judgement) {
    arrow.glows = true;
    this.#note?.stop(0);
    this.#note = this.arena.audio.effect?.({ n: NOTES + arrow.sound, volume: 1 }) ?? null;
    this.#noteLeft = arrow.lever; // steps. It should have been the length of the note, but so it dies away at once
    this.#isFading = false;
    this.#tell(judgement);
  }

  /**
   * The original asks for a fade of one second in every step again, so that each takes away a sixtieth of what is left
   * (0x2b14c0).
   */
  #endNote(dt) {
    if (!this.#note || this.#isFading) return;
    this.#noteLeft -= dt;
    if (this.#noteLeft >= 0) return;
    this.#note.dieAway?.(FADE);
    this.#isFading = true;
  }

  /** The word for it, and the points of the angel, but not twice within three steps (0x341fe0). */
  #tell(judgement) {
    if (this.#cooldown > 0) return;
    const before = this.#words.at(-1);
    let delay = 0;
    if (before) delay = before.isShown ? Math.max(before.left - WORD.overlap, 0) : WORD.apart;
    this.#words.push({ judgement, z: before ? before.z - WORD.nearer : WORD.first, delay, isShown: false, left: 0 });
    if (this.#words.length === MOST) this.#words.shift();
    this.#cooldown = WORD.pause;
    if (!this.#angel || this.#angel.gone) this.#angel = this.arena.fighters.find(({ n, away }) => n === ANGEL && !away) ?? null;
    this.#angel?.hear?.(judgement);
  }

  /** And those that are over go (0x342230, 0x3423d0). */
  #startWords(dt) {
    for (const word of this.#words) {
      if (word.isShown) continue;
      if (word.delay > 0) word.delay -= dt;
      else Object.assign(word, { isShown: true, left: WORD.time });
    }
    this.#words = this.#words.filter(({ isShown, left }) => !isShown || left >= 0);
  }

  /** The fight is over. */
  #stop() {
    this.#isOver = true;
    this.arena.audio.music(0, 0, 0);
    this.#note?.stop(FADE * SECOND);
    this.arrows = [];
    this.#words = [];
  }
}

/** Where the arrow of a note is, `now` in seconds (0x3428d0). */
function placeOf({ start }, now) {
  return cut(RING - cut(cut(start - cut(now * SECOND)) * PACE));
}
