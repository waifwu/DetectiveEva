// The 3D behind the cutscenes and the staff roll: gets its files and the graphics card ready while
// the screen is still black, draws it, and lets go of everything afterwards.

import { Assets, filesOfCutscene } from '../engine/assets.mjs';
import { translatedPicture } from '../engine/translation.mjs';
import { PATIENCE, readDisc, readPicture } from './disc.mjs';
import { SceneView } from './three/scene-view.mjs';

const SLOW = 500; // ms until the player should hear about it
const LONGEST_FRAME = 100; // more means that the page was out of sight
const GONE = 5000; // ms without the graphics card until the player should hear about it
const NOWHERE = { camera: null };
const MOST_AHEAD = 2; // scenes and fights whose files wait for them
const LOOKS = 100; // ms between two looks whether the files of one ask for more
const LATEST = 300; // ms that a file waits for an idle moment

const pause = (ms) => new Promise((done) => { setTimeout(done, ms); });
const idle = () => (globalThis.requestIdleCallback
  ? new Promise((done) => { requestIdleCallback(done, { timeout: LATEST }); }) : pause(0));

/** To read a file takes a few ms, and the player is in the middle of something else. */
async function readLater(path) {
  const bytes = await readDisc(path, { priority: 'low' });
  await idle();
  return bytes;
}

export class Scenery {
  #view = null;
  #next = null; // the scene that is getting ready
  #used = false;
  #failed = false;
  #dark = 0; // ms without the graphics card
  #drawn = 0; // when it drew last
  #ahead = new Map(); // by name: the files of scenes and fights that may come

  #canDraw = null; // not known yet

  assets = new Assets(readDisc);

  /** Whether a fight can be played: nobody can do that unseen. It asks the browser before the first scene does. */
  get playable() {
    this.#canDraw ??= Boolean(document.createElement('canvas').getContext('webgl2'));
    return this.#canDraw && !this.broken;
  }

  /**
   * Whether there is no 3D. Known by the time the first scene is ready. The graphics card can also go later, and after
   * several crashes the browser doesn't give it back.
   */
  get broken() {
    return this.#failed || this.#dark > GONE;
  }

  /**
   * Loads the files of a scene or fight that may come next, `name`, for the `prepare` of the same name. `text` as there.
   * Nothing goes to the graphics card yet. Gives a promise for when all of it is there.
   */
  async load(name, text) {
    if (this.#ahead.has(name)) return;
    const assets = new Assets(readLater, (path) => this.#find(path));
    this.#ahead.set(name, assets);
    if (this.#ahead.size > MOST_AHEAD) this.#drop(this.#ahead.keys().next().value);
    const isOut = () => this.#ahead.get(name) !== assets; // it is on, or no longer near
    const script = await text;
    if (isOut()) return;
    const files = filesOfCutscene(script, assets);
    while (!files.ready) {
      await pause(LOOKS);
      if (isOut()) return;
    }
    const signs = files.handles.flatMap(({ data }) => data?.textures ?? []).map(({ name }) => translatedPicture(`3d/${name}`));
    const pictures = [...files.pictures, ...signs.filter(Boolean)]; // `SceneView` asks for them one model after the other
    await Promise.all(pictures.map((path) => readPicture(path, { priority: 'low' })));
  }

  /**
   * The handle of a file that one of those here has: scenes in a row have the same figures. It looks at who is here now,
   * because whoever kept a list of them would keep all their files, too.
   */
  #find(path) {
    for (const one of [this.assets, ...this.#ahead.values()]) {
      const handle = one.peek(path);
      if (handle) return handle;
    }
    return null;
  }

  #drop(name) {
    this.#ahead.get(name)?.forget();
    this.#ahead.delete(name);
  }

  /** What was loaded ahead isn't near any more. */
  forgetAhead() {
    for (const name of [...this.#ahead.keys()]) this.#drop(name);
  }

  /**
   * Gets ready what a script asks for: its text, or a promise of it. `sounds` is called with the numbers of its effects.
   */
  prepare(name, text, { sounds }) {
    this.clear();
    const ahead = this.#ahead.get(name);
    if (ahead) this.assets.adopt(ahead);
    this.#drop(name);
    this.#used = true;
    const next = { text, sounds, files: null, waited: 0, seen: performance.now() };
    this.#next = next;
    if (typeof text === 'string') return;
    next.text = null;
    text.then((found) => { next.text = found; });
  }

  /** The scene must not start yet. */
  get loading() {
    return this.#next !== null;
  }

  get slow() {
    return this.loading && this.#next.waited > SLOW;
  }

  /** Call this once a frame. It takes a few milliseconds while a scene is getting ready. */
  work() {
    const next = this.#next;
    if (!next) return;
    const now = performance.now();
    next.waited += Math.min(now - next.seen, LONGEST_FRAME);
    next.seen = now;
    if (!this.#view && !this.#failed) this.#open();
    const enough = next.waited > PATIENCE; // then it goes on without what is missing
    if (next.text === null && !enough) return;
    next.files ??= filesOfCutscene(next.text ?? '', this.assets);
    if (!next.files.ready && !enough) return;
    next.sounds?.(next.files.sounds);
    next.sounds = null;
    if (enough || this.#isWarm(next.files)) this.#next = null;
  }

  #isWarm({ handles, pictures }) {
    if (this.#failed) return true;
    return this.#view.lost || this.#view.warm(handles, pictures);
  }

  #open() {
    try {
      this.#view = new SceneView();
    } catch (error) {
      this.#giveUp(error);
    }
  }

  #giveUp(error) {
    console.warn(`3D scenes can't be drawn: ${error.message}`);
    this.#view = null;
    this.#failed = true;
  }

  /** As `SceneView.draw`: a canvas, or null if there is nothing to show. */
  draw(world, options) {
    const now = performance.now();
    this.#dark = this.#view?.lost ? this.#dark + Math.min(now - this.#drawn, LONGEST_FRAME) : 0;
    this.#drawn = now;
    try {
      return this.#view?.draw(world, options) ?? null;
    } catch (error) {
      this.#giveUp(error); // or the page would stop with it
      return null;
    }
  }

  /** Whether the last `draw` has made another picture. */
  get isNew() {
    return this.#view?.isNew ?? false;
  }

  /** Lets go of everything. Does nothing if that has happened already. */
  clear() {
    if (!this.#used) return;
    this.#used = false;
    this.#next = null;
    this.draw(NOWHERE);
    this.#view?.forget();
    this.assets.forget();
  }
}
