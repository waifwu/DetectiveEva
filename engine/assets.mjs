// The disc's 3D files. Asking for one gives a handle at once, and its `data` comes when it has loaded.

import { readAnimations } from '../formats/animation.mjs';
import { readCurves } from '../formats/curves.mjs';
import { readHits } from '../formats/hits.mjs';
import { notesOf, readModel } from '../formats/model.mjs';
import { readAttacks, readCharacters, readCommon } from '../formats/parameters.mjs';
import { readParticles } from '../formats/particles.mjs';
import { readSequence } from '../formats/sequence.mjs';
import { readInks, readPaints } from '../formats/toon.mjs';
import { splitCommand } from './arguments.mjs';
import { threeDigits, twoDigits } from './digits.mjs';
import {
  DEFAULT_CLIP, EFFECT_SET, LANDING_EFFECT, faceOf, filesOf, particlesOf, typeOf,
} from './figure.mjs';
import { PLACE_EFFECTS } from './place.mjs';
import { skipBlank } from './source.mjs';

const readPlace = (data) => ({ ...readModel(data), animations: readAnimations(data) });

/**
 * `read(path)` gives a file's bytes, null if the disc has no such file, or a promise of
 * either. Paths start in the folder `d/`. Without it every file is missing. `known(path)` can give the
 * handle that another one has of a file, see `peek`, so that it isn't read twice.
 *
 * Handles are `{ path, ready, missing, data }` and stay the same until `forget()`.
 */
export class Assets {
  #read;
  #known;
  #handles = new Map();
  #coming = new Map(); // the files on their way, with a promise for each

  constructor(read = () => null, known = () => null) {
    this.#read = read;
    this.#known = known;
  }

  /** How many files are on their way. */
  get waiting() {
    return this.#coming.size;
  }

  /** A promise for each of them, for when it is there or known to be missing. */
  get coming() {
    return [...this.#coming.values()];
  }

  /** The handle of a file that has been read already, or null. */
  peek(path) {
    const handle = this.#handles.get(path);
    return handle?.data ? handle : null;
  }

  /** Takes over the files of another one, also those on their way. */
  adopt(other) {
    for (const [path, handle] of other.#handles) this.#handles.set(path, handle);
    for (const [handle, coming] of other.#coming) this.#wait(handle, coming);
  }

  /** Drops everything. Who still has a handle can go on using it. */
  forget() {
    this.#handles.clear();
    this.#coming.clear();
  }

  model(n) { return this.#get(`chr/${threeDigits(n)}/mod/${threeDigits(n)}.rp2`, readModel); }

  inks(n) { return this.#get(`chr/${threeDigits(n)}/mod/${threeDigits(n)}.ink`, readInks); }

  paints(n) { return this.#get(`chr/${threeDigits(n)}/mod/${threeDigits(n)}.pnt`, readPaints); }

  hits(n) { return this.#get(`chr/${threeDigits(n)}/mod/${threeDigits(n)}.hat`, readHits); }

  clip(n, set, slot) { return this.#get(`chr/${threeDigits(n)}/a${twoDigits(set)}/${threeDigits(n)}_${threeDigits(slot)}.rp2`, readAnimations); }

  curves(n, set, slot) { return this.#get(`chr/${threeDigits(n)}/a${twoDigits(set)}/${threeDigits(n)}_${threeDigits(slot)}.han`, readCurves); }

  sequence(n, set) { return this.#get(`chr/${threeDigits(n)}/a${twoDigits(set)}/animseq.asd`, readSequence); }

  /** The data is that of `readModel`, with the place's clips as `animations`. */
  place(n) { return this.#get(`map/${threeDigits(n)}/${threeDigits(n)}.rp2`, readPlace); }

  placeCurves(n) { return this.#get(`map/${threeDigits(n)}/${threeDigits(n)}.han`, readCurves); }

  placeHits(n) { return this.#get(`map/${threeDigits(n)}/${threeDigits(n)}.hat`, readHits); }

  /** The `i`th way of a fight's camera, from 1. Only a few places have some. */
  placeRail(n, i) { return this.#get(`map/${threeDigits(n)}/railcam${twoDigits(i)}.han`, readCurves); }

  particles(n) { return this.#get(`ptd/${threeDigits(n)}.ptd`, readParticles); }

  window(n) { return this.#get(`win/${threeDigits(n)}/mod/${threeDigits(n)}.rp2`, readModel); }

  windowClip(n, slot) { return this.#get(`win/${threeDigits(n)}/a01/${threeDigits(n)}_${threeDigits(slot)}.rp2`, readAnimations); }

  windowCurves(n, slot) { return this.#get(`win/${threeDigits(n)}/a01/${threeDigits(n)}_${threeDigits(slot)}.han`, readCurves); }

  /** How the characters of types 3 and up are, by number. */
  traits() { return this.#get('prm/chrparam.hpd', readCharacters); }

  /** What attacks do, by number of the character and of the clip. */
  attacks() { return this.#get('prm/atkparam.hpd', readAttacks); }

  /** The values that all fights share, as a function of their place in the file. */
  common() { return this.#get('prm/cmnparam.hpd', readCommon); }

  #get(path, parse) {
    if (!this.#handles.has(path)) this.#handles.set(path, this.#known(path) ?? this.#load(path, parse));
    return this.#handles.get(path);
  }

  #load(path, parse) {
    const handle = { path, ready: false, missing: false, data: null };
    const finish = (bytes) => {
      try {
        handle.data = bytes ? parse(bytes) : null;
      } catch (error) {
        console.warn(`${path} can't be used: ${error.message}`);
      }
      handle.missing = handle.data === null;
      handle.ready = true;
    };
    const bytes = this.#read(path);
    if (typeof bytes?.then !== 'function') {
      finish(bytes);
      return handle;
    }
    this.#wait(handle, bytes.then(finish, (error) => {
      console.warn(`${path} didn't load: ${error.message}`);
      finish(null);
    }));
    return handle;
  }

  #wait(handle, coming) {
    this.#coming.set(handle, coming);
    coming.then(() => this.#coming.delete(handle));
  }
}

/** All tags of a script outside comments, as lists of words. Both sides of an `if` count. */
function* tagsOf(text) {
  for (let at = skipBlank(text, 0); at < text.length; at = skipBlank(text, at)) {
    if (text[at] === '<') {
      const { words, end } = splitCommand(text, at + 1);
      yield words;
      at = end;
    } else {
      at += 1;
    }
  }
}

function numberAfter(words, name) {
  const at = words.indexOf(name);
  const number = at < 0 ? NaN : Number.parseInt(words[at + 1], 10);
  return Number.isNaN(number) ? undefined : number;
}

/** Follows a cutscene's script and the files it asks for, because clips call for sounds, effects and particles. */
class CutsceneFiles {
  #assets;
  #open = []; // files that may ask for more
  #cast = [];
  #known = new Set();

  /** Paths below `d/`, of everything asked for so far, also of files that turn out not to exist. */
  files = new Set();
  /** The same as handles, for the page to get the models ready for drawing. */
  handles = [];
  /** Pictures below `d/` that are not inside a model: shading ramps, and faces for the bowling pins. */
  pictures = new Set();
  /** Numbers of sound effects, as `se` counts them. */
  sounds = new Set();

  constructor(text, assets) {
    this.#assets = assets;
    let current = null;
    for (const [command, ...words] of tagsOf(text)) {
      const n = numberAfter(words, 'n');
      if (command === 'chrmake' && n !== undefined) current = this.#make(n, words);
      else if (command === 'chrsel') current = this.#find(n, numberAfter(words, 'id'));
      else if (command === 'chranm' && current && n !== undefined) this.#clip(current, n);
      else if (command === 'chrpinface' && current) this.pictures.add(faceOf(numberAfter(words, 'id')));
      else if (command === 'mapmake' && n > 0) this.#place(n);
      else if (command === 'se' && n !== undefined) this.sounds.add(n);
    }
  }

  /** True once everything has come. Ask again now and then: files can ask for other files. */
  get ready() {
    for (let i = 0; i < this.#open.length;) {
      const { handle, follow } = this.#open[i];
      if (handle.ready) {
        this.#open.splice(i, 1);
        if (handle.data) follow(handle.data);
      } else {
        i += 1;
      }
    }
    return this.#open.length === 0;
  }

  #want(handle, follow = () => {}) {
    if (!handle || this.files.has(handle.path)) return;
    this.#note(handle);
    this.#open.push({ handle, follow });
  }

  #note(handle) {
    if (this.files.has(handle.path)) return;
    this.files.add(handle.path);
    this.handles.push(handle);
  }

  #find(n, id) {
    return this.#cast.find((one) => (n ?? one.n) === one.n && (id ?? one.id) === one.id) ?? null;
  }

  #make(n, words) {
    const id = numberAfter(words, 'id');
    const set = numberAfter(words, 'anm') ?? 0;
    const known = this.#find(n, id);
    const character = this.#character(n, set || known?.set || 0, words.includes('CCharacter'));
    if (!known) this.#cast.push({ ...character, id: id ?? -1 });
    else known.set = character.set;
    return known ?? this.#cast.at(-1);
  }

  #character(n, set, simple = false) {
    const type = typeOf(n, simple);
    const { model, inks, paints, hits, traits, sequence } = filesOf(this.#assets, n, set, type);
    this.#want(model, ({ clumps }) => {
      for (const { userData } of clumps.flatMap(({ frames }) => frames)) {
        for (const kind of particlesOf(notesOf(userData))) this.#want(this.#assets.particles(kind));
      }
    });
    this.#want(inks);
    this.#want(paints, (list) => {
      for (const { texture } of list) if (texture) this.pictures.add(`chr/${threeDigits(n)}/mod/${threeDigits(n)}/${texture}.png`);
    });
    this.#want(hits);
    this.#want(traits);
    this.#want(sequence);
    if (type >= 3) this.#effect(LANDING_EFFECT, [1]);
    if (n === 303) this.pictures.add(faceOf());
    const character = { n, set };
    if (type >= 4) this.#clip(character, DEFAULT_CLIP);
    return character;
  }

  #effect(n, slots) {
    const effect = this.#known.has(n) ? { n, set: EFFECT_SET } : this.#character(n, EFFECT_SET);
    this.#known.add(n);
    for (const slot of slots) this.#clip(effect, slot);
  }

  #clip({ n, set }, slot) {
    if (!(set > 0)) return;
    this.#want(this.#assets.clip(n, set, slot));
    this.#want(this.#assets.curves(n, set, slot));
    const sequence = this.#assets.sequence(n, set);
    this.#note(sequence);
    this.#open.push({ handle: sequence, follow: (clips) => this.#events(clips[slot] ?? []) });
  }

  #events(blocks) {
    let prop = null;
    for (const event of blocks.flatMap(({ events }) => events)) {
      if (event.type === 'sound') this.sounds.add(event.id);
      if (event.type === 'prop') {
        prop = event.id;
        this.#effect(prop, []);
      }
      if (event.type === 'propClip' && prop !== null) this.#effect(prop, [event.slot]);
    }
  }

  #place(n) {
    this.#want(this.#assets.place(n));
    this.#want(this.#assets.placeCurves(n));
    this.#want(this.#assets.placeHits(n));
    for (const { n: effect, slots } of PLACE_EFFECTS[n] ?? []) this.#effect(effect, slots);
  }
}

/**
 * Starts loading all that a cutscene will need, so that it can wait behind its black cover until
 * `ready`. Gives `{ ready, files, handles, pictures, sounds }`, which grow until then.
 */
export const filesOfCutscene = (text, assets) => new CutsceneFiles(text, assets);
