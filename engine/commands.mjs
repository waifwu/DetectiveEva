// What each `<command>` does, in the story and in the 3D cutscenes. Options, defaults and waits come from the
// original handler (0x2bda40). A command with an option it doesn't know is
// dropped whole, as in the original: `Arguments.options` throws for that.

import { BadArgument } from './arguments.mjs';
import { textAt } from './translation.mjs';

/** Where the command now running stands, for `textAt`. */
export const placeHere = ({ runner: { script, commandStart } }) => ({ script: script.name, pos: commandStart });

const FADE = 60;
const SPRITE_TIME = 30;
const TELOP_TIME = 180;
const FIRST_CUTSCENE = 100; // `<battle N>`: below this N is a fight, from here up a 3D cutscene

const CHANGES = ['load', 'step', 'cross', 'instant'];
export const PICTURE_OPTIONS = {
  n: 'integer', time: 'integer', mx: 'integer', my: 'integer', mtime: 'integer',
  instant: 'word', cross: 'word', step: 'word', load: 'word',
  nowait: 'word', nw: 'word', wait: 'word', full: 'word', telop: 'word', back: 'word',
};

function picture(story, args, base) {
  const { stage } = story;
  const o = args.options(PICTURE_OPTIONS);
  // `cross instant` is a cut: each of these words replaces the one before it (0x2be0d0).
  let how = Object.keys(o).findLast((name) => CHANGES.includes(name)) ?? (o.n === undefined ? null : 'black');
  let time = o.time === undefined || o.time === -1 ? FADE : o.time;
  if (o.telop) {
    how = 'black';
    time = 0;
    story.hideWindow();
    stage.dropAll();
  }
  if (how) {
    const id = o.n === undefined ? stage.pictureId : o.n && o.n + base;
    if (stage.showPicture(id, how, time, Boolean(o.back))) {
      story.variables.picture = id;
      if (id >= 1000 && id < 2000) story.variables.setFlag(id + 18000, 1);
    }
  }
  stage.pictureShift = o.full ? 0 : 32;
  stage.pan(o.mx, o.my, o.mtime ?? FADE);
  if (o.telop) {
    story.holdFrames(TELOP_TIME);
    story.hold(() => !stage.pictureBusy);
    story.then(() => {
      stage.showPicture(0, 'instant', 0);
      story.variables.picture = 0;
    });
  } else if (!o.nowait && !o.nw) {
    story.hold(() => !stage.pictureBusy);
  }
}

function sprite(story, args, kind) {
  const { stage } = story;
  const o = args.options({
    n: 'integer', p: 'integer', x: 'integer', y: 'integer', time: 'integer', name: 'text',
    L: 'word', R: 'word', C: 'word', LL: 'word', RR: 'word',
    on: 'word', off: 'word', show: 'word', hide: 'word',
    nowait: 'word', nw: 'word', allhide: 'word', pxerase: 'word',
  });
  const time = o.time ?? SPRITE_TIME;
  if (o.allhide) {
    stage.removeAll(time);
    story.hideWindow();
    story.hold(() => !stage.sprites.some((s) => s.busy));
    return;
  }
  if (o.n !== undefined) stage.current = stage.find(kind, o.n) ?? stage.add(kind, o.n, o.name);
  const target = stage.current;
  if (!target) throw new BadArgument('no character to change');
  if (o.on || o.off) target.auto = Boolean(o.on);
  const side = ['L', 'R', 'C', 'LL', 'RR'].find((name) => o[name]);
  if (side) stage.setSide(target, side, time);
  if (o.x !== undefined) stage.setX(target, o.x, time);
  if (o.y !== undefined) stage.setY(target, o.y, time);
  if (o.p !== undefined && o.p !== -1) stage.setPose(target, o.p, time);
  if (o.show || o.hide) stage.setVisible(target, Boolean(o.show), time);
  if (o.pxerase) target.erasing = 0;
  if (!o.nowait && !o.nw) story.hold(() => !target.busy);
}

function choice(story, args, style) {
  const options = [];
  let cancel = style !== 'sel';
  while (args.more) {
    if (args.is('cancel')) cancel = true;
    else options.push(args.nextText());
  }
  if (!options.length) throw new BadArgument('no options');
  story.stopSkip();
  story.hideWindow();
  story.variables.setNumber(0, 0);
  // Empty options stay out of sight, but the rest keep their numbers.
  const shown = options.map((label, index) => ({ label, index })).filter(({ label }) => label !== '');
  story.ask({ type: 'choice', style, options: shown, cancel }, (index) => story.variables.setNumber(0, index));
}

export const COMMANDS = {
  m(story, args) {
    story.nextMessage(args.nextInteger() ?? 0);
  },

  wait(story, args) {
    story.holdFrames(args.nextInteger() ?? 0);
  },

  /** Until the voice is N frames further on, or over. Without a voice: N frames. */
  vwait(story, args) {
    const { audio } = story;
    const frames = args.nextInteger() ?? 0;
    if (!audio.voicePlaying()) {
      story.holdFrames(frames);
      return;
    }
    let steps = 0;
    const heard = () => audio.voicePosition?.() ?? steps; // counts by itself if the sound can't tell
    const until = heard() + frames;
    story.hold(() => {
      steps += 1;
      return !audio.voicePlaying() || heard() >= until;
    });
  },

  fade(story, args) {
    const o = args.options({
      in: 'word', out: 'word', nowait: 'word', white: 'word', red: 'word', time: 'integer',
    });
    const { stage } = story;
    const time = o.time ?? FADE;
    const color = o.red ? 'red' : o.white ? 'white' : 'black';
    if (o.in) stage.open(time, color);
    else stage.close(color, time);
    if (!o.nowait) story.hold(() => !stage.cover.level.busy);
  },

  cg: (story, args) => picture(story, args, 1000),
  bg: (story, args) => picture(story, args, 0),

  bganm(story, args) {
    const { stage } = story;
    if (args.is('reset')) {
      stage.scale.set(1);
      stage.spin.set(0);
      stage.angle = 0;
      return;
    }
    const o = args.options({
      scales: 'decimal', scalee: 'decimal', rots: 'decimal', rote: 'decimal', time: 'decimal',
    });
    if (o.scales !== undefined && o.scalee !== undefined) {
      stage.scale.set(o.scales);
      stage.scale.go(o.scalee, o.time ?? 0);
    }
    if (o.rots !== undefined && o.rote !== undefined) {
      stage.spin.set(o.rots);
      stage.spin.go(o.rote, o.time ?? 0);
    }
  },

  chr: (story, args) => sprite(story, args, 'chr'),
  itm: (story, args) => sprite(story, args, 'itm'),
  obj: (story, args) => sprite(story, args, 'obj'),

  bgm(story, args) {
    const o = args.options({ n: 'integer', time: 'integer', vol: 'integer' });
    if (o.n !== undefined && o.n !== -1) story.audio.music(o.n, (o.vol ?? 100) / 100, o.time ?? FADE);
    else if (o.vol !== undefined) story.audio.musicVolume(o.vol / 100, o.time ?? 30);
  },

  jingle(story, args) {
    const o = args.options({ n: 'integer', vol: 'integer', nowait: 'word' });
    if (o.n === undefined) throw new BadArgument('jingle without a number');
    story.audio.jingle(o.n, (o.vol ?? 100) / 100);
    if (!o.nowait) story.hold(() => !story.audio.jinglePlaying());
  },

  se(story, args) {
    const o = args.options({
      id: 'integer', n: 'integer', nw: 'word', nowait: 'word', loop: 'word',
      fadeout: 'integer', fadein: 'integer', vol: 'integer',
    });
    const slot = o.id ?? 0;
    const volume = o.vol === undefined ? undefined : o.vol / 100;
    if (o.fadeout) {
      story.audio.stopSound(slot, o.fadeout);
      return;
    }
    if (o.n) story.audio.sound(slot, o.n, { loop: Boolean(o.loop), volume: volume ?? 1, fadeIn: o.fadein ?? 0 });
    else if (volume !== undefined) story.audio.soundVolume(slot, volume, o.fadein ?? 0);
    if (!o.nw && !o.nowait) story.hold(() => story.mode === 'skip' || !story.audio.soundPlaying(slot));
  },

  v(story, args) {
    const name = args.nextText();
    if (name === undefined) throw new BadArgument('voice without a name');
    const volume = args.integer('vol') ?? 100;
    if (story.mode !== 'skip') story.audio.voice(name, volume / 100);
  },

  move(story, args) {
    story.move(args.nextText());
  },

  file(story, args) {
    const name = args.nextText();
    if (name === undefined) throw new BadArgument('file without a name');
    story.open(name);
  },

  include(story, args) {
    const name = args.nextText();
    if (name === undefined) throw new BadArgument('include without a name');
    story.include(name);
  },

  jump: (story, args) => story.jump(args.nextText()),
  call: (story, args) => story.call(args.nextText()),
  ret: (story) => story.goBack(),
  '/': (story) => story.goBack(),
  end: (story) => story.endOfFile(),

  sel: (story, args) => choice(story, args, 'sel'),
  movesel: (story, args) => choice(story, args, 'move'),
  talksel: (story, args) => choice(story, args, 'talk'),

  mc(story) {
    story.stopSkip();
    story.hideWindow();
    story.variables.setNumber(0, 0);
    story.ask({ type: 'command' }, (index) => story.variables.setNumber(0, index));
  },

  msg(story, args) {
    if (args.is('hide')) {
      story.hideWindow();
      return;
    }
    const notice = args.text('notice');
    if (notice === 'on' || notice === 'off') story.notice = notice === 'on';
    else if (notice !== undefined) throw new BadArgument('notice');
  },

  area(story, args) {
    const numbers = [];
    while (args.more) numbers.push(args.nextInteger());
    const [id, ...rest] = numbers;
    if (rest.length < 2 || rest.length % 2) throw new BadArgument('area needs pairs');
    const points = [];
    for (let i = 0; i < rest.length; i += 2) points.push([rest[i], rest[i + 1] + 32]);
    story.areas.push({ id, points });
  },

  looksel(story) {
    const { variables } = story;
    const { areas } = story;
    story.stopSkip();
    story.hideWindow();
    const cursor = [variables.number(3), variables.number(4)];
    story.ask({ type: 'look', areas, cursor }, ({ id, x, y }) => {
      variables.setNumber(3, x);
      variables.setNumber(4, y);
      variables.setNumber(0, id);
    });
    story.areas = []; // after `ask`, which notes them for saving
  },

  itemsel(story, args) {
    const { variables } = story;
    story.stopSkip();
    const owned = [];
    for (let i = 1; i <= 200; i += 1) if (variables.flag(i)) owned.push(i);
    if (!owned.length) {
      variables.setNumber(1, -1);
      return;
    }
    const present = args.is('p');
    variables.setNumber(1, 0);
    story.ask({ type: 'items', owned, present, selected: variables.number(5) }, (item) => {
      variables.setNumber(0, item > 0 ? 0 : -1);
      variables.setNumber(1, item > 0 ? item : -1);
      if (item > 0) variables.setNumber(5, item); // the original looks for it (0x2d0d60), but nothing sets it there
    });
  },

  itemdetail(story, args) {
    const item = args.integer('show');
    if (item === undefined) throw new BadArgument('itemdetail without an item');
    const time = { normal: Infinity, auto: 180, skip: 60 }[story.mode];
    story.ask({ type: 'detail', item, time }, () => {});
  },

  p(story, args) {
    story.itemPicture = args.nextInteger() ?? 0;
  },

  testimony(story, args) {
    story.testimony.slot = args.nextInteger() ?? 0;
    if (story.testimony.slot === 1) story.clearTestimony();
  },

  question(story) {
    const { variables, testimony } = story;
    story.stopSkip();
    story.hideWindow();
    const lines = testimony.lines.filter(Boolean);
    story.ask({ type: 'question', lines, selected: variables.number(2) }, (index) => {
      variables.setNumber(0, index + 1);
      variables.setFlag(801 + index, 1);
      variables.setNumber(2, testimony.lines[index + 1] ? index + 1 : index);
    });
  },

  battle(story, args) {
    const id = args.nextInteger();
    if (id === undefined) return;
    if (id < FIRST_CUTSCENE) story.fight(id);
    else story.cutscene(id);
  },

  place(story, args) {
    const { place } = story.stage;
    if (args.is('off')) {
      place.visible = false;
      return;
    }
    const text = args.is('on') ? story.variables.string(14) : args.nextText();
    if (text === undefined) return;
    if (text) {
      place.text = text;
      story.variables.setString(14, text);
    }
    place.visible = Boolean(text);
  },

  obi(story, args) {
    const { stage } = story;
    if (args.is('auto')) {
      stage.barsAuto = true;
      return;
    }
    const on = args.is('in');
    if (!on && !args.is('out')) throw new BadArgument('obi');
    stage.setBars(on);
    stage.barsAuto = false;
  },

  quake(story, args) {
    const o = args.options({
      x: 'decimal', y: 'decimal', z: 'decimal', power: 'decimal',
      elasticity: 'decimal', attenuation: 'decimal', vib: 'decimal',
    });
    story.stage.shake.push({ x: 0, y: 1, z: 0, power: 25, elasticity: 0.3, attenuation: 0.2, ...o });
  },

  vib(story, args) {
    args.options({ high: 'integer', low: 'integer', time: 'integer' }); // rumble: controllers aren't used here
  },

  st(story, args) {
    story.showSubtitle(args.nextText() ?? '', placeHere(story));
  },

  save(story) {
    story.stopSkip();
    story.markSavePoint();
    story.ask({ type: 'save' }, () => {});
  },

  gameover(story, args) {
    args.options({ continue: 'integer' }); // the fight to try again: only a lost fight has it (battle/commands.mjs)
    story.leave('gameover');
  },

  title: (story) => story.leave('title'),
  ending: (story) => story.leave('ending'),

  /** The story says which fights are coming that hand something on (`battle/carry.mjs`). The rest is for those fights. */
  btlstate({ carry, inCutscene }, args) {
    if (args.is('delete')) carry.drop();
    else if (inCutscene) return;
    else if (args.is('mode_sound')) carry.prepare('sound');
    else if (args.is('mode_bowling')) carry.prepare('bowling');
  },
};
