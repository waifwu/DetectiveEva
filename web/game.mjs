// `Game` runs the clock, and holds together the story, its picture and sound, the drawn windows (`desk`) and the
// plain menus. The screens in web/windows know nothing else of the page: they use the public methods below.
// page.mjs draws what is on the page, and input.mjs brings the keys and clicks.

import { Assets } from '../engine/assets.mjs';
import { threeDigits } from '../engine/digits.mjs';
import { Guide } from '../engine/guide.mjs';
import { describeItem } from '../engine/items.mjs';
import { LookAhead, placeOf } from '../engine/lookahead.mjs';
import { BEHIND, StaffRoll } from '../engine/roll.mjs';
import { Script } from '../engine/source.mjs';
import { Stage, picturePath } from '../engine/stage.mjs';
import { Silence, Story } from '../engine/story.mjs';
import { TITLE_MUSIC, TITLE_PICTURES, TitleScreen } from '../engine/title.mjs';
import { language, scriptOf, useTexts } from '../engine/translation.mjs';
import { Variables } from '../engine/variables.mjs';
import { Chart, chapterOf, chapterOfStep, stepOf } from './chart.mjs';
import { filesOnDisc, readDisc } from './disc.mjs';
import { byId } from './dom.mjs';
import { textOfFight } from './fight-files.mjs';
import { FullScreen } from './full-screen.mjs';
import { linesOf } from './hint-words.mjs';
import { Input } from './input.mjs';
import { keepLanguage, loadTexts } from './language.mjs';
import { OwnMenus } from './own-menus.mjs';
import { FightPad } from './pad.mjs';
import { PageView } from './page.mjs';
import { fillWithTaps, layDown } from './phone.mjs';
import { pauseWays } from './pause-ways.mjs';
import { Pictures } from './pictures.mjs';
import { PlainMenus } from './plain-menus.mjs';
import { Prefetcher } from './prefetch.mjs';
import { packSaves, readSaveFile } from './save-file.mjs';
import { AUTO, QUICK, SLOTS, addLasting, readLasting, readSave, writeSave } from './saves.mjs';
import { Scenery } from './scenery.mjs';
import { ASKED, FIRST_WINDOWS, OTHER_WINDOWS } from './screens.mjs';
import { applyLevels, applySettings, levelsOf, partOf, readSettings, writeSettings } from './settings.mjs';
import { Sound, fetchSound, loadTune } from './sound.mjs';
import { WindowView } from './three/window-view.mjs';
import { SOUNDS } from './windows/choice.mjs';
import { Desk } from './windows/desk.mjs';
import { Hotspots } from './windows/hotspots.mjs';
import { FightHud } from './windows/hud/fight-hud.mjs';
import { SkipFightQuestion } from './windows/hud/pause.mjs';
import { MessageScreen } from './windows/message.mjs';
import { Toast } from './windows/toast.mjs';

const STEP = 1000 / 60;
const MOST_STEPS = 6; // after a hiccup, catch up by this much at most
const SKIP_SPEED = 8;
const FIRST_CUTSCENE = 100; // below are fights
const BAD_ROUTE = 998; // the flag of a story that can only end badly
const CHAPTERS = 6;
/** What there is a hint for: the player picks something. */
const CHOOSING = new Set(['command', 'choice', 'look', 'items', 'question']);
/** Commands that load a script. A `move` without a name loads its own again and goes on there. `include` doesn't count. */
const LOADING = new Set(['move', 'file', 'battle', 'adv']);
/** Steps that the message window takes to open and to move up a line. */
const PACE = { open: 30, scroll: 7 };
const AT_ONCE = { open: 0, scroll: 0 };
const AFTER_ROLL = '00/yokoku001'; // the preview of chapter 1, which ends at the title
const calm = matchMedia('(prefers-reduced-motion: reduce)');
/**
 * `?all` in the address opens all pictures of EXTRA and all chapters as if the story had been finished.
 * `?plain` takes the plain menus instead of the game's windows. For `?ja` see language.mjs.
 */
const address = new URLSearchParams(location.search);
const OPEN_ALL = address.has('all');
const IS_PLAIN = address.has('plain');

export class Game {
  /** The engine's story, or null while the title is up. */
  story = null;
  /** The piece of cut content that is played instead of the story, see cut-content.mjs, or null. Nothing of it is kept. */
  cut = null;
  /** The staff roll after the story's end, or null. */
  roll = null;
  /** The logos and the title picture. */
  title = null;
  /** Pictures by path, like `pictures.get('itm/001')`. */
  pictures = new Pictures();
  scenery = new Scenery();
  fullScreen = new FullScreen();
  /** The page's `Sound`, or null: browsers allow it only from the first click or key press on. */
  sound = null;
  settings = readSettings();
  /** What outlives a playthrough: `{ finished, seen, reached }`. */
  lasting = readLasting();
  /** Where the player has been in the story, and what was chosen there. */
  chart = new Chart();
  /** Where the menu of commands starts: on the last one, until the story loads a script (0x2cb850). */
  lastCommand = 0;
  /** What went wrong in the engine, or null. */
  problem = null;
  /** The windows over a fight, while there is one. */
  hud = null;
  /** The player's keys, gamepad and fingers in a fight. */
  pad = new FightPad();
  /** Steps that the story has made, for a screen that waits for it to go on. */
  steps = 0;
  /** For tests: the story runs this many times as fast. */
  speed = 1;
  /** For tests: the clock stands, and `step` moves it. */
  still = false;

  #scripts;
  #itemScript;
  #input = null;
  #page;
  #tune = 0;
  #voice = null; // of the line on the screen
  #undrawn = 0; // steps since the last picture
  #wanted; // what the page asks the player now: see `#listWants`
  #asked = null; // the screen that was opened for it
  #owesSave = false;
  #owesQuickSave = false; // at the end of the line
  #fight = null; // the one that the windows and volumes belong to
  #autoSave = null; // when the automatic save was written that leads back into this playthrough
  #prepared = false;
  #cutBefore = null; // the piece that has just been played
  #hasLeft = false; // the end of the story has led on
  #holdsSkip = false; // the key for it is down
  #modeBefore = null; // what the story goes back to when it is let go
  #last = performance.now();
  #owed = 0;
  #ahead; // loads what comes next
  #isDue = false; // to look what that is, as soon as the story stands still
  #nextLanguage = language(); // the one that was asked for last

  /** Call `begin()` once what `loadFirst()` gives is there. */
  constructor(scripts, extras) {
    this.#scripts = scripts;
    /** What the server has read from the disc: `{ chapters, gallery, music, roll, lines }`. */
    this.extras = extras;
    this.#findReached();
    this.#readItems();
    this.#ahead = this.#makePrefetcher();
    /** The drawn windows. See web/windows/desk.mjs. */
    this.desk = new Desk({
      assets: new Assets(readDisc),
      openView: IS_PLAIN ? null : () => new WindowView(byId('windows')),
      openSpots: (on) => new Hotspots(byId('hotspots'), on),
      tell: (text) => { this.#page.tell(text); },
      sound: () => this.sound,
      isCalm: () => calm.matches,
      onplain: () => this.#turnPlain(),
    });
    /** What the player opens. */
    this.menus = new OwnMenus(this);
    /** The plain menus and the dialogs. */
    this.plain = new PlainMenus(this);
    this.#page = new PageView(this);
  }

  // Starting, saving and loading

  /** What the logos and the title menu need: a list of promises. */
  loadFirst() {
    loadTune(TITLE_MUSIC); // it streams, so nobody has to wait for it
    return [...TITLE_PICTURES.map((id) => this.pictures.load(picturePath(id))), ...this.desk.prepare(FIRST_WINDOWS)];
  }

  /** The clock starts, with the logos, and the player's keys count. */
  begin() {
    this.#input = new Input(this);
    fillWithTaps(this.fullScreen);
    this.toTitle();
    this.#last = performance.now();
    requestAnimationFrame(this.#frame);
  }

  #script = (path) => this.#scripts[path] ?? null;

  #newStory(audio, { listen, picture = this.pictures.get } = {}) {
    const story = new Story({
      script: this.#script,
      stage: new Stage(picture),
      assets: this.scenery.assets,
      lines: this.extras.lines,
      audio,
      listen,
    });
    story.playsOpening = false;
    return story;
  }

  #begin() {
    this.wake();
    this.story ??= this.#newStory(this.sound, {
      listen: (event, detail) => this.#heard(event, detail),
      picture: (path) => {
        this.#ahead.took('picture', path);
        return this.pictures.get(path);
      },
    });
    this.story.variables.addLasting(this.lasting);
    this.#clean();
    this.chart.begin();
    this.#autoSave = null;
    this.#isDue = true;
  }

  /** Nothing is left of what was on the screen. */
  #clean() {
    this.cut = null;
    this.desk.clear();
    this.plain.reset();
    this.roll = null;
    this.problem = null;
    this.#wanted = undefined; // so that the next menu is made afresh, even if it is like the last
    this.#asked = null;
    this.menus.forget();
    this.lastCommand = 0;
    this.#voice = null;
    this.#owesQuickSave = false;
  }

  /** After the story has its place. */
  #follow() {
    applySettings(this.settings, this);
    if (this.desk.working) this.desk.open(new MessageScreen({ game: this }));
  }

  /** `chapter` 1 to 6 starts there. `name` starts a script by itself, such as a preview. */
  start({ chapter, name } = {}) {
    this.#begin();
    this.story.start({ chapter, name, lasting: this.lasting });
    this.#follow();
  }

  /** Plays a scene or a fight that was cut, and then leads back to its page of EXTRA. */
  playCut(entry) {
    this.#begin();
    this.cut = entry;
    const { scene: name, fight, cutscene, steps } = entry;
    if (name && !this.#script(`adv/${name}`)) { // the page is newer than the server, which reads the scripts when it starts
      this.desk.clear();
      this.problem = 'The server doesn\'t have this scene yet. Restart the server, then reload this page.';
      return;
    }
    this.story.start({ alone: { name, fight: fight ?? cutscene, steps }, lasting: this.lasting });
    this.#follow();
  }

  /** Leaves everything, and begins with the logos. After a piece that was cut EXTRA comes at once. */
  toTitle() {
    const { cut } = this;
    this.#keepLasting();
    this.sound?.stopAll();
    this.#tune = 0;
    this.story = null;
    this.title = new TitleScreen(new Stage(this.pictures.get));
    this.#clean();
    this.#cutBefore = cut;
    if (cut) {
      this.title.skip();
      if (!this.desk.working) this.plain.page = 'extra';
    }
    this.#ahead.clear();
    this.scenery.forgetAhead();
    this.#isDue = true;
  }

  /** The piece that has just been played: its `id`, once. */
  takeCutBefore() {
    const id = this.#cutBefore?.id;
    this.#cutBefore = null;
    return id;
  }

  /** Pictures seen, lines read and playthroughs finished outlive the story they come from. */
  #keepLasting() {
    if (this.story && !this.cut) this.lasting = addLasting(this.story.variables.lasting);
  }

  /** The story has been finished once: all chapters are open. */
  get finished() {
    return OPEN_ALL || this.lasting.finished > 0;
  }

  /** The last chapter that the player has come to, 0 to 6. A new game may begin with any up to it. */
  get reached() {
    return this.finished ? CHAPTERS : this.lasting.reached;
  }

  /** The saves know of chapters, too: those from before this was kept, and those from a file. */
  #findReached() {
    const reached = [...SLOTS, AUTO, QUICK].map((slot) => chapterOf(readSave(slot)?.state?.at?.script));
    const last = Math.max(...reached);
    if (last > this.lasting.reached) this.lasting = addLasting({ reached: last });
  }

  /** The story has loaded a script. */
  #reach(chapter) {
    if (!chapter || this.cut) return;
    if (chapter > this.lasting.reached) this.lasting = addLasting({ reached: chapter });
    this.chart.reach(chapter);
  }

  /** The flags of the pictures seen, 19000 and more, as a set. Null: all of them. */
  get seen() {
    return OPEN_ALL ? null : new Set(this.lasting.seen);
  }

  get canSave() {
    return Boolean(this.story?.canSave) && !this.problem && !this.cut;
  }

  /** Writes a save. False if the browser has no room, or if this is no moment for it. */
  save(slot) {
    const { story } = this;
    if (!story?.canSave || this.cut) return false;
    this.#keepLasting();
    const thumb = document.createElement('canvas');
    thumb.width = 160;
    thumb.height = 120;
    thumb.getContext('2d').drawImage(byId('scene'), 0, 0, 160, 120);
    const { speaker, lines } = story.log.at(-1) ?? story.window; // after loading a save the log is empty
    const saved = writeSave(slot, {
      state: story.save(),
      chapter: story.variables.string(15),
      place: story.stage.place.text,
      speaker,
      line: lines.join(''),
      picture: thumb.toDataURL('image/jpeg', 0.7),
      passed: this.chart.passed,
    });
    if (slot === AUTO && saved) this.#autoSave = readSave(AUTO).time;
    return saved;
  }

  /** The save in a slot if it really loads. This tries it out of sight, so a damaged one costs the player nothing. */
  #workingSave(slot) {
    const save = readSave(slot);
    return save && !save.broken && this.#works(save, slot) ? save : null;
  }

  /** Its pictures are loaded with it, so that they are there early. `picture` can keep them out. */
  #works({ state }, slot, picture) {
    try {
      this.#newStory(new Silence(), { picture }).load(state);
      return true;
    } catch (error) {
      console.warn(`Save ${slot} is damaged: ${error.message}`);
      return false;
    }
  }

  /** All saves as a file: see `packSaves`. */
  packSaves() {
    this.#keepLasting();
    return packSaves();
  }

  /** The same way back: what `readSaveFile` says of its text. The game knows of the lasting record in it at once. */
  readSaveFile(text) {
    const found = readSaveFile(text, (save) => this.#works(save, 'in the file', () => null)); // or 40 saves would load all theirs
    return found && {
      ...found,
      commit: () => {
        if (!found.commit()) return false;
        this.lasting = readLasting();
        this.#findReached();
        this.chart.refresh();
        this.story?.variables.addLasting(this.lasting);
        return true;
      },
    };
  }

  /** Goes on from a save. False if there is none that works: then nothing has changed. */
  load(slot) {
    const save = this.#workingSave(slot);
    if (!save) return false;
    this.#begin();
    this.chart.begin(save.passed);
    this.story.load(save.state);
    if (slot === AUTO) this.#autoSave = save.time;
    this.#follow();
    return true;
  }

  /** From the flowchart back to one of its steps. False if that doesn't work: then nothing has changed. */
  jumpTo(key) {
    const visit = this.chart.visit(key);
    if (!visit) return false;
    const { state } = visit;
    if (!state) { // the beginning of a chapter
      const chapter = chapterOfStep(key);
      this.start(chapter > 1 ? { chapter } : {});
      this.chart.beginAt(key);
      this.chart.reach(chapter);
      return true;
    }
    if (!this.#works({ state }, `for ${key}`)) return false;
    this.#begin();
    this.chart.beginAt(key);
    if (state.fight) this.story.loadFight(state);
    else this.story.load(state);
    this.#follow();
    return true;
  }

  // One more save, without a question and without a list

  /** Not in cutscenes and fights, nor on a route that can only end badly. In the middle of a line it is made at its end. */
  get canQuickSave() {
    const { story } = this;
    if (this.canSave) return true;
    return Boolean(story) && !this.cut && !story.over && !story.inCutscene && !story.notice && !this.problem && !story.variables.flag(BAD_ROUTE);
  }

  quickSave() {
    if (!this.canQuickSave) this.notify('ここではセーブできません');
    else if (this.canSave) this.#saveQuickly();
    else this.#owesQuickSave = true;
  }

  #saveQuickly() {
    this.#owesQuickSave = false;
    this.notify(this.save(QUICK) ? 'クイックセーブしました' : 'セーブできませんでした');
  }

  /** Whether there is a quick save. */
  get hasQuickSave() {
    return readSave(QUICK) !== null;
  }

  quickLoad() {
    if (!this.load(QUICK)) this.notify('クイックセーブを読み込めません');
  }

  /** A few words that go by themselves. */
  notify(text) {
    if (!this.desk.working) return;
    this.desk.find(Toast)?.close({ atOnce: true });
    this.desk.open(new Toast(text));
  }

  /** Whether CONTINUE leads back into this playthrough. Another tab may have written its own save over that one. */
  get autoSaved() {
    return this.#autoSave !== null && readSave(AUTO)?.time === this.#autoSave;
  }

  /** Whether CONTINUE has somewhere to go. This reads the whole save, so ask once and not at every step. */
  canResume() {
    return this.#workingSave(AUTO) !== null;
  }

  /** CONTINUE: back to the last choice, which is saved by itself. */
  resume() {
    return this.load(AUTO);
  }

  /** Takes over new settings, like `{ textSpeed: 5 }`, keeps them, and lets the game follow at once. */
  changeSettings(changes) {
    Object.assign(this.settings, changes);
    writeSettings(this.settings);
    applySettings(this.settings, this);
  }

  #readItems() {
    this.#itemScript = new Script('adv/item01', scriptOf('items', this.#scripts['adv/item01']));
  }

  /**
   * The game goes on in another language where it is, 'en', 'es' or 'ja', and starts in it from now on. Only the signs in a 3D
   * scene that is on stay as they are until the next one. False if the server didn't give its texts: then nothing has changed.
   */
  async changeLanguage(name) {
    this.#nextLanguage = name;
    let texts = null;
    try {
      texts = await loadTexts(name);
    } catch (error) {
      console.warn(`The texts of the language can't be loaded: ${error.message}`);
      return name !== this.#nextLanguage; // the player has gone on to another one meanwhile
    }
    await null; // not in the middle of a key press, for all screens are opened anew
    if (name !== this.#nextLanguage || name === language()) return true;
    useTexts(texts);
    keepLanguage(name);
    this.#readItems();
    this.story?.changeLanguage();
    this.roll?.changeLanguage(scriptOf('roll', this.extras.roll));
    this.pictures.changeLanguage();
    this.#page.showLanguage();
    if (this.desk.working) this.desk.reopen();
    else this.#wanted = undefined; // so that the plain menu is made anew
    return true;
  }

  /** A piece of evidence: `{ name, lines, picture }`. */
  describe(item) {
    return describeItem(this.#itemScript, item, this.story?.variables ?? new Variables()); // EXTRA has no story
  }

  #heard(event, detail) {
    if (event === 'message') {
      this.#page.say(detail);
      this.#voice = this.sound.spoken;
      this.sound.spoken = null;
    }
    if (event === 'file') this.#reach(chapterOf(detail.name));
    if (event === 'fight' && detail.played) this.#come(`fight ${detail.id}`, () => ({ state: this.story.saveFight(detail.id) }));
    if (event === 'over' && detail.where === 'gameover') this.chart.fail();
    if (event === 'command' && LOADING.has(detail.name)) this.lastCommand = 0;
    if (event === 'cutscene' || (event === 'fight' && detail.played)) {
      const kind = event === 'fight' ? 'fight' : 'scene';
      this.#prepare(`${kind} ${detail.id}`, this.#textOf(kind, detail.id));
      this.#ahead.took(kind, detail.id); // now that it loads, so that the one after it waits
    }
    if (event === 'message' || event === 'cutscene') this.#isDue = true;
    if (event === 'missing') console.warn(`The disc has no ${detail.name} (asked for at ${detail.at})`);
  }

  // Hints and the flowchart

  /** Whether the player can be told what to do next: not in cutscenes and fights, but at whatever is asked there. */
  get hasHint() {
    const { story, roll } = this;
    return Boolean(story) && !this.cut && !roll && !story.over && !story.battle && !story.notice && (!story.inCutscene || Boolean(story.request));
  }

  /** The lines of a hint. A copy of the story looks for it, a little at a time, as long as `isWanted()`. */
  async findHint({ isWanted }) {
    const { story } = this;
    if (story.variables.flag(BAD_ROUTE)) return ['この先はゲームオーバーです', '前の場面に戻ってください'];
    if (!CHOOSING.has(story.request?.type)) return ['このまま読み進めてください'];
    const rest = () => new Promise((done) => { if (isWanted()) setTimeout(done); });
    const found = await new Guide({ script: this.#script, rest }).find(placeOf(story)).catch((error) => {
      console.warn(`No hint: ${error.message}`);
      return null;
    });
    if (!found) return ['ヒントは見つかりませんでした'];
    return found.picks.length ? linesOf(found.picks, (item) => this.describe(item).name) : ['このまま読み進めてください'];
  }

  /** The player has come to one of its steps. On a route that can only end badly there are none. */
  #come(key, look) {
    if (!this.cut && !this.story.variables.flag(BAD_ROUTE)) this.chart.come(key, look);
  }

  #noteRequest(request) {
    const { story } = this;
    const step = story.canSave && stepOf(story);
    if (!step) return;
    const names = { search: () => story.stage.place.text, testimony: () => request.lines[0]?.speaker.replace(/証言.*$/, '') }; // ［ヒカリ証言１］
    this.#come(step.key, () => ({ state: story.save(), name: names[step.kind]?.() ?? '', options: request.options }));
  }

  /** What the player says to a request of the story. */
  answer(value) {
    const { story, chart } = this;
    const step = story.request && stepOf(story);
    if (step?.kind === 'choice' && step.key === chart.at) chart.pick(value);
    story.answer(value);
  }

  /** The script that says what a scene or fight needs, or a promise of it. */
  #textOf(kind, id) {
    if (kind === 'scene') return this.#scripts[`btl/${threeDigits(id)}/start`] ?? '';
    return filesOnDisc().then((files) => textOfFight(id, this.#scripts, files));
  }

  /** Until the files are there the story waits, behind the black that every scene and fight starts with. */
  #prepare(name, script) {
    this.scenery.prepare(name, script, { sounds: (numbers) => this.sound?.prepare(numbers) });
  }

  // What comes next is loaded while the player reads

  #makePrefetcher() {
    const look = new LookAhead({ script: this.#script });
    const sound = (kind) => (name) => (this.sound ? this.sound.loadAhead(kind, name) : fetchSound(kind, name));
    const scene = (kind) => (id) => this.scenery.load(`${kind} ${id}`, this.#textOf(kind, id));
    return new Prefetcher({
      look: (place) => look.run(place),
      load: {
        picture: this.pictures.load,
        ...Object.fromEntries(['voice', 'effect', 'jingle'].map((kind) => [kind, sound(kind)])),
        music: async (n) => { if (this.sound?.tune?.n !== n) loadTune(n); },
        ...Object.fromEntries(['scene', 'fight'].map((kind) => [kind, scene(kind)])),
      },
      wants: ({ kind }) => {
        if (kind === 'voice') return this.story?.mode !== 'skip'; // then nobody hears them
        if (kind !== 'scene' && kind !== 'fight') return true;
        // The next one must not keep the one waiting that begins, and a fight must run smoothly.
        return this.scenery.playable && !this.scenery.loading && !this.story?.battle;
      },
    });
  }

  /** At every line, question and scene. While the story skips, only when what is known runs out. */
  #lookAhead() {
    const { story } = this;
    if (!this.#ahead.isShort && (!this.#isDue || story?.mode === 'skip')) return;
    if (!story && !this.title.ready) return; // the logos and the title come first
    const place = placeOf(story ?? this.#afterTitle());
    if (!place) return; // it stands still soon
    this.#isDue = false;
    this.#ahead.ahead(place);
  }

  /** Where the first line of the title menu leads: CONTINUE, or NEW GAME. */
  #afterTitle() {
    const story = this.#newStory(new Silence());
    const save = this.#workingSave(AUTO);
    if (save) story.load(save.state);
    else story.start({ lasting: this.lasting });
    return story;
  }

  // Sound

  /** At a click or key press: starts the sound, or wakes it up. */
  wake() {
    if (!this.sound) {
      this.sound = new Sound(levelsOf(this.settings, partOf(this.story)));
      this.sound.onask = (kind, name) => { if (this.story && !this.desk.holds) this.#ahead.took(kind, name); }; // no sample of the options
      this.sound.prepare(Object.values(SOUNDS));
      if (!this.story) this.playTune(this.#tune);
    } else if (!document.hidden) this.sound.wake();
  }

  /** The page goes out of sight, or comes back. */
  setAsleep(asleep) {
    if (asleep) {
      this.#keepLasting();
      // Nobody comes back into the middle of a fight. One that stands or loads would keep the press for later, and then pause.
      if (this.canPauseFight) this.pad.tap('start');
    }
    this.sound?.setAsleep(asleep);
  }

  /** Music outside of the story, or none for 0. It starts as soon as the browser allows it. */
  playTune(n) {
    this.#tune = n;
    this.sound?.music(n, 1, 30);
  }

  /** A recording on its own, for EXTRA. Null stops it. */
  playVoice(name) {
    if (name === null) this.sound?.stopVoice();
    else this.sound?.voiceAgain({ name, volume: 1 });
  }

  /** Says the line on the screen again, unless a voice is speaking (0x2ba520). */
  repeatVoice() {
    if (this.#voice && this.story?.window.waiting && !this.desk.holds && !this.sound.voicePlaying()) {
      this.sound.voiceAgain(this.#voice);
    }
  }

  // Buttons and keys

  /** 'auto' or 'skip', on or off. Skip runs until the next choice, or until a key is pressed. */
  toggleMode(mode) {
    if (this.problem || this.desk.holds || this.story?.battle) return;
    if (this.story?.mode === mode) this.story.setMode('normal');
    else if (mode !== 'skip' || this.settings.skip !== 0) this.story?.setMode(mode);
  }

  /**
   * The key for Skip is down, or let go. Until then the story runs ahead, over new lines, too, and goes on running after a
   * choice. In a cutscene or the staff roll it does the same as the button for skipping.
   */
  holdSkip(isDown) {
    this.#holdsSkip = isDown;
    if (isDown && this.canSkipScene) this.skipScene();
  }

  /** Every step. In fights, scenes and previews there is nothing to go back to. */
  #followSkipKey() {
    const { story } = this;
    if (!story || story.over || story.battle || story.inCutscene || story.notice) this.#modeBefore = null;
    else if (this.#holdsSkip) {
      if (story.request || story.mode === 'skip') return;
      this.#modeBefore ??= story.mode;
      story.setMode('skip', { evenNew: true });
    } else if (this.#modeBefore !== null && !story.request) {
      story.setMode(this.#modeBefore);
      this.#modeBefore = null;
    }
  }

  /** Whether a cutscene or the staff roll can be skipped now. Not while a menu lies over it. */
  get canSkipScene() {
    return Boolean(this.roll || this.story?.canSkipCutscene) && !this.problem && !this.desk.holds;
  }

  /** The same for a fight that isn't won yet. Also in its pause, and at the question after a lost one. */
  get canSkipFight() {
    const { battle } = this.story ?? {};
    if (!battle || battle.result === 1 || this.problem) return false;
    return !this.desk.holds || this.isFightPaused;
  }

  /** Skips the cutscene or the fight, if the player says yes, or the staff roll. */
  skipScene() {
    if (this.canSkipFight) this.#askToSkipFight();
    if (!this.canSkipScene) return;
    if (this.roll) this.start({ name: AFTER_ROLL });
    else this.story.askToSkip();
  }

  #askToSkipFight() {
    const fight = this.story.battle;
    this.desk.open(new SkipFightQuestion({
      answer: (yes) => { if (yes && this.story?.battle === fight) this.story.skipFight(); },
    }));
  }

  /** Whether a fight only counts as won because the player asked for the plain menus: it needs the drawn windows. */
  get leavesOutFights() {
    return IS_PLAIN && this.scenery.playable;
  }

  /** Whether the keys go to a fight now. */
  get isFighting() {
    return Boolean(this.story?.battle) && !this.story.over && !this.desk.active && !this.paused;
  }

  /** Whether START would pause the fight now. */
  get canPauseFight() {
    return this.isFighting && this.story.battle.canPause;
  }

  /** Whether a fight is in its pause, with nothing over that. */
  get isFightPaused() {
    return Boolean(this.hud?.isPaused);
  }

  /** The START button: the pause of a fight, or on with it. */
  pauseFight() {
    if (this.isFightPaused) this.hud.resume();
    else if (this.canPauseFight) this.pad.tap('start');
  }

  /** The confirm key or a click, when no menu has a use for it. */
  press() {
    if (this.roll) return;
    if (!this.story) this.title.skip();
    else if (!this.story.battle) this.story.press();
    else if (this.story.battle.frozen) this.pad.tap('circle'); // takes the big text away
  }

  // The clock

  /** Whether everything stands: there was an error, or a dialog of the page is open. */
  get paused() {
    return Boolean(this.problem || document.querySelector('dialog[open]'));
  }

  /** Whether a fight, a cutscene or the first half of the staff roll is on. */
  get hasScenery() {
    if (this.roll) return this.roll.world.place !== null;
    return Boolean(this.story?.battle) || this.story?.inCutscene >= FIRST_CUTSCENE;
  }

  #frame = (now) => {
    requestAnimationFrame(this.#frame);
    if (this.hasScenery) this.scenery.work();
    else this.scenery.clear();
    const stands = this.paused || this.desk.holds || this.story?.request?.type === 'skip';
    this.sound?.hold(Boolean((this.story || this.roll) && stands));
    this.sound?.listenFrom(this.story?.battle?.arena.camera ?? null);
    this.#input?.readGamepad();
    this.#owed = Math.min(this.#owed + now - this.#last, STEP * MOST_STEPS);
    this.#last = now;
    const steps = Math.floor(this.#owed / STEP);
    this.#owed -= steps * STEP;
    if (!this.still) this.step(steps);
  };

  /** Moves everything on by some steps and draws it. */
  step(steps = 1) {
    for (let i = 0; i < steps; i += 1) this.#step();
    this.#ask(); // also while everything stands: the notice of an error is a menu, too
    this.desk.draw();
    this.#page.draw(this.#takeSteps());
    if (this.#owesSave && this.canSave) this.save(AUTO);
    this.#owesSave = false;
    if (this.#owesQuickSave && this.canSave) this.#saveQuickly();
    this.#lookAhead();
  }

  #takeSteps() {
    const steps = this.#undrawn;
    this.#undrawn = 0;
    return steps;
  }

  #step() {
    if (this.paused) return;
    if (!this.desk.holds && !this.scenery.loading) this.#advance();
    this.#followFight();
    this.#ask();
    this.desk.update();
  }

  /** A fight has windows and volumes of its own. */
  #followFight() {
    const fight = this.story?.battle ?? null;
    if (fight && this.scenery.broken) this.story.skipFight(); // the graphics card has gone for good
    if (fight === this.#fight) return;
    this.#fight = fight;
    this.hud?.close();
    this.hud = fight && this.desk.working ? this.desk.open(new FightHud({
      fight, device: () => this.pad.device, ways: () => pauseWays(this),
    })) : null;
    applyLevels(this.settings, this);
  }

  #advance() {
    this.plain.update();
    if (this.story) {
      this.story.pace = calm.matches ? AT_ONCE : PACE;
      this.story.world.steady = calm.matches;
      this.story.playsFights = this.scenery.playable && this.desk.working;
    }
    this.#followSkipKey();
    const times = this.speed * (this.story?.mode === 'skip' ? SKIP_SPEED : 1);
    try {
      for (let i = 0; i < times && !this.scenery.loading; i += 1) this.#advanceOnce();
    } catch (error) {
      console.error(error);
      const where = this.roll ? 'in the staff roll' : `at ${this.story?.location}`;
      this.desk.clear();
      this.problem = `The game stopped ${where}: ${error.message}.`;
      this.sound?.stopAll();
    }
  }

  #advanceOnce() {
    const { story, roll } = this;
    this.steps += 1;
    if (story?.request?.type !== 'skip') this.#undrawn += 1;
    if (roll) {
      roll.update();
      if (roll.over) this.start({ name: AFTER_ROLL });
    } else if (!story) this.title.update();
    else this.#advanceStory(story);
    this.#prepareWindows();
  }

  /** It ends in a step, or with the answer to a question. */
  #advanceStory(story) {
    if (!story.over) {
      this.#hasLeft = false;
      this.pad.step(story.battle ?? null);
      story.update();
    } else if (this.#hasLeft) story.stage.update();
    if (!story.over || this.#hasLeft) return;
    this.#hasLeft = true;
    if (story.over === 'title') this.toTitle();
    else if (story.over === 'ending') this.#startRoll();
    else if (story.over === 'gameover') this.#gameOver();
  }

  /** The files of all other windows come once the title is up, so that they don't hold it up. */
  #prepareWindows() {
    if (this.#prepared || !(this.story || this.title.ready)) return;
    this.#prepared = true;
    this.desk.prepare(OTHER_WINDOWS);
  }

  /** The picture sinks into black and the effects die away (0x34fb20). The jingle plays on. */
  #gameOver() {
    this.#keepLasting();
    this.story.stage.close('black', 360);
    this.sound.fadeEffects(100);
  }

  #startRoll() {
    this.#keepLasting();
    this.desk.clear();
    this.#prepare('roll', BEHIND);
    this.roll = new StaffRoll({
      script: scriptOf('roll', this.extras.roll), picture: this.pictures.get, audio: this.sound, assets: this.scenery.assets,
    });
  }

  // What the player is asked

  /** What a menu is needed for now: a request of the story, or the name of one of our own. It changes only when it must. */
  #listWants() {
    if (this.problem) return 'problem';
    if (this.roll) return null;
    if (!this.story) {
      if (this.plain.page === 'title' && this.desk.working) return 'title'; // it knows the logos, too
      return this.title.ready ? this.plain.page : null;
    }
    if (this.story.over) return this.story.over === 'gameover' ? 'gameover' : null;
    return this.story.request;
  }

  /** Puts up the menu for it, drawn or plain, and takes away the one before. */
  #ask() {
    const wanted = this.#listWants();
    if (wanted === this.#wanted) return;
    this.#wanted = wanted;
    this.#asked?.close();
    this.#asked = null;
    const isRequest = wanted !== null && typeof wanted === 'object';
    this.#owesSave = isRequest && wanted.type !== 'save';
    this.#isDue ||= isRequest;
    if (isRequest) this.#noteRequest(wanted);
    const Type = ASKED[isRequest ? wanted.type : wanted];
    const isDrawn = Boolean(Type) && this.desk.working;
    this.plain.show(isDrawn ? null : wanted);
    if (!isDrawn) return;
    const answer = (value) => {
      this.#asked = null; // it closes by itself, when it wants to
      this.answer(value);
    };
    this.#asked = Type.ask({ game: this, request: wanted, answer });
    if (wanted === 'title' && this.#cutBefore) this.menus.openExtra({ cut: this.takeCutBefore() });
  }

  /** The windows can't be drawn: the plain menus take over where the player is. */
  #turnPlain() {
    this.#wanted = undefined;
    this.#asked = null;
    this.menus.forget();
    this.#page.showMode();
    layDown(false); // the dialogs of the page can't lie
  }
}
