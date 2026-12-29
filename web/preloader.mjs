// The screen before the logos: "Now loading", and a bar that shows how much of the start is there.

import { byId } from './dom.mjs';

export class Preloader {
  #screen = byId('preloader');
  #parts = [];

  /**
   * A part of the start, `weight` as large in comparison with the others. Name all of them before the first one gets on,
   * or the bar goes back. Gives a function that takes how much of it is done, from 0 to 1.
   */
  part(weight) {
    const part = { weight, done: 0 };
    this.#parts.push(part);
    return (done) => {
      part.done = Math.min(1, Math.max(part.done, done));
      this.#show();
    };
  }

  /** Everything is there: it fades away, and the game is seen behind it. */
  async leave() {
    this.#screen.classList.add('gone');
    await Promise.allSettled(this.#screen.getAnimations().map(({ finished }) => finished));
    this.remove();
  }

  remove() {
    this.#screen.hidden = true;
  }

  #show() {
    const sum = (list) => list.reduce((a, b) => a + b, 0);
    const done = sum(this.#parts.map((part) => part.weight * part.done)) / sum(this.#parts.map(({ weight }) => weight));
    this.#screen.style.setProperty('--done', done);
    this.#screen.ariaValueNow = Math.round(done * 100);
  }
}

/** Reads a JSON file of the server, and says on the way how much of it is there. */
export async function readJson(url, progress) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`the server answered ${response.status}`);
  const size = Number(response.headers.get('x-size')); // unpacked. The length of the answer is that of the packed file, if any
  let have = 0;
  const count = new TransformStream({
    transform(piece, out) {
      have += piece.byteLength;
      if (size) progress(have / size);
      out.enqueue(piece);
    },
  });
  const data = await new Response(response.body.pipeThrough(count)).json();
  progress(1);
  return data;
}

/** Loads the game's program, and says on the way how many of the files that the head of the page names are there. */
export async function loadProgram(url, progress) {
  const waiting = new Set([...document.querySelectorAll('link[rel="modulepreload"]')].map(({ href }) => href));
  const { size } = waiting;
  const watch = new PerformanceObserver((list) => {
    for (const { name } of list.getEntries()) waiting.delete(name);
    if (size) progress(1 - waiting.size / size);
  });
  watch.observe({ type: 'resource', buffered: true });
  try {
    return await import(url);
  } finally {
    watch.disconnect();
    progress(1);
  }
}

/** Waits for all of them, and says how many are there. One that fails counts, too: who needs it will say so. */
export async function countAll(promises, progress) {
  let have = 0;
  await Promise.all(promises.map(async (promise) => {
    await Promise.allSettled([promise]);
    have += 1;
    progress(have / promises.length);
  }));
  progress(1);
}
