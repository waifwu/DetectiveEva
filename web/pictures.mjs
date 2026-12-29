// Loads the game's pictures. The engine gets a handle at once and waits for `ready`.

import { pictureAddress } from '../engine/translation.mjs';

const KEEP = 80;

const addressOf = (path) => pictureAddress(`tex/${path}`);

export class Pictures {
  #given = []; // weak references to all handles: the story may still show one that is no longer kept here

  constructor() {
    this.handles = new Map();
  }

  /** `path` is like `bg/008` or `std/001/002`. */
  get = (path) => {
    let handle = this.handles.get(path);
    if (handle) this.handles.delete(path); // put back at the end, as the newest
    else handle = this.#load(path);
    this.handles.set(path, handle);
    if (this.handles.size > KEEP) this.handles.delete(this.handles.keys().next().value);
    return handle;
  };

  /** The same ahead of time. Gives a promise for when it is there, or is known to be missing. */
  load = (path) => this.get(path).loaded;

  /** Pictures with words in them come in the other language, also those on the screen. Until then the old ones stay. */
  changeLanguage() {
    this.#given = this.#given.filter((one) => one.deref());
    for (const one of this.#given) {
      const handle = one.deref();
      if (handle && handle.address !== addressOf(handle.path)) this.#fill(handle);
    }
  }

  #load(path) {
    const handle = { path, address: '', image: null, ready: false, missing: false, width: 0, height: 0, loaded: null };
    this.#fill(handle);
    this.#given.push(new WeakRef(handle));
    return handle;
  }

  #fill(handle) {
    const address = addressOf(handle.path);
    const image = new Image();
    image.src = address;
    handle.address = address;
    if (!handle.ready) handle.image = image;
    handle.loaded = image.decode().then(
      () => {
        if (handle.address !== address) return; // the language has changed meanwhile
        Object.assign(handle, { image, ready: true, missing: false, width: image.naturalWidth, height: image.naturalHeight });
      },
      () => {
        if (handle.address !== address) return;
        if (!handle.ready) Object.assign(handle, { ready: true, missing: true }); // or the one in the other language stays
        if (this.handles.get(handle.path) === handle) this.handles.delete(handle.path); // the next one to ask tries again
      },
    );
  }
}
