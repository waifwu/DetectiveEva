// Runs the staff roll script (`str/001`). Call `update()` 60 times a second and
// draw `world` under a sheet of `shade`, then `pictures`, `lines` and `cover`.
// Positions are in screen pixels, 640x480.
//
// The script goes one command or one line of text per frame. It has two parts:
// cast pages that fade in and out in front of a 3D scene, then staff lines that scroll
// up beside pictures.

import { Arguments, splitCommand } from './arguments.mjs';
import { threeDigits } from './digits.mjs';
import { Tween } from './stage.mjs';
import { isTranslated } from './translation.mjs';
import { Variables } from './variables.mjs';
import { World } from './world.mjs';

/** What stands behind the cast pages, in the words of a cutscene (0x2b7a00, 0x2b7f30). */
export const BEHIND = '<mapmake n=7><chrmake n=4 anm=99>';
const FIGURE = { n: 4, set: 99, place: { x: -60, y: 30, z: -280 } };
const CAMERA = { eye: { x: 0, y: 200, z: -600 }, target: { x: 0, y: 200, z: -0.1 }, frames: 0 };
const SHADE = 0.6; // of the black sheet between it and the names

const FADE = 60;
const BREAK = 15;
const PAGE_TOP = 90;
const PAGE_FADE = 10;
const PAGE_HOLD = 240;
const PAGES_AHEAD = 2;
const LINE_GAP = 10;
const PICTURE = { width: 320, height: 240, top: 120, stop: 290, speed: 2, shows: 361, fade: 20 };
const LAST_SOUND = 109; // rings once the last line is up
const MIDDLE = { x: 320, y: 240 };
const COLUMN = [{ x: 30, align: 'left' }, { x: 160, align: 'center' }, { x: 290, align: 'right' }];

/** Commands as arrays of words, lines of text as strings. */
export function parse(script) {
  const text = script.replace(/\/\/.*/g, '');
  const steps = [];
  for (let pos = 0; pos < text.length;) {
    if (text[pos] === '<') {
      const { words, end } = splitCommand(text, pos + 1);
      steps.push(words);
      pos = end;
    } else {
      const [line] = /^[^<\n]*\n?/.exec(text.slice(pos));
      const shown = isTranslated() ? line.trim() : line.replace(/[ \t\r\n]/g, '');
      if (shown) steps.push(shown);
      pos += line.length;
    }
  }
  return steps;
}

export class StaffRoll {
  /** `picture(path)` as for the Stage, `audio` and `assets` as for the Story. */
  constructor({ script, picture, audio, assets }) {
    this.steps = parse(script);
    this.loadPicture = picture;
    this.audio = audio;
    /** Empty in the second part. */
    this.world = new World({ assets, audio });
    this.shade = SHADE;
    this.noVariables = new Variables();
    this.next = 0;
    this.timer = 0;
    this.gates = []; // what the script waits for: `{ open, then }`
    this.scrolling = false;
    this.style = null;
    this.pages = [];
    this.writing = null; // the page being put together
    this.lines = [];
    this.pictures = [];
    this.lastLine = null;
    this.musicFade = 0;
    this.ending = false;
    this.over = false;
    this.cover = { color: 'white', level: new Tween(1) };
    this.#furnish();
    this.#uncover();
  }

  /** Goes on with the script in the other language, which has the same steps. */
  changeLanguage(script) {
    this.steps = parse(script);
  }

  #furnish() {
    const { world } = this;
    world.makePlace(7);
    world.cameraTo(CAMERA);
    world.make(FIGURE);
    world.current?.move(FIGURE.place);
  }

  update() {
    if (this.over) return;
    this.cover.level.update();
    this.world.update();
    this.#movePage();
    this.#moveLines();
    this.#movePictures();
    this.#fadeMusic();
    this.#leave();
    const [gate] = this.gates;
    if (gate) {
      if (!gate.open()) return;
      this.gates.shift();
      gate.then?.();
    } else if (this.timer > 0) {
      this.timer -= 1;
    } else if (this.next < this.steps.length && this.pages.length <= PAGES_AHEAD) {
      const step = this.steps[this.next];
      this.next += 1;
      if (typeof step === 'string') this.#write(step);
      else this.#command(step);
    }
  }

  // The script

  #command([name, ...words]) {
    const args = new Arguments(words, this.noVariables);
    switch (name) {
      case 'wait': this.timer = args.nextInteger(); break;
      case 'br': this.#lineBreak(args.integer('n') ?? 1); break;
      case 'tex': this.style = args.options({ p: 'integer', c: 'integer', s: 'integer', w: 'integer', stop: 'word' }); break;
      case 'page': this.#page(args); break;
      case 'str': this.#part(args); break;
      case 'bgm': this.#music(args); break;
      case 'cg': this.#picture(args); break;
      default: throw new Error(`the staff roll has an unknown command: ${name}`);
    }
  }

  #part(args) {
    if (args.is('end')) this.ending = true;
    else if (args.integer('m') === 1) {
      this.gates.push(
        { open: () => !this.pages.length, then: () => this.#cover() },
        {
          open: () => !this.cover.level.busy,
          then: () => {
            this.scrolling = true;
            this.world.reset();
            this.shade = 0;
          },
        },
      );
    }
  }

  #page(args) {
    if (args.is('start')) this.writing = { lines: [], y: PAGE_TOP, age: 0 };
    else {
      this.pages.push(this.writing);
      this.writing = null;
    }
  }

  #lineBreak(count) {
    if (this.scrolling) this.timer += BREAK * count;
    else if (this.writing) this.writing.y += BREAK * count;
  }

  #write(text) {
    const { p = 0, c = 0, s: size = BREAK, w: hold = 200, stop } = this.style;
    const line = { text, size, color: c === 1 ? 'red' : 'white', alpha: 1, ...COLUMN[p] };
    if (this.writing) {
      this.writing.lines.push({ ...line, y: this.writing.y });
      this.writing.y += size;
    } else if (stop) {
      this.lastLine = { ...line, x: MIDDLE.x, y: MIDDLE.y - size / 2, align: 'center', alpha: 0, hold };
    } else {
      this.lines.push({ ...line, y: MIDDLE.y * 2 });
      this.timer = size + LINE_GAP;
    }
  }

  #music(args) {
    if (args.is('stop')) this.musicFade = (args.integer('f') ?? 3) * 60; // written in seconds
    else {
      const { n, v = 0 } = args.options({ n: 'integer', v: 'integer' });
      this.audio.music(n, v / 100, 0, false); // once through, no loop (0x2b2100)
    }
  }

  #picture(args) {
    if (args.is('loading')) {
      this.loading = [];
    } else if (args.is('loadend')) {
      const { loading } = this;
      this.loading = null;
      this.gates.push(
        { open: () => loading.every((image) => image.ready), then: () => this.#uncover() },
      );
    } else {
      const { n, w: hold = 60 } = args.options({ n: 'integer', w: 'integer' });
      const image = this.loadPicture(`cg/${threeDigits(n)}`);
      if (this.loading) this.loading.push(image);
      else this.pictures.push({ image, hold, x: MIDDLE.x * 2, y: PICTURE.top, width: PICTURE.width, height: PICTURE.height, alpha: 0 });
    }
  }

  // Movement

  /** One page at a time: fades in, stays, fades out. */
  #movePage() {
    const [page] = this.pages;
    if (!page) {
      if (!this.scrolling) this.lines = [];
      return;
    }
    page.age += 1;
    const left = PAGE_FADE * 2 + PAGE_HOLD - page.age;
    const alpha = Math.min(1, page.age / PAGE_FADE, left / PAGE_FADE);
    this.lines = page.lines.map((line) => ({ ...line, alpha }));
    if (left <= 0) {
      this.pages.shift();
      this.lines = [];
    }
  }

  #moveLines() {
    if (!this.scrolling) return;
    for (const line of this.lines) line.y -= 1;
    this.lines = this.lines.filter(({ y, size }) => y >= -size - 20);
    const { lastLine } = this;
    if (!lastLine || this.lines.length) return;
    if (lastLine.alpha < 1) {
      lastLine.alpha = Math.min(1, lastLine.alpha + 0.05);
      if (lastLine.alpha === 1) this.audio.sound(0, LAST_SOUND, { volume: 1 });
    } else lastLine.hold -= 1;
  }

  #movePictures() {
    const { stop, speed, shows, fade } = PICTURE;
    for (const picture of this.pictures) {
      if (picture.x > stop) {
        picture.x -= speed;
        if (picture.x <= shows) picture.alpha = Math.min(1, picture.alpha + 1 / fade);
      } else if (picture.hold > 0) picture.hold -= 1;
      else {
        picture.leaving = true;
        picture.x -= speed;
        picture.alpha -= 1 / fade;
      }
    }
    this.pictures = this.pictures.filter(({ leaving, alpha }) => !leaving || alpha > 0);
  }

  /** The music waits for the page, or for the last picture and line, to go. */
  #fadeMusic() {
    if (!this.musicFade || this.pages.length || this.pictures.length || this.lines.length) return;
    this.audio.music(0, 0, this.musicFade);
    this.musicFade = 0;
  }

  #leave() {
    const done = this.ending && !this.pictures.length && !this.lines.length && !(this.lastLine?.hold > 0);
    if (!done || this.gates.length || this.audio.soundPlaying(0)) return;
    this.#cover();
    this.gates.push({ open: () => !this.cover.level.busy, then: () => { this.over = true; } });
  }

  #cover() {
    this.cover.color = 'black';
    this.cover.level.go(1, FADE);
  }

  #uncover() {
    this.cover.level.go(0, FADE);
    this.gates.push({ open: () => !this.cover.level.busy });
  }
}
