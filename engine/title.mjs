// What comes before the title menu: three company logos, then the title picture (0x35bb40).
// Call `update()` 60 times a second and draw `stage`.

const LOGOS = [1999, 1998, 1996]; // Broccoli, RenderWare, Headlock
const PICTURE = 1997;
const FADE = 60;

/** The numbers of all of them, in their order. */
export const TITLE_PICTURES = [...LOGOS, PICTURE];
const HOLD = 60;

/** It starts once the title menu has opened. */
export const TITLE_MUSIC = 2;

export class TitleScreen {
  constructor(stage) {
    this.stage = stage;
    this.shown = 0;
    this.hold = 0;
    /** True from the step in which the title picture comes out of the black: with it the menu starts to open. */
    this.opening = false;
    /** True once the picture is up. */
    this.ready = false;
    this.#next();
  }

  update() {
    this.stage.update();
    if (this.ready || this.stage.pictureBusy || this.stage.cover.level.busy) return;
    if (this.stage.pictureId === PICTURE) {
      if (this.stage.cover.closed) {
        this.stage.open(FADE);
        this.opening = true;
      } else this.ready = true;
    } else if (this.hold > 0) this.hold -= 1;
    else this.#next();
  }

  /** Goes straight to the title picture. The original makes you watch the logos. */
  skip() {
    if (this.ready) return;
    this.stage.showPicture(PICTURE, 'instant', 0);
    this.stage.open(0);
    this.stage.finish();
    this.opening = true;
    this.ready = true;
  }

  /** A game starts: the picture sinks into black, and then it is `gone`. */
  leave() {
    this.stage.close('black', FADE);
  }

  get gone() {
    const { cover } = this.stage;
    return this.ready && cover.closed && !cover.level.busy;
  }

  /** Each picture fades out before the next one fades in. The title comes out of black. */
  #next() {
    const picture = LOGOS[this.shown] ?? PICTURE;
    this.shown += 1;
    this.hold = HOLD;
    this.stage.showPicture(picture, 'step', FADE);
    if (picture === PICTURE) this.stage.close('black', FADE);
  }
}
