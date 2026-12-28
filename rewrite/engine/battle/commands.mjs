// The commands that only fights have, or that do more there than in a cutscene, from 0x2ead70. All others are
// in `cutscene-commands.mjs` and `commands.mjs`.

import { BadArgument } from '../arguments.mjs';
import { COMMANDS, placeHere } from '../commands.mjs';
import { CUTSCENE_COMMANDS, must, chosen, isOn, loaded } from '../cutscene-commands.mjs';
import { BowlingManager } from './managers.mjs';
import { MusicGameManager } from './music-game.mjs';
import { FightTalk } from './talk.mjs';

const FRIEND = 1;
const ENEMY = 2;
const FIGHTER = 4; // the types from here up are persons, Evas and angels
const EVA = 5;
const OBJECT = 3;
const CAMERA_TIME = 60;
const NEAR = 16; // that is close enough for `<chrmove>`
const BEAT = 3600 / 89; // frames. The music of fight 4 has 89 beats a minute

/** The words that choose a class of its own for a character (bits of 0x48a128). `player` is read and means nothing. */
const CLASSES = `fork vspiano tutorial bacillus penpen sword katsuragi otsufinal deadbody weightmax soundevent`.split(' ');
const words = (names) => Object.fromEntries(names.map((name) => [name, 'word']));

/** What `<make>` puts up beside the managers, by the names of the original. */
const WINDOWS = ['Talk', 'Gauge', 'GaugeBasillus', 'Radar', 'Continuation', 'AnalogStick', 'AnalogStick2', 'BowlingWindow'];

const fighterOf = (story, type = FIGHTER) => {
  const one = chosen(story);
  if (one.type < type || (type === EVA && one.type !== EVA)) throw new BadArgument('not for this character');
  return one;
};

/**
 * Files come between two steps. As soon as they are there the script itself sets it up and goes on (0x2f1de0):
 * `<btlstate>` gives it its points back.
 */
const setUp = (story) => {
  const isLoaded = loaded(story);
  const one = story.world.current;
  return () => {
    if (!isLoaded()) return false;
    if (!one.player) one.catchUp();
    return true;
  };
};

/** For the commands that need a camera which knows the way of the fights. */
const cameraOf = ({ world }) => {
  if (!world.camera) throw new BadArgument('no camera');
  return world.camera;
};

const windowOf = ({ battle }) => {
  if (!battle.talk || battle.talk.closing) throw new BadArgument('no talk window');
  return battle.talk;
};

export const BATTLE_COMMANDS = {
  // Rules

  /** `win`, `lose` or neither, and the script that it starts; without one it is the end of the fight. */
  event({ runner }, args) {
    const event = { kind: null, name: null, signs: [] };
    runner.event = event;
    while (args.more) {
      const name = args.text('s');
      if (name !== undefined) event.name = name;
      else if (args.is('win')) event.kind = 'win';
      else if (args.is('lose')) event.kind = 'lose';
      else throw new BadArgument('event');
    }
  },

  /** Everybody starts to think, but who is away waits for the end of the script. */
  battlebegin({ battle }) {
    for (const fighter of battle.arena.present) fighter.mindOff = false;
  },

  /** A script finds a step late that the fader has done its work (0x2818f0). Cutscenes here don't wait for that. */
  fade(story, args) {
    COMMANDS.fade(story, args);
    if (story.runner.waits.length && story.stage.cover.level.busy) story.holdFrames(1);
  },

  pausehelp({ battle }, args) {
    const text = args.nextText();
    if (text !== undefined) battle.help = text.split('/');
  },

  /** The mode is set by the story, before the first of the fights that belong together. */
  btlstate({ battle, carry }, args) {
    if (args.is('capture')) carry.capture(battle);
    else if (args.is('restore')) carry.restore(battle);
    else if (args.is('delete')) carry.drop();
    else throw new BadArgument('btlstate');
  },

  gameover(story, args) {
    const id = args.integer('continue');
    if (id === undefined) story.leave('gameover');
    else story.battle.askToContinue(id);
  },

  /** `x y z` for the list, or `set NAME` to put the list away under that name. */
  point({ battle, runner }, args) {
    const name = args.text('set');
    if (name !== undefined) {
      if (!runner.points.length) throw new BadArgument('no points');
      battle.setPoints(name, runner.points);
      runner.points = [];
      return;
    }
    const place = ['x', 'y', 'z'].map((axis) => args.decimal(axis));
    if (place.includes(undefined)) throw new BadArgument('point');
    runner.points.push(place);
  },

  /** `LEVER SOUND BEATS`. Each lasts whole frames, but the rest isn't lost (0x2ead70, 0x3412e0). */
  note({ battle, runner }, args) {
    if (!battle.music) throw new BadArgument('no music game');
    if (args.is('end')) {
      battle.music.notes = runner.notes;
      runner.notes = [];
      return;
    }
    const [lever, sound, beats] = [args.nextInteger(), args.nextInteger(), args.nextInteger()];
    if (beats === undefined) throw new BadArgument('note');
    const last = runner.notes.at(-1);
    const total = (last?.total ?? 0) + beats * BEAT;
    runner.notes.push({
      lever, sound, frames: Math.trunc(total - (last?.total ?? 0)), start: last ? last.start + last.frames : 0, total,
    });
  },

  // Characters

  chrmake(story, args) {
    const o = args.options({
      n: 'integer', id: 'integer', anm: 'integer', ...words(['player', 'friend', 'enemy', 'CCharacter', 'load', ...CLASSES]),
      slavenum: 'integer', slavecap: 'integer', slavetrans: 'text',
    });
    const side = Object.keys(o).findLast((name) => name === 'friend' || name === 'enemy');
    must(story.world.make({
      n: o.n, id: o.id, set: o.anm, simple: Boolean(o.CCharacter), wait: Boolean(o.load),
      side: side ? { friend: FRIEND, enemy: ENEMY }[side] : 0,
      words: new Set(CLASSES.filter((name) => o[name])),
      slaves: o.slavenum > 0 ? { count: o.slavenum, every: o.slavecap ?? 10, blend: o.slavetrans ?? 'add' } : undefined,
    }));
    story.hold(setUp(story));
  },

  /** Gives it to the player or to the computer. Either thinks from `<battlebegin>` on, or once the script is over. */
  chrmani(story, args) {
    const fighter = fighterOf(story);
    const mind = story.makeMind(args.options({ id: 'integer' }).id ?? -1, fighter);
    if (!mind) throw new BadArgument('no such mind');
    fighter.setMind(mind);
    fighter.mindOff = true;
  },

  chrnodamage(story, args) {
    fighterOf(story, OBJECT).noDamageFlag = isOn(args.nextText());
  },

  chrsynchroratestop(story, args) {
    fighterOf(story, EVA).syncRuns = !isOn(args.nextText());
  },

  chrsynchrorate(story, args) {
    const { rate } = args.options({ rate: 'decimal' });
    if (!(rate >= 0)) throw new BadArgument('chrsynchrorate without a rate');
    fighterOf(story, EVA).setSync(rate * 0.01, true);
  },

  /** No fight that can be reached uses this, nor the two after it. */
  chrmove(story, args) {
    const { x, y, z, r: near = NEAR, run, nowait } = args.options({
      x: 'integer', y: 'integer', z: 'integer', r: 'integer', run: 'word', nowait: 'word',
    });
    const fighter = fighterOf(story);
    const place = [x, y, z].map((part, i) => part ?? fighter.position[i]);
    must(fighter.walkTo?.(place, { near, run: Boolean(run) }) ?? false);
    if (!nowait) story.hold(() => !fighter.walks);
  },

  chrcolor(story, args) {
    const { r = 1, g = 1, b = 1, a = 1 } = args.options({ r: 'decimal', g: 'decimal', b: 'decimal', a: 'decimal' });
    must(chosen(story).tint?.([r, g, b, a]) ?? false);
  },

  chrfog(story, args) {
    chosen(story).foggy = isOn(args.nextText());
  },

  // The place and the camera

  /** Plays a part of the place from frame `s` to `e`. Without `e` it stays as it is. */
  mapanm(story, args) {
    const { place } = story.world;
    if (!place) throw new BadArgument('no place');
    if (args.is('allhalt')) {
      place.halted = true;
      return;
    }
    const { c: part = '', s = 0, e = -1, loop = 0, stop, nowait } = args.options({
      c: 'text', s: 'integer', e: 'integer', loop: 'integer', stop: 'word', nowait: 'word',
    });
    if (stop) must(place.haltPart(part));
    else if (s !== -1 && e !== -1) must(place.playPart(part, { from: s, to: e, loops: Math.max(loop, -1) }));
    else must(place.partTime(part) !== null);
    if (!nowait) story.hold(() => place.partStands(part));
  },

  /** The camera on its rails, for the first character with that number. */
  camrail(story, args) {
    const { n = 0, comp: frames = CAMERA_TIME, zshift } = args.options({ n: 'integer', comp: 'integer', zshift: 'word' });
    const body = n > 0 ? story.world.find(n, -1) : null;
    must(cameraOf(story).rail(body, { frames: Math.max(frames, 0), zshift: Boolean(zshift) }));
  },

  /** The camera behind a character, for the player to lock on to somebody. `final` is for the last fight. */
  camchr(story, args) {
    const { n = 0, comp: frames = CAMERA_TIME, final } = args.options({ n: 'integer', comp: 'integer', final: 'word' });
    const body = n > 0 ? story.world.find(n, -1) : null;
    cameraOf(story).follow(body, { frames: Math.max(frames, 0), final: Boolean(final) });
  },

  /** Takes one rail out of use, or all, or puts it back. */
  camrail_inactive(story, args) {
    const { n = 0, off } = args.options({ n: 'integer', on: 'word', off: 'word' });
    must(cameraOf(story).setRail(n, Boolean(off)));
  },

  cammode(story, args) {
    const camera = cameraOf(story);
    if (args.is('LCL')) must(camera.lcl());
    else if (args.is('chrlock')) camera.lockTarget = chosen(story);
    else if (args.is('chrunlock') && chosen(story)) camera.lockTarget = null;
    else throw new BadArgument('cammode');
  },

  // Windows and managers

  make(story, args) {
    const { battle } = story;
    if (args.is('BowlingManager')) {
      battle.bowling = battle.add(new BowlingManager(battle.arena));
      return;
    }
    if (args.is('MusicGameManager')) {
      battle.music = battle.add(new MusicGameManager(battle.arena));
      battle.hud.push({ kind: 'MusicGameManager', bacillus: false, closing: false }); // it has a window of its own
      return;
    }
    const kind = WINDOWS.find((name) => args.is(name));
    if (!kind) throw new BadArgument('nothing to make');
    story.yielded = true; // the original waits for the files of the window
    if (kind === 'Talk') {
      if (battle.talk && !battle.talk.closing) return;
      battle.talk = new FightTalk(battle);
      story.talk = battle.talk;
    }
    const isBacillus = kind === 'GaugeBasillus';
    battle.hud.push({ kind: isBacillus ? 'Gauge' : kind, bacillus: isBacillus, closing: false });
  },

  /** Only the first option counts. */
  talk(story, args) {
    const talk = windowOf(story);
    if (args.is('x')) {
      const [x] = args.nextDecimals(1);
      if (!args.is('y')) throw new BadArgument('talk');
      const [y] = args.nextDecimals(1);
      Object.assign(talk, { x, y });
    } else if (args.is('show')) talk.show();
    else if (args.is('show2')) talk.show(true);
    else if (args.is('hide') || args.is('hide2')) talk.hide();
    else if (args.is('wait')) story.hold((dt) => talk.read(dt));
    else if (args.is('clear')) talk.clear();
    else if (args.is('chr')) talk.call(args.nextInteger() ?? 0, { byScript: true });
    else if (args.is('delete')) {
      talk.closing = true;
      for (const window of story.battle.hud) if (window.kind === 'Talk') window.closing = true;
    } else if (args.is('voicewait')) talk.voiceWait = args.nextDecimal() ?? -1;
    else {
      const text = args.nextText();
      if (text === undefined) throw new BadArgument('talk');
      if (args.is('text')) talk.tell(text, placeHere(story));
      else talk.say(text, placeHere(story));
    }
  },
};

/** As in a cutscene, but no reachable fight has a part to skip. */
BATTLE_COMMANDS['3devent'] = CUTSCENE_COMMANDS['3devent'];
