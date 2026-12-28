// The menus that the player opens, and not the story: pause, log, help, files and options, EXTRA, and the way back to
// the title. Each takes the place of the one before, and the same key closes it again. Only the pause menu stays open
// below the others, for most of them are picked in it, and lead back to it.

import { SOUNDS } from './windows/choice.mjs';
import { CutPage } from './windows/cut.mjs';
import { FilePage } from './windows/files.mjs';
import { FlowchartScreen } from './windows/flowchart.mjs';
import { Frame } from './windows/frame.mjs';
import { GalleryPage } from './windows/gallery.mjs';
import { HelpScreen } from './windows/help.mjs';
import { HintScreen } from './windows/hint.mjs';
import { LogScreen } from './windows/log.mjs';
import { MusicPage } from './windows/music.mjs';
import { DisplayPage, VolumePage } from './windows/options.mjs';
import { PauseMenu } from './windows/pause.mjs';
import { Question } from './windows/prompts.mjs';

const BAD_ROUTE = 998; // the flag of a story that can only end badly
/** Over these nothing opens: an answer has to come first. */
const ANSWERS = ['save', 'fight', 'skip', 'continue'];
/** In the original nothing opens over these, either, for the picture is in use (0x2c3b90). Here the pause menu does. */
const ALONE = ['look', 'items', 'detail', ...ANSWERS];

/** The frame of the files and options, told from that of EXTRA. */
class FileFrame extends Frame {}

export class OwnMenus {
  #game;
  #stack = []; // the screens: one, or the pause menu and what was opened over it

  constructor(game) {
    this.#game = game;
  }

  /** Nothing is on the screen any more. */
  forget() {
    this.#stack = [];
  }

  /** The one that was opened last, if it is still there. */
  get #open() {
    return this.#stack.findLast(({ isOpen }) => isOpen) ?? null;
  }

  /** Something has to be answered first: until then none of these menus opens. */
  get mustAnswer() {
    const { desk, story, isFightPaused } = this.#game;
    if (!desk.working) return false;
    if (isFightPaused) return false; // from there everything can be reached
    return ['save', 'skip'].includes(story?.request?.type) || (desk.holds && !this.#open?.reachable);
  }

  /** Whether the pause menu may open: everywhere but on the title, for it is the only way to the rest. */
  get canPause() {
    const { story, roll, problem } = this.#game;
    if (problem || this.mustAnswer) return false;
    return Boolean(roll) || (Boolean(story) && !story.over && !story.battle && !ANSWERS.includes(story.request?.type));
  }

  /** Whether the story is at a place where the original has the log. */
  get hasLog() {
    const { story, roll } = this.#game;
    return !roll && !story.notice && !story.inCutscene && !ALONE.includes(story.request?.type);
  }

  /** Whether the log may open now, and the windows of the story go away. */
  get canLog() {
    return this.canPause && this.hasLog;
  }

  /** Whether scrolling up opens the log now. Over other menus it doesn't, and in the log it scrolls. */
  get scrollsToLog() {
    const { desk } = this.#game;
    return desk.working && this.canLog && !desk.holds;
  }

  /** Whether a finger needs a button for the pause menu now. Over a picture in use it would be in the way. */
  get offersPause() {
    const { desk, story } = this.#game;
    return this.canPause && !desk.holds && !ALONE.includes(story?.request?.type);
  }

  /** The help may open on the title screen, too. */
  get canHelp() {
    const { story, roll, canPauseFight, isFightPaused } = this.#game;
    if (story?.battle) return canPauseFight || isFightPaused;
    return story || roll ? this.canPause : !this.mustAnswer;
  }

  /** The pause menu, or that of a fight. */
  openPause() {
    const { desk, story, plain } = this.#game;
    if (desk.working && story?.battle) this.#game.pauseFight();
    else if (!this.canPause) return;
    else if (desk.working) this.#toggle(PauseMenu);
    else plain.openPause();
  }

  /** What was said so far. */
  openLog() {
    if (this.canLog) this.#toggle(LogScreen);
  }

  /** What the keys do. For a fight that stands in its pause. */
  openHelp() {
    if (this.#isOpen(HelpScreen)) this.#open.close();
    else if (this.#game.story?.battle) this.#game.pauseFight();
    else if (this.canHelp) this.#toggle(HelpScreen);
  }

  /** Over the pause of a fight: the buttons of a gamepad, to change them. */
  openButtons() {
    this.#replace(new HelpScreen({ game: this.#game, page: 'padFights' }));
  }

  /** Whether something of the page's own may open on the title, or in the pause of a fight, as well as in the story. */
  get #canOpen() {
    const { desk, story, roll, title, isFightPaused } = this.#game;
    if (!desk.working) return false;
    return story || roll ? this.canPause || isFightPaused : title.ready && !this.mustAnswer;
  }

  /** What to do next. */
  openHint() {
    if (this.#game.desk.working && this.canPause && this.#game.hasHint) this.#toggle(HintScreen);
  }

  /** The way through the story so far, and back to any step of it. */
  openChart() {
    if (this.#canOpen && !this.#game.chart.isEmpty) this.#toggle(FlowchartScreen);
  }

  /** Asks whether to go back to the quick save, and does it. Also after GAME OVER. */
  askToQuickLoad() {
    const game = this.#game;
    if (!game.desk.working) {
      game.quickLoad();
      return;
    }
    if (!this.#canOpen && (game.story?.over !== 'gameover' || this.mustAnswer)) return;
    if (!game.hasQuickSave) {
      game.notify('クイックセーブがありません');
      return;
    }
    game.desk.open(new Question({
      window: 60,
      text: 'クイックセーブをロードしますか？',
      about: 'Load the quick save?',
      start: 'yes',
      holds: true,
      answer: (yes) => { if (yes) game.quickLoad(); },
    }));
  }

  #isOpen(Type) {
    return Boolean(this.#open?.isOpen) && this.#open instanceof Type;
  }

  #toggle(Type) {
    if (this.#isOpen(Type)) this.#open.close();
    else if (Type === PauseMenu && this.#stack.some((one) => one instanceof PauseMenu && one.isOpen)) {
      this.#open.close({ atOnce: true }); // back to it
    } else if (this.#game.desk.working) this.#replace(new Type({ game: this.#game }));
  }

  #replace(screen) {
    if (!this.#isOpen(PauseMenu)) this.#open?.close({ atOnce: true });
    this.#stack = [...this.#stack.filter(({ isOpen }) => isOpen), this.#game.desk.open(screen)];
  }

  /**
   * The file menu and the options. `at` puts the cursor on 'save', 'load' or 'options'. Without it, as with the key,
   * the cursor starts on the tabs, and only when the original opens it too (0x2c3d30). `inside: false` puts it on the
   * tabs, too. After an error the windows stand still, and the plain dialogs take their place.
   */
  openFiles(at = null, { inside = at !== null } = {}) {
    const game = this.#game;
    const { desk, story, canSave, problem } = game;
    if (!desk.working || problem) {
      if (at) game.plain.openFiles(at);
      return;
    }
    if (this.mustAnswer) return;
    if (!at && this.#isOpen(FileFrame)) {
      this.#open.close();
      return;
    }
    const isBad = Boolean(story?.variables.flag(BAD_ROUTE) && story.window.waiting);
    if (!at && !isBad && !(canSave && !ALONE.includes(story.request?.type))) return;
    const file = (kind) => new FilePage({ game, kind, at });
    const options = [new VolumePage({ game }), new DisplayPage({ game })];
    const pages = canSave ? [file('all'), ...options] : at === 'load' ? [file('load')] : options;
    this.#replace(new FileFrame({
      name: 'Files and options', pages, start: canSave && at === 'options' ? 1 : 0, inside,
    }));
    if (canSave) desk.play(SOUNDS.files);
  }

  /** The gallery, the music and what was cut, from the title. `cut`: the `id` of a piece of that, to put the cursor on. */
  openExtra({ cut } = {}) {
    const game = this.#game;
    const pages = [new GalleryPage({ game }), new MusicPage({ game }), new CutPage({ game, at: cut })];
    this.#replace(new Frame({ name: 'Extra', pages, ...(cut && { start: pages.length - 1, inside: true }) }));
  }

  /** Asks whether to go back to the title, or from what was cut to its page, and does it. */
  askToLeave() {
    const game = this.#game;
    if (!game.story || game.story.over || game.problem) game.toTitle();
    else if (!game.desk.working) game.plain.askToLeave();
    else if (!this.mustAnswer) {
      const loss = game.autoSaved ? 'CONTINUE returns to the last choice.' : 'What is not saved is lost.';
      game.desk.open(new Question({
        window: 60,
        text: game.cut ? 'ＥＸＴＲＡに戻りますか？' : 'タイトルに戻りますか？',
        about: game.cut ? 'Back to EXTRA?' : `Back to the title? ${loss}`,
        start: 'no',
        holds: true,
        answer: (yes) => { if (yes) game.toTitle(); },
      }));
    }
  }

  /** Hides the windows of the story, or brings them back (0x2c3f70). */
  toggleWindows() {
    const { desk, story } = this.#game;
    if (desk.hidden) desk.hidden = false;
    else if (this.canLog && desk.working && !desk.holds && (story.window.open || story.request)) desk.hidden = true;
  }
}
