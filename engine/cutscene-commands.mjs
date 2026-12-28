// The commands that only the 3D cutscenes have (`btl/100` and up), from 0x2ead70. They read
// their words, fill in what the original fills in, and hand the work to the world (`world.mjs`).
// The commands shared with the story are in `commands.mjs`.

import { BadArgument } from './arguments.mjs';
import { COMMANDS, PICTURE_OPTIONS, placeHere } from './commands.mjs';
import { textAt } from './translation.mjs';

const CAMERA_TIME = 60;
const FILTER_TIME = 60;
const PLACE = { x: 'decimal', y: 'decimal', z: 'decimal' };
const QUAKE = { x: 0, y: 1, z: 0, power: 25, elasticity: 0.1, attenuation: 0.1 };
const FOG = { r: 100, g: 100, b: 100, near: 5, far: 10000 }; // the colour in percent
const BLUR_ALPHA = 0.768;
const FOCUS_ALPHA = 0.9;
const GHOSTS = { every: 10, blend: 'add' };
const WHITE = [1, 1, 1, 1];

/** The words that make a character of a side or class of its own. Only fights have use for them (battle/commands.mjs). */
const CLASSES = `player friend enemy fork vspiano tutorial bacillus penpen sword katsuragi otsufinal
  deadbody weightmax soundevent`.split(/\s+/);

/** Which clips of window 008 come and go (0x345950). A script waits for both together, also without the band (0x3448f0). */
const TALK = { bandIn: 1, bandOut: 3, unfold: 4, fold: 5, opening: 50 + 35, closing: 50 + 20 };

/** The radio picture that `<make Talk>` puts up. The page draws it as window 008. */
export class Talk {
  #said = null; // the last line: `{ text, place }`, in Japanese

  constructor() {
    this.x = 320;
    this.y = 240;
    this.portrait = 0; // 1 Misato, 2 Gendo, 3 Rei, 4 Asuka, 5 Kaji
    this.portraitShown = false;
    this.bandShown = false;
    this.text = '';
    /** Every clip asked for so far, for the page to play in turn. `replace` cuts the ones before it short. */
    this.clips = [];
    this.time = 0; // left until it has opened or closed
  }

  show(band) {
    if (this.portraitShown) return;
    this.portraitShown = true;
    this.bandShown = band;
    if (band) this.clips.push({ slot: TALK.bandIn, replace: true });
    this.clips.push({ slot: TALK.unfold, replace: false });
    this.time = TALK.opening;
  }

  hide() {
    if (!this.portraitShown) return;
    this.clips.push({ slot: TALK.fold, replace: true });
    if (this.bandShown) this.clips.push({ slot: TALK.bandOut, replace: false });
    this.portraitShown = false;
    this.bandShown = false;
    this.time = TALK.closing;
  }

  /** Puts up a line at once. `text` is Japanese, and `place` that of its command. A full-width space empties it. */
  say(text, place) {
    this.#said = { text, place };
    this.text = textAt(place, text).trim();
  }

  /** The page is in the other language now. */
  changeLanguage() {
    if (this.text) this.say(this.#said.text, this.#said.place);
  }

  update(dt) {
    this.time = Math.max(0, this.time - dt);
  }
}

/** The world gives false where the original drops the command. */
export function must(done) {
  if (done === false) throw new BadArgument('not possible now');
}

export function chosen({ world }) {
  if (!world.current) throw new BadArgument('no character to change');
  return world.current;
}

export function isOn(word) {
  if (word !== 'on' && word !== 'off') throw new BadArgument('neither on nor off');
  return word === 'on';
}

export const loaded = ({ world }) => () => !world.loading;
const rested = ({ world }) => () => !world.cameraBusy;

/** `COUNT time x y z time x y z ...`: the way of the camera. */
function cameraKeys(args) {
  return Array.from({ length: args.nextInteger() ?? 0 }, () => {
    const [time, x, y, z] = args.nextDecimals(4);
    return { time, x, y, z };
  });
}

export const CUTSCENE_COMMANDS = {
  // The scene

  adv: (story, args) => story.leaveCutscene(args.nextText()),

  /** Only between `start` and `end` can the player skip the scene. */
  '3devent'(story, args) {
    story.skippable = args.is('start');
    if (story.skippable) story.yielded = true;
    else if (!args.is('end')) throw new BadArgument('3devent');
  },

  timerreset(story) {
    story.timer = 0;
  },

  timerwait(story, args) {
    const until = args.nextInteger();
    if (until === undefined) throw new BadArgument('timerwait without a time');
    story.hold(() => story.timer >= until);
  },

  /** Slow motion: from speed `s` to `e` (0x2e9200). */
  syncrate(story, args) {
    const { s, e, time = 0 } = args.options({ s: 'decimal', e: 'decimal', time: 'decimal' });
    if (!(s >= 0 && e >= 0)) throw new BadArgument('syncrate without two speeds');
    must(story.world.setSpeed(s, e, time));
  },

  /** Brings back the story's message window (501), which never went away here. */
  advwin(story) {
    story.yielded = true;
  },

  // Characters

  chrmake(story, args) {
    const o = args.options({
      n: 'integer', id: 'integer', anm: 'integer', ...Object.fromEntries(CLASSES.map((name) => [name, 'word'])),
      CCharacter: 'word', load: 'word', slavenum: 'integer', slavecap: 'integer', slavetrans: 'text',
    });
    const slaves = o.slavenum > 0
      ? { count: o.slavenum, every: o.slavecap ?? GHOSTS.every, blend: o.slavetrans ?? GHOSTS.blend }
      : undefined;
    must(story.world.make({
      n: o.n, id: o.id, set: o.anm, simple: Boolean(o.CCharacter), wait: Boolean(o.load), slaves,
    }));
    story.hold(loaded(story));
  },

  chrready(story) {
    must(story.world.ready());
    story.hold(loaded(story));
  },

  chrdel: (story) => must(story.world.remove()),

  chrsel: (story, args) => must(story.world.select(args.options({ n: 'integer', id: 'integer' }))),

  chrpos: (story, args) => must(chosen(story).move(args.options(PLACE))),
  chrrot: (story, args) => must(chosen(story).rotate(args.options(PLACE))),

  chrscale(story, args) {
    must(chosen(story).resize(args.options({ x: 'integer', y: 'integer', z: 'integer' })));
  },

  chrdir(story, args) {
    const { rot: angle, x, y, z, nowait } = args.options({ rot: 'integer', ...PLACE, nowait: 'word' });
    const character = chosen(story);
    must(character.turnTo(angle === undefined ? { x, y, z } : { angle }));
    if (!nowait) story.hold(() => !character.busy);
  },

  /** `wait` holds until the clip is over or goes round, also without a new clip. */
  chranm(story, args) {
    const { n, comp: blend, speed, s: start, e: end, wait, loop, direct } = args.options({
      n: 'integer', comp: 'integer', speed: 'integer', wait: 'word', loop: 'word', direct: 'word',
      s: 'integer', e: 'integer',
    });
    const character = chosen(story);
    must(character.play({ n, blend, speed, start, end, loop, direct, wait }));
    if (wait) story.hold(() => !character.busy);
  },

  /** Only the first option counts. */
  chrcol(story, args) {
    const part = ['map', 'move', 'height'].find((name) => args.is(name));
    if (!part) throw new BadArgument('chrcol');
    must(chosen(story).collide(part, isOn(args.nextText())));
  },

  chrvis(story, args) {
    const { tag, vis, skin } = args.options({ tag: 'integer', vis: 'integer', skin: 'integer' });
    if (!(vis >= 0)) throw new BadArgument('chrvis without vis');
    must(chosen(story).show({ skin, tag, on: vis > 0 }));
  },

  chrsdw: (story, args) => must(chosen(story).shadow(isOn(args.nextText()))),

  chredge(story, args) {
    const { scale } = args.options({ scale: 'decimal' });
    if (scale === undefined) throw new BadArgument('chredge without scale');
    must(chosen(story).thicken(scale));
  },

  chrpinface(story, args) {
    must(chosen(story).setFace(args.options({ id: 'integer' }).id));
  },

  /** Ghosts of old poses. Of each pair the first is for the newest one, the second for the oldest. */
  chrslave(story, args) {
    const { zshift: shift, color, scale, make } = args.options({ zshift: 'decimal', color: 8, scale: 6, make: 'text' });
    must(chosen(story).ghost({
      shift,
      colors: color && [color.slice(0, 4), color.slice(4)],
      scales: scale && [scale.slice(0, 3), scale.slice(3)],
      make: make && isOn(make),
    }));
  },

  /** A ribbon between two nodes, such as a sword's hilt and tip. */
  chrtrail(story, args) {
    const { id = 0, pointnum: count, division = 0, tag0, tag1, trans: blend = 'blend', color = WHITE } = args.options({
      id: 'integer', pointnum: 'integer', division: 'integer', tag0: 'integer', tag1: 'integer', trans: 'text', color: 4,
    });
    if (!(count > 0 && division >= 0 && tag0 >= 0 && tag1 >= 0)) throw new BadArgument('chrtrail');
    must(chosen(story).trail({ id, count, division, tags: [tag0, tag1], blend, color }));
  },

  /** 413 gives a test Shinji to the computer to play, who then stands still (0x300640). */
  chrmani() {},

  /** The character goes along with a part of the place, for good. */
  chrlink(story, args) {
    const { tag, c: part, map } = args.options({ tag: 'integer', c: 'text', map: 'word' });
    if (!map || !part || !(tag >= 1)) throw new BadArgument('chrlink');
    must(chosen(story).linkTo({ part, tag }));
  },

  // The place

  mapmake(story, args) {
    const { n, allhalt } = args.options({ n: 'integer', allhalt: 'word' });
    if (!(n >= 0) || story.world.place?.n === n) return;
    must(story.world.makePlace(n, { halted: Boolean(allhalt) }));
    story.hold(loaded(story));
  },

  mapdel: (story) => must(story.world.removePlace()),

  // The camera. Without a place there is none, and its commands are dropped.

  campos(story, args) {
    const o = args.options({ ...PLACE, tx: 'decimal', ty: 'decimal', tz: 'decimal', comp: 'integer', nowait: 'word' });
    must(story.world.cameraTo({
      eye: { x: o.x, y: o.y, z: o.z }, target: { x: o.tx, y: o.ty, z: o.tz }, frames: o.comp ?? CAMERA_TIME,
    }));
    if (!o.nowait) story.hold(rested(story));
  },

  camanm(story, args) {
    const way = { frames: CAMERA_TIME };
    let wait = true;
    while (args.more) {
      const frames = args.integer('comp');
      if (frames !== undefined) way.frames = frames;
      else if (args.is('nowait')) wait = false;
      else {
        const what = args.is('target') ? 'target' : 'eye';
        if (way[what]) throw new BadArgument('camanm');
        way[what] = cameraKeys(args);
      }
    }
    must(story.world.cameraAlong(way));
    if (wait) story.hold(rested(story));
  },

  camlink(story, args) {
    const { tag = 0, c: part, map, chr } = args.options({ tag: 'integer', c: 'text', map: 'word', chr: 'word' });
    if (map) must(story.world.linkCamera(part && tag >= 1 ? { part, tag } : null));
    else if (chr) must(story.world.linkCamera(tag >= 0 ? { character: true, tag } : null));
    else throw new BadArgument('camlink');
  },

  camchr(story, args) {
    const { n, comp: frames = CAMERA_TIME, final } = args.options({ n: 'integer', comp: 'integer', final: 'word' });
    must(story.world.follow({ n, frames, final: Boolean(final) }));
  },

  camprm(story, args) {
    const { fov } = args.options({ fov: 'integer' });
    if (fov !== undefined) must(story.world.setLens(fov));
  },

  /** Several shake at once. One with no attenuation goes on until `stop`. `vib` is for the controller. */
  camquake(story, args) {
    const { stop, vib, ...push } = args.options({
      stop: 'word', ...PLACE, power: 'decimal', elasticity: 'decimal', attenuation: 'decimal', vib: 'decimal',
    });
    must(stop ? story.world.stopShaking() : story.world.shake({ ...QUAKE, ...push }));
  },

  // Filters over the finished picture

  fog(story, args) {
    if (args.is('off')) {
      must(story.world.setFog(null));
      return;
    }
    const { r, g, b, near, far } = {
      ...FOG, ...args.options({ r: 'integer', g: 'integer', b: 'integer', near: 'integer', far: 'integer' }),
    };
    must(story.world.setFog({ color: [r / 100, g / 100, b / 100], near, far }));
  },

  blur(story, args) {
    const { r = 1, g = 1, b = 1, a = BLUR_ALPHA, off } = args.options({
      r: 'decimal', g: 'decimal', b: 'decimal', a: 'decimal', off: 'word',
    });
    must(story.world.setBlur(off ? null : { color: [r, g, b], alpha: a }));
  },

  /** What isn't given of x, y, multiple and add stays as the last `focus` left it. */
  focus(story, args) {
    if (args.is('off')) {
      must(story.world.setFocus(null));
      return;
    }
    const { xshift: x, yshift: y, multiple, add, r = 1, g = 1, b = 1, a = FOCUS_ALPHA } = args.options({
      xshift: 'decimal', yshift: 'decimal', multiple: 'integer', add: 'word',
      r: 'decimal', g: 'decimal', b: 'decimal', a: 'decimal',
    });
    must(story.world.setFocus({ x, y, multiple, add, color: [r, g, b], alpha: a }));
  },

  /** `KEY s V e V time=60`: three values each for a colour. */
  filteranm(story, args) {
    const key = args.nextText();
    const size = key?.endsWith('_color') ? 3 : 1;
    const values = (name) => {
      if (!args.is(name)) throw new BadArgument('filteranm');
      const read = args.nextDecimals(size);
      return size === 1 ? read[0] : read;
    };
    const from = values('s');
    const to = values('e');
    must(story.world.animateFilter(key, from, to, args.decimal('time') ?? FILTER_TIME));
  },

  // The radio picture (202)

  make(story, args) {
    if (!args.is('Talk')) throw new BadArgument('the other things to make belong to fights');
    story.talk = new Talk();
    story.yielded = true;
  },

  /** Only the first option counts. */
  talk(story, args) {
    const { talk } = story;
    if (!talk) throw new BadArgument('no talk window');
    if (args.is('x')) {
      const [x] = args.nextDecimals(1);
      if (!args.is('y')) throw new BadArgument('talk');
      const [y] = args.nextDecimals(1);
      Object.assign(talk, { x, y });
    } else if (args.is('show')) talk.show(true);
    else if (args.is('show2')) talk.show(false);
    else if (args.is('hide') || args.is('hide2')) talk.hide();
    else if (args.is('wait')) story.hold(() => story.talk !== talk || !talk.time); // skipping takes it away
    else if (args.is('clear')) talk.text = '';
    else if (args.is('chr')) talk.portrait = Math.max(0, args.nextInteger() ?? 0);
    else if (args.is('delete')) story.talk = null;
    else talk.say(args.nextText() ?? '', placeHere(story));
  },
};

/** What a cutscene still does while it is skipped (top of 0x2ead70). All else costs no time and has no effect. */
export const WHILE_SKIPPING = {
  '3devent': (story, args) => { if (args.is('end')) story.endSkip(); },
  adv: CUTSCENE_COMMANDS.adv,
  battle: COMMANDS.battle,
  /** The picture counts as seen. */
  cg(story, args) {
    const { n } = args.options(PICTURE_OPTIONS);
    if (n) story.variables.setFlag(n + 19000, 1);
  },
};
