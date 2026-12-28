// The page over the whole screen. It is no setting: the player can leave it at any time with a key of the browser, and the
// browser allows it only at a click or a key press, so it can't come back by itself when the page is opened again.

export class FullScreen {
  /** False once the player has turned it off here. Then a phone doesn't take it up again by itself. */
  isWanted = true;

  /** False on an iPhone, for example. Then nothing offers it. */
  get isPossible() {
    return Boolean(document.fullscreenEnabled);
  }

  get isOn() {
    return Boolean(document.fullscreenElement);
  }

  async set(on) {
    this.isWanted = on;
    if (on === this.isOn || !this.isPossible) return;
    try {
      if (!on) {
        await document.exitFullscreen();
        return;
      }
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      // Where the browser can do so, Escape goes on opening the pause menu. Held down it still leaves the full screen.
      await navigator.keyboard?.lock?.(['Escape']);
    } catch (error) {
      console.warn(`The browser doesn't ${on ? 'open' : 'leave'} the full screen: ${error.message}`);
    }
  }

  toggle() {
    if (this.isPossible) this.set(!this.isOn);
  }
}
