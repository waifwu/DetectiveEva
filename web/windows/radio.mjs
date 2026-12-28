// Window 008: a portrait and a band with one line of text, for the radio in cutscenes and for all that is said in fights.
//
// The engine's `story.talk` says what it shows:
// - `x`, `y`, `portrait`, `portraitShown`, `bandShown`, `text`
// - `clips`: all that it has been asked to play so far, `{ slot, replace }` (0x345950)
// - `letters`: how solid each letter of `text` is, 0 to 1. Without it they are all there

import { Window } from '../../engine/windows.mjs';

export const RADIO = 8;
const TEXT = 300;
const BAND = 500; // behind the words

export class Radio {
  #screen;
  #talk = null;
  #played = 0; // how many of its clips
  #isNew = false; // none of them yet

  constructor(screen) {
    this.#screen = screen;
    this.window = new Window(RADIO, screen.desk.assets, { z: 300 });
    screen.windows.push(this.window);
  }

  /** `talk` null: nobody speaks. `text` and `letters` may differ from what the engine has. */
  show(talk, { text = talk?.text, letters = talk?.letters ?? null } = {}) {
    const { window } = this;
    if (talk !== this.#talk) {
      window.close().finish();
      this.#talk = talk;
      // Clips from before one that replaces them are not seen any more, for a window that comes later.
      this.#played = Math.max(0, talk?.clips.findLastIndex(({ replace }) => replace) ?? 0);
      this.#isNew = true;
    }
    if (!talk) return;
    const clips = talk.clips.slice(this.#played);
    if (clips.length && !window.isOpen) this.#screen.desk.add(window.open(), { hides: false });
    for (const { slot, replace } of clips) {
      window.play(slot, { replace: replace || this.#isNew });
      this.#isNew = false;
      this.#played += 1;
    }
    Object.assign(window, { x: talk.x, y: talk.y, portrait: talk.portrait });
    window.setText(TEXT, text);
    window.areas.get(TEXT).letterAlphas = letters;
    if (!talk.portraitShown) return; // its band may still be on the way out
    if (talk.bandShown) window.hiddenNodes.delete(BAND);
    else window.hiddenNodes.add(BAND);
  }
}
