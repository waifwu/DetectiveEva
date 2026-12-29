// A 2D canvas that is only drawn on when its picture is another one than before. While the player reads, nothing in it
// moves, and a canvas that is left alone costs the graphics card nothing.

const LONGEST = 60; // pictures that it goes without being drawn, in case the browser has lost what was on it

const isSame = (a, b) => a.length === b.length && a.every((one, i) => one === b[i]);

export class Sheet {
  #context;
  #calls = []; // `[name, value]` for what was set, `[name, true, ...values]` for what was called
  #shown = null; // those of the picture on the canvas
  #age = 0;

  constructor(context) {
    this.#context = context;
    context.canvas.addEventListener('contextrestored', () => { this.#shown = null; });
  }

  /** Stands in for the context: it writes down what it is told. It has nothing to read, and what it draws has to stay as it is. */
  pen = new Proxy({}, {
    get: (_, name) => (...values) => { this.#calls.push([name, true, ...values]); },
    set: (_, name, value) => {
      this.#calls.push([name, value]);
      return true;
    },
  });

  /** The picture is complete. `isNew`: something in it has changed that can't be seen from the calls, such as what is on a canvas. */
  show({ isNew = false } = {}) {
    const [calls, shown] = [this.#calls, this.#shown];
    this.#calls = [];
    this.#age += 1;
    const stays = !isNew && this.#age < LONGEST && calls.length === shown?.length && calls.every((call, i) => isSame(call, shown[i]));
    if (stays) return;
    this.#age = 0;
    this.#shown = calls;
    for (const [name, value, ...values] of calls) {
      if (typeof this.#context[name] === 'function') this.#context[name](...values);
      else this.#context[name] = value;
    }
  }
}
