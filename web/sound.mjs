// Plays music, voices and effects through Web Audio. The engine gives times in
// frames at 60 per second and volumes from 0 to 1.

import { threeDigits, twoDigits } from '../engine/digits.mjs';
import { hearFrom } from './hearing.mjs';
import { Shelf } from './sound-shelf.mjs';
import { dropPlayer, playerFor } from './tune-player.mjs';

/**
 * How many seconds of decoded sound are kept. One takes 0.2 MB. The effects have room of their own, or the voices, of which
 * most are heard once, would push out the few sounds that menus and fights make again and again.
 */
const KEEP = { effects: 160, others: 120 };
const WAKING = 1000; // ms to wait for sound to come back before going on without it
const SAMPLE_TUNE = { volume: 0.4, frames: 30 }; // 0x2d7610
/** Effects from 1000 up are the battle sounds, and from 2000 up the notes of the cello (0x2b2760). */
const EFFECTS = [(n) => `sfx/a${n}`, (n) => `battle_sfx/b${n}`, (n) => `sfx/c${n}`];
const effectUrl = (n) => `/audio/${EFFECTS[Math.floor(n / 1000)](threeDigits(n % 1000))}.flac`;
const musicUrl = (n) => `/audio/music/${twoDigits(n)}.webm`; // made by tools/opus.mjs, like the voices
const voiceUrl = (name) => `/audio/voice/${encodeURIComponent(name)}.opus`;
const ADDRESSES = { voice: voiceUrl, effect: effectUrl, jingle: musicUrl };

const fetched = new Set(); // addresses

/** Has the browser put a sound into its store, while there is no `Sound`. Not for music, see `loadTune`. */
export async function fetchSound(kind, name) {
  const url = ADDRESSES[kind](name);
  if (fetched.has(url)) return;
  fetched.add(url);
  try {
    await (await fetch(url, { priority: 'low' })).arrayBuffer();
  } catch (error) {
    fetched.delete(url);
    throw error;
  }
}

const TUNES_AHEAD = 2;
const tunes = new Map(); // by address: players that load, and wait for `Sound.music`

/** Has a tune load ahead of time. The player that will play it does this itself. */
export function loadTune(n) {
  const url = musicUrl(n);
  if (tunes.has(url)) return;
  tunes.set(url, playerFor(url));
  if (tunes.size <= TUNES_AHEAD) return;
  const [oldest, unused] = tunes.entries().next().value;
  tunes.delete(oldest);
  dropPlayer(unused);
}

function takePlayer(url) {
  const player = tunes.get(url);
  tunes.delete(url);
  if (player && !player.error) return player;
  if (player) dropPlayer(player);
  return playerFor(url);
}

/** A voice, effect or jingle. It counts as playing from the moment it is asked for. */
class Shot {
  constructor(sound, url, out, { loop = false, volume = 1, fadeIn = 0, held = sound.held || sound.paused, at = null } = {}) {
    const { context } = sound;
    /** Where it is in the world: `{ point, gain, pan }` with its own nodes, or null for one that is everywhere as loud. */
    this.place = at && { point: at, gain: new GainNode(context), pan: new StereoPannerNode(context) };
    this.context = context;
    this.loop = loop;
    this.volume = volume;
    this.ended = false;
    this.held = held;
    this.at = 0; // seconds in, while held
    this.source = null;
    this.gain = new GainNode(context, { gain: fadeIn ? 0 : volume });
    if (this.place) {
      sound.locate(this);
      this.gain.connect(this.place.gain).connect(this.place.pan).connect(out);
    } else this.gain.connect(out);
    sound.buffer(url).then((buffer) => {
      if (this.ended) return;
      if (!buffer) {
        this.#end();
        return;
      }
      this.buffer = buffer;
      if (!this.held) this.#play();
      if (fadeIn) this.setVolume(volume, fadeIn);
    });
  }

  #play() {
    const { context, buffer, loop } = this;
    const source = new AudioBufferSourceNode(context, { buffer, loop });
    source.connect(this.gain);
    source.onended = () => {
      if (this.source === source) this.#end();
    };
    source.start(0, this.at);
    this.source = source;
    this.began = context.currentTime - this.at;
  }

  /** Nothing comes from it any more. */
  #end() {
    this.ended = true;
    this.gain.disconnect();
    this.place?.pan.disconnect();
  }

  /** Stops where it is until `hold(false)`. */
  hold(held) {
    if (this.ended || held === this.held) return;
    this.held = held;
    if (!held && this.buffer) this.#play();
    if (!held || !this.source) return;
    const { source, buffer } = this;
    const played = this.context.currentTime - this.began;
    this.at = this.loop ? played % buffer.duration : Math.min(played, buffer.duration);
    this.source = null;
    source.stop();
  }

  /** Seconds heard so far. */
  get position() {
    return this.source ? this.context.currentTime - this.began : this.at;
  }

  setVolume(volume, frames) {
    this.volume = volume;
    ramp(this.context, this.gain.gain, volume, frames);
  }

  /** Loses all but a third of its sound in every `seconds`, for the notes of the cello. It ends with its file. */
  dieAway(seconds) {
    const { gain: { gain }, context: { currentTime } } = this;
    gain.cancelScheduledValues(currentTime);
    gain.setTargetAtTime(0, currentTime, seconds);
  }

  stop(frames = 0) {
    if (this.ended) return;
    if (!this.source) { // it is held, or still loads
      this.#end();
      return;
    }
    this.ended = true;
    ramp(this.context, this.gain.gain, 0, Math.max(frames, 1));
    this.source.stop(this.context.currentTime + Math.max(frames, 1) / 60);
  }
}

const STALE = 3; // frames. Some browsers say only 25 times a second how far a tune is

/** How far the tune is, in frames, `at` a time in ms. In between it goes on by itself, but never far from what the player says. */
function heardNow({ player, heard }, at) {
  const said = player.currentTime * 60;
  if (!heard || player.paused || !said) return { position: said, at };
  const guess = heard.position + ((at - heard.at) / 1000) * 60;
  return { position: Math.min(Math.max(guess + (said - guess) * 0.05, said - 1), said + STALE), at };
}

function ramp(context, param, to, frames) {
  const now = context.currentTime;
  const from = param.value;
  param.cancelScheduledValues(now);
  param.setValueAtTime(from, now);
  param.linearRampToValueAtTime(to, now + Math.max(frames, 1) / 60);
}

export class Sound {
  #samples = {}; // `voice` and `effect` as shots, and the tune from `before` them. In the pause of a fight that is `parked`
  #refused = false; // the browser wants a click or key press before it plays the tune

  /** Make this from a click or key press, or the browser keeps it silent. */
  constructor(levels) {
    this.context = new AudioContext();
    this.groups = {};
    for (const name of ['music', 'voice', 'effects']) {
      this.groups[name] = new GainNode(this.context, { gain: levels[name] });
      this.groups[name].connect(this.context.destination);
    }
    this.shelves = { effects: new Shelf(KEEP.effects, this.#decode), others: new Shelf(KEEP.others, this.#decode) };
    this.slots = new Map();
    this.loose = new Set(); // effects that have no slot
    this.speech = null;
    this.battleSpeech = null; // what a fighter says, next to the voices of the scripts
    this.camera = null; // where a fight is heard from
    this.spoken = null; // the last voice of the story, `{ name, volume }`
    this.shortTune = null;
    this.tune = null;
    this.leavingTune = null; // still fading out
    this.hidden = false; // the page is out of sight
    this.asleep = false; // the same, and for a moment after it comes back
    this.held = false; // a panel is open over the story
    this.paused = false; // a fight is, and then the music stands, too
    /** Hears what the scripts ask for: `(kind, name)`, as in engine/lookahead.mjs. */
    this.onask = () => {};
  }

  /** Loads a sound of the scripts ahead of time. Gives a promise. */
  loadAhead(kind, name) {
    return this.buffer(ADDRESSES[kind](name));
  }

  setLevel(group, level) {
    ramp(this.context, this.groups[group].gain, level, 2);
  }

  /**
   * At every click and key press. Some first keys, such as Escape, don't let sound start: a later one does. And some
   * browsers want one for every tune, but a story starts its music between them. After a phone call or an alarm Safari
   * calls the sound 'interrupted', and not 'suspended'.
   */
  wake() {
    if (this.context.state !== 'running') this.setAsleep(false);
    else if (this.#refused) this.#playTune();
  }

  /** Stops everything while the page is out of sight, then carries on. */
  setAsleep(asleep) {
    clearTimeout(this.waking);
    this.hidden = asleep;
    if (asleep) {
      this.asleep = true;
      this.tune?.player.pause();
      this.context.suspend();
      return;
    }
    // Sound starts again a moment after the page does. Until then nothing has ended.
    const awake = () => { this.asleep = this.hidden; }; // it may be out of sight again by then
    this.waking = setTimeout(awake, WAKING);
    this.context.resume().then(awake, awake);
    this.#playTune();
  }

  /** Voices, effects and tunes that play once wait with the story. Other music goes on. */
  hold(held) {
    if (held === this.held) return;
    this.held = held;
    this.#holdShots(held || this.paused);
    if (!held) this.#playTune();
    else if (this.tune && !this.tune.player.loop) this.tune.player.pause();
  }

  #holdShots(held) {
    const shots = [this.speech, this.battleSpeech, this.shortTune, ...this.slots.values(), ...this.loose];
    for (const shot of shots) shot?.hold(held);
  }

  /** The pause of a fight: everything stands, the music too (0x346cf0). */
  pauseAll() {
    this.paused = true;
    this.#holdShots(true);
    this.tune?.player.pause();
  }

  resumeAll() {
    if (!this.paused) return;
    this.endSamples();
    this.paused = false;
    this.#holdShots(this.held);
    this.#playTune();
  }

  #playTune() {
    const { tune, hidden, held, paused } = this;
    this.#refused = false;
    if (!tune || tune.next || !tune.player.src || hidden || (held && !tune.player.loop) || (paused && !tune.isSample)) return;
    if (tune.player.ended) return; // it plays once, and would begin anew
    tune.player.play().catch(({ name }) => { this.#refused = name === 'NotAllowedError'; });
  }

  #decode = async (url) => {
    const response = await fetch(url);
    return response.ok ? this.context.decodeAudioData(await response.arrayBuffer()) : null;
  };

  buffer(url) {
    const { effects, others } = this.shelves;
    return (url.includes('sfx/') ? effects : others).get(url);
  }

  /** With no working sound output nothing ever ends, so nothing counts as playing. */
  #playing(shot) {
    return Boolean(shot && !shot.ended && (this.asleep || this.context.state === 'running'));
  }

  voice(name, volume) {
    this.onask('voice', name);
    this.#speak(name, { volume });
    this.spoken = { name, volume };
  }

  /** Says a line again, also while the story is held. It takes the place of a voice that waits (0x2ba520). */
  voiceAgain({ name, volume }) {
    this.#speak(name, { volume, held: false });
  }

  #speak(name, options) {
    this.stopVoice();
    this.speech = new Shot(this, voiceUrl(name), this.groups.voice, options);
  }

  stopVoice() {
    this.speech?.stop();
    this.speech = null;
  }

  voicePlaying() {
    return this.#playing(this.speech);
  }

  /** What a fighter says (0x2f2d70). It comes on top of the voices of the scripts, and ends only what one said before. */
  speak(name) {
    this.battleSpeech?.stop();
    this.battleSpeech = new Shot(this, voiceUrl(name), this.groups.voice);
  }

  speaking() {
    return this.#playing(this.battleSpeech);
  }

  /** How far the voice has got, in frames, or -1 with none. */
  voicePosition() {
    return this.voicePlaying() ? this.speech.position * 60 : -1;
  }

  /** A tune that follows another with a fade starts once the fade is over (0x2b1260). */
  music(n, volume, frames, loop = true) {
    this.onask('music', n);
    if (this.tune?.n === n) {
      this.tune.player.loop = loop;
      this.musicVolume(volume, frames);
      return;
    }
    const wait = this.#clearPlayer(n, frames);
    if (!n) return;
    // Music is long, so it streams instead of being unpacked whole.
    const player = takePlayer(musicUrl(n));
    player.loop = loop;
    const gain = new GainNode(this.context, { gain: volume });
    new MediaElementAudioSourceNode(this.context, { mediaElement: player }).connect(gain).connect(this.groups.music);
    const tune = { n, volume, player, gain, next: null };
    this.tune = tune;
    player.addEventListener('source', () => { if (this.tune === tune) this.#playTune(); }, { once: true });
    if (wait > 0) {
      tune.next = setTimeout(() => {
        tune.next = null;
        this.#playTune();
      }, wait);
    } else this.#playTune();
  }

  /**
   * How far the music has got in the player's ears, in frames, or -1 with none. Null: there is some, but it can't be heard.
   * The music game of fight 4 goes by it (0x340db0).
   */
  musicPosition() {
    const { tune, context } = this;
    if (!tune || tune.next) return -1;
    if (this.asleep) return tune.heard?.position ?? 0;
    if (context.state !== 'running' || this.#refused || tune.player.error) {
      tune.heard = null;
      return null;
    }
    tune.heard = heardNow(tune, performance.now());
    return Math.max(0, tune.heard.position - ((context.baseLatency ?? 0) + (context.outputLatency ?? 0)) * 60);
  }

  /** Tunes and jingles share one player (0x2b2100). Returns the ms until it is free for `n`. */
  #clearPlayer(n, frames) {
    const { tune, leavingTune } = this;
    if (tune?.next) {
      clearTimeout(tune.next);
      dropPlayer(tune.player);
      tune.gain.disconnect();
      this.tune = null;
      if (n && frames && leavingTune) return leavingTune.endsAt - performance.now();
    } else if (tune) {
      this.#dropTune(frames);
      return (frames / 60) * 1000;
    } else if (this.jinglePlaying()) {
      this.stopJingle(frames);
      return (frames / 60) * 1000;
    }
    if (n) leavingTune?.end();
    return 0;
  }

  /** Jingles too, as they share the player. */
  musicVolume(volume, frames) {
    this.shortTune?.setVolume(volume, frames);
    if (!this.tune) return;
    this.tune.volume = volume;
    ramp(this.context, this.tune.gain.gain, volume, frames);
  }

  /** Fades the music out, until `restartMusic` (0x2b20e0). */
  hushMusic(frames) {
    if (this.tune) ramp(this.context, this.tune.gain.gain, 0, frames);
  }

  /** The same tune from its beginning, at its volume, without a fade (0x2b2230). */
  restartMusic() {
    const { tune } = this;
    if (!tune) return;
    tune.player.currentTime = 0;
    ramp(this.context, tune.gain.gain, tune.volume, 1);
  }

  /** Fades the tune out. One that was already fading makes way at once. */
  #dropTune(frames) {
    this.leavingTune?.end();
    const { tune } = this;
    this.tune = null;
    if (!tune) return;
    ramp(this.context, tune.gain.gain, 0, frames);
    const end = () => {
      clearTimeout(timer);
      dropPlayer(tune.player);
      tune.gain.disconnect();
      if (this.leavingTune === tune) this.leavingTune = null;
    };
    const length = (frames / 60) * 1000;
    const timer = setTimeout(end, length + 50);
    this.leavingTune = Object.assign(tune, { end, endsAt: performance.now() + length });
  }

  /** Takes the place of the music at once. */
  jingle(n, volume) {
    this.onask('jingle', n);
    this.#clearPlayer(n, 0);
    this.shortTune = new Shot(this, musicUrl(n), this.groups.music, { volume });
  }

  stopJingle(frames = 10) {
    this.shortTune?.stop(frames);
    this.shortTune = null;
  }

  jinglePlaying() {
    return this.#playing(this.shortTune);
  }

  sound(slot, n, options) {
    this.onask('effect', n);
    this.stopSound(slot, 0);
    const shot = new Shot(this, effectUrl(n), this.groups.effects, options);
    this.slots.set(slot, Object.assign(shot, { n }));
  }

  /** From now on sounds with a place are heard from `camera`, `{ eye, target, roll }`. Call it for every picture of a fight. */
  listenFrom(camera) {
    this.camera = camera;
    for (const shot of this.loose) if (shot.place && !shot.ended) this.locate(shot, 1);
  }

  /** For `Shot`: how loud it is here, and from which side. */
  locate({ place: { point, gain, pan } }, frames = 0) {
    const heard = this.camera ? hearFrom(this.camera, point) : { gain: 1, pan: 0 };
    if (frames) {
      ramp(this.context, gain.gain, heard.gain, frames);
      ramp(this.context, pan.pan, heard.pan, frames);
    } else {
      gain.gain.value = heard.gain;
      pan.pan.value = heard.pan;
    }
  }

  /**
   * The sounds that movements make: once, and any number of them together. Those of a `menu` don't wait with the story.
   * `at`: where in the world of a fight it comes from, `[x, y, z]`, or null. Gives back the sound, to stop it before its end.
   */
  effect({ n, volume, menu = false, at = null }) {
    if (menu) return new Shot(this, effectUrl(n), this.groups.effects, { volume, held: false });
    for (const shot of this.loose) if (shot.ended) this.loose.delete(shot);
    const shot = new Shot(this, effectUrl(n), this.groups.effects, { volume, at });
    this.loose.add(shot);
    return shot;
  }

  /**
   * Lets the player hear how loud a group is, also while the story is held (0x2d7610). `what` is the name of a voice, or
   * the number of an effect or a tune.
   */
  sample(group, what) {
    if (group === 'voice') {
      this.voiceAgain({ name: what, volume: 1 });
      this.#samples.voice = this.speech;
    } else if (group === 'effects') {
      this.#samples.effect?.stop();
      this.#samples.effect = new Shot(this, effectUrl(what), this.groups.effects, { held: false });
    } else {
      if (this.paused) {
        this.#sampleInPause(what);
        return;
      }
      const { n = 0, volume = 0, player } = this.tune ?? {};
      this.#samples.before ??= { n, volume, loop: player?.loop };
      this.music(what, SAMPLE_TUNE.volume, SAMPLE_TUNE.frames);
    }
  }

  /** The tune of the fight waits aside, and goes on from where it is: in fight 4 the notes come with it. */
  #sampleInPause(what) {
    if (!this.tune?.isSample) {
      this.#samples.parked = { tune: this.tune };
      this.tune = null;
    }
    this.music(what, SAMPLE_TUNE.volume, SAMPLE_TUNE.frames);
    this.tune.isSample = true;
    this.#playTune();
  }

  /** The samples stop, and the music from before comes back (0x2d7020). */
  endSamples() {
    const { voice, effect, before, parked } = this.#samples;
    this.#samples = {};
    voice?.stop();
    effect?.stop();
    if (parked) {
      this.#clearPlayer(0, SAMPLE_TUNE.frames);
      this.tune = parked.tune;
    } else if (before) this.music(before.n, before.volume, SAMPLE_TUNE.frames, before.loop);
  }

  /** Loads effects ahead of time. */
  prepare(numbers) {
    for (const n of numbers) this.buffer(effectUrl(n));
  }

  #stopLoose(frames) {
    for (const shot of this.loose) shot.stop(frames);
    this.loose.clear();
  }

  soundVolume(slot, volume, frames) {
    this.slots.get(slot)?.setVolume(volume, frames);
  }

  stopSound(slot, frames) {
    this.slots.get(slot)?.stop(frames);
    this.slots.delete(slot);
  }

  stopLoops() {
    for (const [slot, { loop }] of [...this.slots]) if (loop) this.stopSound(slot, 0);
  }

  fadeEffects(frames) {
    for (const slot of [...this.slots.keys()]) this.stopSound(slot, frames);
    this.#stopLoose(frames);
  }

  soundPlaying(slot) {
    const shot = this.slots.get(slot);
    return this.#playing(shot) && !shot.loop;
  }

  stopAll() {
    this.#samples.before = null;
    this.endSamples();
    this.paused = false;
    this.battleSpeech?.stop();
    this.battleSpeech = null;
    this.stopVoice();
    this.#clearPlayer(0, 10);
    this.fadeEffects(0);
  }

  /** Music and looping effects, to start again when a save is loaded. */
  save() {
    const loops = [...this.slots].filter(([, shot]) => shot.loop && !shot.ended);
    return {
      music: this.tune && { n: this.tune.n, volume: this.tune.volume },
      loops: loops.map(([slot, { n, volume }]) => ({ slot, n, volume })),
    };
  }

  load(state) {
    if (!state) return;
    if (state.music) this.music(state.music.n, state.music.volume, 0);
    for (const { slot, n, volume } of state.loops) this.sound(slot, n, { loop: true, volume });
  }
}
