// Runs the scripts of the story, of its 3D cutscenes and of the fights. Call `update()` 60 times a second;
// look at `window`, `stage`, `world`, `talk` and `request` to draw; call `press()` and
// `answer()` for the player.

import { Arguments, BadArgument } from './arguments.mjs';
import { Assets } from './assets.mjs';
import { Arena } from './battle/arena.mjs';
import { Carry } from './battle/carry.mjs';
import { BATTLE_COMMANDS } from './battle/commands.mjs';
import { CONDITIONS } from './battle/conditions.mjs';
import { Fight, READY } from './battle/fight.mjs';
import { makeMind as mindOf } from './battle/minds/index.mjs';
import { COMMANDS } from './commands.mjs';
import { CUTSCENE_COMMANDS, WHILE_SKIPPING } from './cutscene-commands.mjs';
import { threeDigits } from './digits.mjs';
import { letterWidth, wrap } from './letters.mjs';
import { Runner, countdown } from './runner.mjs';
import { Script } from './source.mjs';
import { isTranslated, language, messageAt, sayingAt, textAt } from './translation.mjs';
import { Variables } from './variables.mjs';
import { World } from './world.mjs';

const COLUMNS = 20;
const LINES = 2;
/** The same for lines in Latin letters, in pixels, and the size of the letters. */
export const LATIN = { room: 515, size: 25 };
const NAME_LENGTH = 15;
const WON = 1; // n[10] after a fight: 1 won, 2 lost
/** btl/109: 90 seconds of the title picture, with the song. `step` is what it writes into n[12]. */
const OPENING = { scene: 109, next: 101, step: 1001000 };
/** Steps for a letter, by `textSpeed` (0x477fb0). */
export const CHARACTER_DELAY = [16, 12, 8, 4, 1, -2, 0];
const RUSH = -2;
const STORY_STEP = 12; // n[12] says how far the story is
/** Steps that a whole text stays in Auto, by `autoPause` (0x477fd0). */
export const AUTO_DELAY = [50, 40, 30, 20, 10, 0, 0];
const NOTICE_DELAY = 8;
const SKIP_FADE = 60;
const SKIP_JINGLE_FADE = 30;
const LOG_LENGTH = 256; // the original's letters often run out before: 12600 bytes (0x2c70a0)

// Characters that must not start a line.
const NEVER_FIRST = new Set('ぁぃぅぇぉァィゥェォゃゅょャュョっッヶ？！々ー～・，．、。』）');

/** The column after a letter: that of a full line, if the letters behind the `next` one must not start a line. */
function columnAfter(column, second, third) {
  const next = column + 1;
  const mustEnd = (next === COLUMNS - 2 && NEVER_FIRST.has(third) && NEVER_FIRST.has(second))
    || (next === COLUMNS - 1 && NEVER_FIRST.has(second));
  return mustEnd ? COLUMNS : next;
}

/** The lines that a whole message takes. */
function linesOf(text) {
  if (isTranslated()) return wrap(text, LATIN.room, LATIN.size);
  const lines = [''];
  let column = 0;
  for (let i = 0; i < text.length; i += 1) {
    lines[lines.length - 1] += text[i];
    column = columnAfter(column, text[i + 2], text[i + 3]);
    if (column < COLUMNS || i === text.length - 1) continue;
    lines.push('');
    column = 0;
  }
  return lines;
}

/** Sound that never plays. The test runner uses it, and so does a page with sound blocked. */
export class Silence {
  voice() {}
  stopVoice() {}
  voicePlaying() { return false; }
  /** How far the voice has got, in frames, or -1 with none. */
  voicePosition() { return -1; }
  music() {}
  musicVolume() {}
  jingle() {}
  jinglePlaying() { return false; }
  stopJingle() {}
  sound() {}
  soundVolume() {}
  stopSound() {}
  stopLoops() {}
  fadeEffects() {}
  soundPlaying() { return false; }
  stopAll() {}
  /** What a fighter says in a fight, next to the voices of the scripts. */
  speak() {}
  speaking() { return false; }
  /** The pause of a fight holds everything, music too. */
  pauseAll() {}
  resumeAll() {}
  save() { return null; }
  load() {}
}

/** What belongs to the script that is running. */
const OF_THE_RUNNER = ['script', 'pos', 'stack', 'waits', 'yielded', 'timer', 'evaluator', 'commandStart'];

export class Story {
  #skipsNew = false; // this time Skip passes over new lines, too
  #scenery; // the world of the cutscenes
  #subtitle; // the last one: `{ text, place }`, in Japanese
  #begun = null; // the voice that began in this step
  #main; // runs the story and its cutscenes

  /**
   * `script(path)` gives the text of a script such as `adv/01/02`, or null.
   * `assets` has the models of the cutscenes; without them those run to their end unseen.
   * `lines` are the program's own strings by number: what fighters say (`battle/lines.mjs`).
   * `seed` makes every fight take the same course: it starts the dice of the computer's fighters.
   * `makeArena` and `makeMind` are for tests of the rules alone.
   * `listen(event, detail)` hears about messages, files and dropped commands.
   */
  constructor({
    script, stage, audio = new Silence(), assets = new Assets(), lines = [], random, listen = () => {},
    seed, makeArena = (options) => new Arena(options), makeMind = mindOf,
  }) {
    this.readScript = script;
    this.stage = stage;
    this.audio = audio;
    this.#scenery = new World({ assets, audio, random });
    this.lines = lines;
    this.makeArena = makeArena;
    this.makeMind = makeMind;
    this.random = random;
    this.seed = seed;
    this.listen = listen;
    /** False: every fight counts as won at once. So do those that aren't in `READY`. */
    this.playsFights = true;
    /** False: the dream leads to the first scene of chapter 1 at once, without `OPENING`. */
    this.playsOpening = true;
    /** Skips every wait and shows nothing. For tests, and for the look ahead (lookahead.mjs). */
    this.instant = false;
    /** Makes Skip stop at a line nobody has read yet. */
    this.skipOnlyRead = false;
    /** Steps the message window takes to open, and to move the text up a line. Typing waits for them. */
    this.pace = { open: 0, scroll: 0 };
    this.scripts = new Map();
    this.#clear();
  }

  #clear() {
    this.variables = new Variables({ random: this.random });
    this.#main = new Runner(this);
    /** The script that is running now. In a fight there are several, one after the other. */
    this.runner = this.#main;
    /** The fight that is on, or null. */
    this.battle = null;
    /** What `<btlstate>` takes from one fight to the next. */
    this.carry = new Carry();
    this.pressed = false;
    /** What the player is being asked, or null. */
    this.request = null;
    /** Null while running, then 'title', 'gameover' or 'ending'. */
    this.over = null;
    this.chosenMode = 'normal'; // or 'auto' or 'skip'
    this.notice = false; // messages run on by themselves
    this.inCutscene = null; // its number, also in a fight
    this.skippable = false; // between `<3devent start>` and `<3devent end>`
    this.rushingScene = false; // the player has skipped the rest of that part
    this.talk = null; // the radio picture of a cutscene
    this.#subtitle = null;
    this.#scenery.reset();
    this.returnTo = null;
    /** `{ name }` or `{ fight }`: only that scene or fight is played. Where it would lead on, it is over. Null: the story. */
    this.alone = null;
    this.areas = [];
    this.itemPicture = 0;
    this.testimony = { slot: 0, lines: new Array(6).fill(null) };
    this.savePoint = null;
    this.messageId = 0;
    this.lineId = 0; // the same, but kept until the next line
    this.speaker = '';
    this.speakerPicked = false;
    this.voice = null; // of the line that comes next
    /**
     * Lines that were said, the oldest first: `{ speaker, lines, voice, at }`, with their place in the scripts. No save has
     * them (0x2c7da0).
     */
    this.log = [];
    this.entry = null; // that of the line on its way
    this.depth = 0;
    /** While the text moves up there is a line too many, and `scroll` goes up to 1. */
    this.window = { open: false, speaker: '', side: 'L', lines: [''], scroll: 0, waiting: false, key: '' };
    this.column = 0;
    this.rushing = false;
    this.paused = false;
  }

  /**
   * Starts a new playthrough. `chapter` 1 to 6 starts there, as the original's chapter
   * list does; `lasting` is what earlier playthroughs left behind. `alone` plays one piece only: the script `name`, or
   * `fight`, the number of a fight or a cutscene. A place that changes with the story can have `steps`, values of
   * n[12]: whoever leaves it comes back to it at the next one.
   */
  start({ name = '00/01', chapter = 0, lasting, alone = null } = {}) {
    this.audio.stopAll();
    this.stage.reset();
    this.stage.open(0); // no picture yet, but nothing over it either (0x35bb40)
    this.#clear();
    if (lasting) this.variables.addLasting(lasting);
    if (chapter) this.variables.setNumber(0, chapter);
    this.alone = alone;
    if (alone?.steps) this.variables.setNumber(STORY_STEP, alone.steps[0]);
    if (alone?.fight) this.runner.begin(new Script(`${this.folder}/alone`, `<battle ${alone.fight}>`));
    else this.open(alone?.name ?? (chapter ? 'start' : name));
    this.waits = [];
  }

  /** What is played alone comes to another fight, cutscene or script. */
  #endAlone() {
    const { alone } = this;
    if (!alone) return false;
    const [, ...steps] = alone.steps ?? [];
    if (steps.length) {
      this.alone = { ...alone, steps };
      this.variables.setNumber(STORY_STEP, steps[0]);
      this.open(alone.name);
    } else this.leave('title');
    return true;
  }

  // Player input

  /** The confirm button: finishes the line being typed, or goes to the next one. It also ends Skip. */
  press() {
    if (this.mode === 'skip') this.stopSkip();
    else this.pressed = true;
  }

  /** The player's Auto or Skip. Notice scenes, such as previews, keep their own pace and then give it back (0x2bc2c0). */
  get mode() {
    return this.notice ? 'normal' : this.chosenMode;
  }

  /** False at a new line when Skip may only pass over lines already read (0x2ba65c). */
  get canSkip() {
    return !(this.skipOnlyRead && this.#isUnread(this.lineId)) || (this.mode === 'skip' && this.#skipsNew);
  }

  #isUnread(id) {
    return Boolean(id) && !this.variables.flag(20000 + id);
  }

  /** `evenNew`: Skip passes over new lines, too, whatever the settings say (0x2c40c0). */
  setMode(mode, { evenNew = false } = {}) {
    if (this.request || this.inCutscene || this.notice || (mode === 'skip' && !evenNew && !this.canSkip)) return;
    this.chosenMode = mode;
    this.#skipsNew = evenNew;
    if (mode === 'skip') this.audio.stopVoice();
  }

  answer(value) {
    const { request } = this;
    if (!request) return;
    this.request = null;
    this.pressed = false;
    request.done(value);
  }

  /** Not while the screen is black or on its way there, nor in parts the script doesn't open to it (0x2f1de0). */
  get canSkipCutscene() {
    const { cover } = this.stage;
    return this.skippable && !this.rushingScene && !this.request && !this.over && !cover.closed && !cover.level.busy;
  }

  /** Puts up the question. Until `answer(true)` or `answer(false)` everything stands still. */
  askToSkip() {
    if (!this.canSkipCutscene) return;
    this.request = { type: 'skip', time: Infinity, done: (yes) => yes && this.skipCutscene() };
  }

  /**
   * Skips the part of the cutscene now running, without asking. The screen goes black, the script
   * runs on to where the part ends, and next to nothing it says is done (`WHILE_SKIPPING`).
   * Of the waits only `<wait>` is cut short. The others, such as for the camera, run out behind the black.
   * The effects go with the picture: what would have ended them in the script isn't done, and the car of 102 lasts 41 seconds.
   */
  skipCutscene() {
    if (!this.canSkipCutscene) return;
    const { stage, audio } = this;
    this.rushingScene = true;
    stage.showPicture(0, 'black', SKIP_FADE);
    if (!stage.cover.closed) stage.close('black', SKIP_FADE);
    stage.subtitle = '';
    this.variables.picture = 0;
    this.talk = null;
    if (audio.jinglePlaying()) audio.stopJingle(SKIP_JINGLE_FADE);
    audio.stopVoice();
    audio.fadeEffects(SKIP_FADE);
    this.waits = this.waits.filter(({ frames }) => !frames);
  }

  /** The skipped part is over. */
  endSkip() {
    this.rushingScene = false;
    this.skippable = false;
    this.stage.setBars(false);
    this.stage.barsAuto = false;
    this.yielded = true;
  }

  // Running

  /** One step: the script, then what it moves (0x26b5d0). In slow motion all but the sound goes by parts of a frame. */
  update() {
    if (this.over || this.request?.type === 'skip') return;
    if (this.battle) {
      this.battle.update();
      return;
    }
    const dt = this.world.speed;
    this.timer += dt;
    this.#runScript(dt);
    this.talk?.update(dt);
    this.stage.update(dt);
    if (this.inCutscene && !this.battle) this.world.update(dt); // a fight begins with the next step
  }

  /** Everything 3D that there is to draw: that of the cutscenes, or the arena of a fight. */
  get world() {
    return this.battle?.arena ?? this.#scenery;
  }

  #runScript(dt) {
    const { request } = this;
    if (request) {
      request.time -= 1;
      if (request.time <= 0) this.answer();
      return;
    }
    this.#begun = null;
    this.runner.run(dt);
    this.pressed = false;
  }

  get location() {
    return this.runner.location;
  }

  /** Does a command. What it can't do it drops, as the original does. */
  command(words) {
    const [name, ...rest] = words;
    const run = this.#lookUp(name);
    if (!run) {
      if (!this.rushingScene) this.listen('unknown', { name, at: this.location });
      return;
    }
    try {
      run(this, new Arguments(rest, this.variables, { strict: !this.inCutscene }));
      if (name === 'v') this.#keepVoice(new Arguments(rest, this.variables));
      this.listen('command', { name });
    } catch (error) {
      if (!(error instanceof BadArgument)) throw error;
      this.listen('dropped', { name, words, at: this.location });
    }
  }

  #lookUp(name) {
    if (this.rushingScene) return own(WHILE_SKIPPING, name);
    if (this.runner.event) return own(CONDITIONS, name);
    return (this.battle && own(BATTLE_COMMANDS, name)) || (this.inCutscene && own(CUTSCENE_COMMANDS, name)) || own(COMMANDS, name);
  }

  // Waiting

  /** Holds the script until `done()` is true, and for the rest of this step. */
  hold(done) {
    if (this.instant) this.stage.finish();
    else this.runner.hold(done);
  }

  /** The next command runs N + 1 steps from now (0x2c2160). */
  holdFrames(frames) {
    if (this.instant) this.stage.finish();
    else this.runner.holdFrames(frames);
  }

  /** Runs `action` once the holds before it are over. */
  then(action) {
    this.runner.then(action);
  }

  /** Asks the player something. `done` gets the answer. */
  ask(request, done) {
    this.voice = null;
    if (!this.savePoint || request.type !== 'save') this.markSavePoint(this.commandStart);
    this.request = { time: Infinity, ...request, done };
  }

  // Files and jumps

  #script(path) {
    if (!this.scripts.has(path)) {
      const text = this.readScript(path);
      this.scripts.set(path, text === null || text === undefined ? null : new Script(path, text));
    }
    return this.scripts.get(path);
  }

  get folder() {
    return this.inCutscene ? 'btl' : 'adv';
  }

  /** Loads a script and starts it, with no fade. */
  open(name, runner = this.runner) {
    const script = this.#script(`${this.folder}/${name}`);
    if (!script) {
      this.listen('missing', { name: `${this.folder}/${name}`, at: this.location });
      return false;
    }
    runner.begin(script);
    if (!this.inCutscene) this.variables.file = name;
    this.#resetScene();
    this.listen('file', { name: script.name });
    return true;
  }

  #resetScene() {
    for (const i of [3, 4, 6]) this.variables.setNumber(i, 0);
    for (let i = 30; i <= 38; i += 1) this.variables.setNumber(i, 0);
    this.clearTestimony();
    this.speaker = '';
    this.speakerPicked = false;
    this.depth = 0;
    this.stage.subtitle = '';
  }

  /** `<move X>`: fade to black, clear the scene, load X. Without X, carry on here. */
  move(name) {
    this.hideWindow();
    this.stage.place.visible = false;
    this.stage.showPicture(0, 'black', 60);
    this.variables.picture = 0;
    this.holdFrames(60);
    this.then(() => {
      this.stage.dropAll();
      if (name === undefined) this.#resetScene();
      else if (!this.#endAlone()) this.open(name);
    });
  }

  include(name) {
    const script = this.#script(`${this.folder}/${name}`);
    if (!script) {
      this.listen('missing', { name: `${this.folder}/${name}`, at: this.location });
      return;
    }
    this.runner.include(script);
    this.listen('file', { name: script.name });
  }

  jump(label) {
    this.runner.jump(label);
  }

  call(label) {
    this.runner.call(label);
  }

  goBack() {
    this.runner.goBack();
  }

  endOfFile() {
    this.runner.endOfFile();
  }

  /** The runner has come to the end of its script. */
  finished(runner) {
    if (this.battle) this.battle.finished(runner);
    else if (this.inCutscene) this.leaveCutscene();
    else this.leave('title');
  }

  leave(where) {
    this.hideWindow();
    this.stopFastModes();
    this.over = where;
    this.listen('over', { where, at: this.location });
  }

  // Fights and 3D cutscenes

  fight(id) {
    if (id !== this.alone?.fight && this.#endAlone()) return;
    this.stopFastModes();
    this.hideWindow();
    if (!this.playsFights || !READY.has(id)) {
      if (this.battle) this.#clearScene();
      this.listen('fight', { id });
      this.ask({ type: 'fight', id }, () => this.#winAtOnce(id));
      return;
    }
    this.listen('fight', { id, played: true });
    this.yielded = true;
    this.#enterScene(id);
    this.returnTo = null; // the way back is only what the fight's own scripts say (0x2c9830)
    this.battle = new Fight(this, id);
  }

  #winAtOnce(id) {
    this.variables.setNumber(10, WON);
    this.inCutscene = id;
    this.#clearScene();
    this.open(`${threeDigits(id)}/end`);
  }

  /** The player gives up on a fight. It counts as won. */
  skipFight() {
    this.battle?.giveUp();
  }

  cutscene(id) {
    if (id !== this.alone?.fight && this.#endAlone()) return;
    if (id === OPENING.scene && !this.playsOpening) {
      this.variables.setNumber(12, OPENING.step);
      this.cutscene(OPENING.next);
      return;
    }
    this.stopFastModes();
    this.hideWindow();
    this.listen('cutscene', { id });
    if (!this.inCutscene) {
      this.returnTo = { script: this.script, pos: this.pos, blocks: this.evaluator.blocks };
    }
    this.#enterScene(id);
    this.timer = 0;
    this.open(`${threeDigits(id)}/start`);
  }

  /** The battle scene of the original, which cutscenes run in, too (0x2e9890). */
  #enterScene(id) {
    this.#clearScene();
    this.inCutscene = id;
    this.variables.setNumber(11, id);
    this.variables.setNumber(10, 0);
  }

  /** Back to the story: to script `name`, or to just after the `<battle>` that led here. */
  leaveCutscene(name) {
    if (this.#endAlone()) return;
    this.#clearScene();
    this.inCutscene = null;
    this.variables.picture = 0;
    if (name !== undefined) {
      this.open(name);
      return;
    }
    const { script, pos, blocks } = this.returnTo ?? {};
    if (!script) {
      this.leave('title');
      return;
    }
    this.script = script;
    this.pos = pos;
    this.evaluator.blocks = blocks;
    this.stack = [];
    this.#resetScene();
    this.yielded = true;
  }

  /** Between the story and a fight or cutscene, looping effects end and the music plays on (0x2bb450). */
  #clearScene() {
    this.battle = null;
    this.runner = this.#main;
    this.stage.reset();
    this.#scenery.reset();
    this.talk = null;
    this.skippable = false;
    this.rushingScene = false;
    this.audio.stopLoops();
  }

  // Messages

  /** `<m N>` comes before a line's voice, so Skip has to stop here for that voice to be heard. */
  nextMessage(id) {
    this.messageId = id;
    this.lineId = id;
    if (!this.canSkip) this.stopSkip();
  }

  /** At menus and saves. Auto goes on after them (0x2c40c0). */
  stopSkip() {
    if (this.chosenMode === 'skip') this.chosenMode = 'normal';
  }

  /** At fights, 3D cutscenes and the end. */
  stopFastModes() {
    this.chosenMode = 'normal';
  }

  hideWindow() {
    this.window.open = false;
    this.window.waiting = false;
  }

  /** `text` is Japanese, and `place` that of its command. */
  showSubtitle(text, place) {
    this.#subtitle = { text, place };
    this.stage.subtitle = textAt(place, text);
  }

  clearTestimony() {
    this.testimony = { slot: this.testimony.slot, lines: new Array(6).fill(null) };
    for (let i = 800; i <= 805; i += 1) this.variables.setFlag(i, 0);
    this.variables.setNumber(2, 0);
  }

  /** A letter of the script's text, outside of commands. */
  character(ch) {
    if (ch === '「') {
      if (this.depth === 0) this.#openMessage();
      else this.#print(ch);
      this.depth += 1;
    } else if (ch === '」' && this.depth > 0) {
      this.depth -= 1;
      if (this.depth === 0) this.#closeMessage();
      else this.#print(ch);
    } else if (this.depth > 0) {
      this.#print(ch);
    } else if (ch === '：') {
      this.#pickSpeaker();
    } else if (ch !== '　' && this.speaker.length < NAME_LENGTH) {
      if (!this.speaker) this.markSavePoint(this.pos - 1);
      this.speaker += ch;
    }
  }

  /**
   * The voice before it ends, but not one that begins with this line. Where the script leaves out the ：, the original cuts
   * that off at the 「, too (0x2bc850), and nobody ever hears it, such as Toji's in 05/01/01.
   */
  #pickSpeaker() {
    if (!this.speaker) this.markSavePoint(this.pos - 1);
    if (!this.voice || this.voice !== this.#begun) this.audio.stopVoice();
    this.stage.pickSpeaker(this.speaker);
    this.speakerPicked = true;
  }

  /** Skip leaves a voice out, but it can still be heard in the log (0x2bda40). */
  #keepVoice(args) {
    this.voice = { name: args.nextText(), volume: (args.integer('vol') ?? 100) / 100 };
    this.#begun = this.voice;
  }

  #openMessage() {
    if (!this.speakerPicked) this.#pickSpeaker();
    const { current } = this.stage;
    const { slot, lines } = this.testimony;
    const at = { script: this.script.name, pos: this.pos };
    if (slot) lines[slot - 1] = { speaker: this.speaker, text: '', at };
    if (!this.window.open && this.pace.open) this.holdFrames(this.pace.open);
    Object.assign(this.window, {
      open: true,
      speaker: this.speaker,
      side: current?.side === 'R' ? 'R' : 'L',
      lines: [''],
      waiting: false,
      key: `${this.script.name}#${this.messageId}`,
      at,
    });
    if (current?.auto) this.stage.setVisible(current, true, 15);
    this.stage.subtitle = '';
    this.speaker = '';
    this.column = 0;
    this.rushing = false;
    this.entry = { speaker: this.window.speaker, lines: [''], voice: this.voice, at };
    this.#typeInOurLanguage(at);
  }

  #typeInOurLanguage(at) {
    const translated = messageAt(at.script, at.pos);
    if (translated !== undefined) this.runner.retell(linesOf(translated).join('\n'));
  }

  /** The next letter of a translated line. Its rows end where there is a \n. */
  typeOn(translation) {
    const letter = translation.text[translation.next];
    if (letter === undefined) {
      this.runner.translation = null;
      this.depth = 0;
      this.#closeMessage();
      return;
    }
    translation.next += 1;
    this.#print(letter);
  }

  #print(ch) {
    const { window, entry } = this;
    window.lines[window.lines.length - 1] += ch;
    entry.lines[entry.lines.length - 1] += ch;
    const { slot, lines } = this.testimony;
    if (slot) lines[slot - 1].text += ch;

    if (this.#lineIsFull()) {
      window.lines.push('');
      entry.lines.push('');
      this.column = 0;
      if ((!this.rushing || this.instant) && window.lines.length > LINES) this.#scroll();
    }
    if (this.instant) return;
    if (this.rushing) {
      if (window.lines.length > LINES) this.#pauseBeforeScroll();
      return;
    }
    const delay = this.notice ? NOTICE_DELAY : CHARACTER_DELAY[this.variables.number(21)] ?? 8;
    if (delay === RUSH || this.mode === 'skip') {
      this.rushing = true;
      return;
    }
    const pause = this.#pauseAfter(ch, delay);
    if (pause < 0) return;
    const over = countdown(pause);
    this.waits.push({
      done: (dt) => {
        if (this.pressed && !this.notice && this.mode === 'normal') this.rushing = true;
        return this.rushing || over(dt);
      },
    });
  }

  /** Latin letters come faster, by their width, so that a row of them takes as long as a Japanese one. -1: this one comes at once. */
  #pauseAfter(letter, delay) {
    const { translation } = this.runner;
    if (!translation) return delay;
    translation.owed += (delay + 1) * letterWidth(letter, 1);
    const steps = Math.floor(translation.owed);
    translation.owed -= steps;
    return steps - 1;
  }

  /** Moves the text up by a line, which begins at once (0x2bc850). */
  #scroll() {
    const { window } = this;
    const { scroll: length } = this.pace;
    if (!length || this.instant) {
      window.lines.shift();
      return;
    }
    let time = 1;
    window.scroll = time / length;
    this.waits.push({
      done(dt) {
        time += dt;
        window.scroll = Math.min(1, time / length);
        return time > length;
      },
      action() {
        window.lines.shift();
        window.scroll = 0;
      },
    });
  }

  /** The original's line breaking: 20 across, earlier if the next line would start badly. */
  #lineIsFull() {
    const { translation } = this.runner;
    if (translation) {
      if (translation.text[translation.next] !== '\n') return false;
      translation.next += 1;
      return true;
    }
    const { text } = this.script;
    this.column = columnAfter(this.column, text[this.pos + 1], text[this.pos + 2]);
    return this.column >= COLUMNS && text[this.pos] !== '」';
  }

  /** Frames that Auto leaves a finished text on screen. */
  #autoDelay() {
    return AUTO_DELAY[this.variables.number(22)] ?? 30;
  }

  /** Before a text that came at once moves up. In Auto the original doesn't stop, and nobody could read the first line (0x2c2160). */
  #pauseBeforeScroll() {
    const { window } = this;
    window.waiting = true;
    const over = countdown(this.#autoDelay());
    this.waits.push({
      done: (dt) => this.pressed || this.mode === 'skip' || (this.mode === 'auto' && over(dt)),
      action: () => {
        window.waiting = false;
        this.rushing = false;
        this.#scroll();
      },
    });
  }

  #closeMessage() {
    const { messageId: id, entry } = this;
    this.log.push(entry);
    if (this.log.length > LOG_LENGTH) this.log.shift();
    this.voice = null;
    this.listen('message', { key: this.window.key, speaker: this.window.speaker, text: entry.lines.join('') });
    this.testimony.slot = 0;
    this.speakerPicked = false;
    this.messageId = 0;
    let read = this.mode !== 'skip'; // running past a line isn't reading it (0x2bcd48)
    const done = () => {
      this.window.waiting = false;
      if (id && read) this.variables.setFlag(20000 + id, 1);
    };
    if (this.instant) {
      this.stage.finish();
      done();
      return;
    }
    if (this.notice) {
      done();
      this.yielded = true;
      return;
    }
    this.window.waiting = true;
    const over = countdown(this.#autoDelay());
    this.waits.push({
      done: (dt) => {
        read ||= this.mode !== 'skip'; // Skip was turned off with this line up
        // In Auto the original takes no button here, and doesn't count the line as read (0x2c2160).
        if (this.pressed || this.mode === 'skip') {
          this.audio.stopVoice();
          return true;
        }
        return this.mode === 'auto' && !this.audio.voicePlaying() && over(dt);
      },
      action: done,
    });
  }

  // Saving. A save goes back to the start of the message or menu on screen.

  markSavePoint(pos = this.pos) {
    this.savePoint = this.#pointAt(pos);
  }

  #pointAt(pos) {
    return {
      script: this.script.name,
      pos,
      blocks: this.evaluator.blocks,
      slot: this.testimony.slot,
      stack: this.stack.map(({ script, pos: at }) => ({ script: script.name, pos: at })),
      areas: [...this.areas],
      message: this.messageId,
    };
  }

  /** Not on a route that can only end badly: the scripts set flag 998 there. */
  get canSave() {
    if (this.over || this.inCutscene || !this.savePoint || this.variables.flag(998)) return false;
    return Boolean(this.request) || (this.window.open && this.window.waiting);
  }

  /** Nothing in it changes when the story goes on: the flowchart keeps it as it is. */
  save() {
    const { window } = this;
    return {
      version: 1,
      at: this.savePoint,
      file: this.variables.file,
      variables: this.variables.save(),
      stage: this.stage.save(),
      audio: this.audio.save(),
      notice: this.notice,
      testimony: this.testimony.lines.map((line) => line && { ...line }),
      window: this.request && window.open ? { ...window, lines: [...window.lines] } : null, // a line left up behind a menu
      language: language(), // of these two
    };
  }

  load(state) {
    const { lasting } = this.variables;
    this.audio.stopAll();
    this.#clear();
    const { at } = state;
    this.variables.load(state.variables);
    this.variables.addLasting(lasting);
    this.variables.file = state.file;
    this.variables.picture = state.stage.picture;
    this.stage.load(state.stage);
    this.audio.load(state.audio);
    this.script = this.#script(at.script);
    this.pos = at.pos;
    this.evaluator.blocks = at.blocks;
    this.stack = at.stack.map(({ script, pos }) => ({ script: this.#script(script), pos }));
    if (!this.script || this.stack.some(({ script }) => !script)) throw new Error('the save is in a script that does not exist');
    this.notice = state.notice;
    this.testimony = { slot: at.slot, lines: state.testimony.map((line) => line && this.#inOurLanguage(line, state)) };
    this.areas = [...(at.areas ?? [])];
    this.messageId = at.message ?? 0;
    this.lineId = this.messageId;
    if (state.window) {
      const window = this.#inOurLanguage(state.window, state);
      this.window = { scroll: 0, ...window, lines: [...window.lines] };
    }
    this.savePoint = at;
  }

  /** A save of the moment before a fight, for `loadFight`. Only the flowchart has these: the player can't save there. */
  saveFight(id) {
    return { ...this.save(), at: this.#pointAt(this.commandStart), window: null, fight: { id, carry: this.carry.mode } };
  }

  /** Straight into that fight. What leads up to it is left out. */
  loadFight(state) {
    this.load(state);
    this.carry.prepare(state.fight.carry);
    this.fight(state.fight.id);
  }

  /** A line that the save holds, `{ text }` or `{ lines }`. The save may come from a game in the other language. */
  #inOurLanguage(line, { language: before = 'ja' }) {
    return { ...line, ...(before === language() ? null : this.#translate(line, LINES)) };
  }

  // The language

  /** What a line `{ at, text }` or `{ at, lines }` says in the language of the page. `most`: only so many lines from its end. */
  #translate({ at, lines }, most = Infinity) {
    const script = at && this.#script(at.script);
    if (!script) return {};
    const text = sayingAt(script, at.pos);
    return lines ? { lines: linesOf(text).slice(-most) } : { text };
  }

  /**
   * The page is in the other language now. What is on the screen and in the log goes on in it, and a line that is on its
   * way begins anew. All else is Japanese in here, and the page translates it.
   */
  changeLanguage() {
    const { testimony, log, window, stage, talk, battle } = this;
    for (const line of [...testimony.lines.filter(Boolean), ...log]) Object.assign(line, this.#translate(line));
    Object.assign(window, this.#translate(window, LINES));
    if (this.depth) this.#beginLineAnew();
    if (stage.subtitle && this.#subtitle) stage.subtitle = textAt(this.#subtitle.place, this.#subtitle.text);
    talk?.changeLanguage();
    battle?.talk?.changeLanguage();
  }

  /** The window may still be opening: that goes on. What was typed so far, and what the typing waits for, is gone. */
  #beginLineAnew() {
    const { window, entry, runner, testimony: { slot, lines } } = this;
    const { at } = window;
    Object.assign(window, { lines: [''], scroll: 0, waiting: false });
    entry.lines = [''];
    if (slot) lines[slot - 1].text = '';
    this.column = 0;
    this.rushing = false;
    this.depth = 1;
    runner.waits = runner.waits.filter(({ frames }) => frames);
    runner.translation = null;
    runner.pos = at.pos;
    this.#typeInOurLanguage(at);
  }
}

function own(table, name) {
  return Object.hasOwn(table, name) ? table[name] : null;
}

for (const name of OF_THE_RUNNER) {
  Object.defineProperty(Story.prototype, name, {
    get() { return this.runner[name]; },
    set(value) { this.runner[name] = value; },
  });
}
