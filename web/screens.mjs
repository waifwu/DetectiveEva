// Which drawn screen answers what, and whose files are loaded first.

import { ChoiceScreen, CommandScreen, SkipQuestion } from './windows/commands.mjs';
import { CutPage } from './windows/cut.mjs';
import { DetailScreen, EvidenceScreen } from './windows/evidence.mjs';
import { FilePage } from './windows/files.mjs';
import { FlowchartScreen } from './windows/flowchart.mjs';
import { Frame } from './windows/frame.mjs';
import { GalleryPage } from './windows/gallery.mjs';
import { GameOverScreen } from './windows/game-over.mjs';
import { HelpScreen } from './windows/help.mjs';
import { HintScreen } from './windows/hint.mjs';
import { ContinueQuestion } from './windows/hud/continue.mjs';
import { FightHud } from './windows/hud/fight-hud.mjs';
import { LogScreen } from './windows/log.mjs';
import { LoupeScreen } from './windows/loupe.mjs';
import { MessageScreen } from './windows/message.mjs';
import { MusicPage } from './windows/music.mjs';
import { DisplayPage, VolumePage } from './windows/options.mjs';
import { PauseMenu } from './windows/pause.mjs';
import { PLATE } from './windows/plate.mjs';
import { ListScreen, Question } from './windows/prompts.mjs';
import { QuestioningScreen } from './windows/questioning.mjs';
import { SavePrompt } from './windows/save-prompt.mjs';
import { TitleMenu } from './windows/title.mjs';

/**
 * By the type of the story's request, and for the title and the end. `ask` of the class opens it. What isn't here, such
 * as a fight or an error, has a plain menu.
 */
export const ASKED = {
  command: CommandScreen,
  choice: ChoiceScreen,
  look: LoupeScreen,
  items: EvidenceScreen,
  detail: DetailScreen,
  question: QuestioningScreen,
  save: SavePrompt,
  skip: SkipQuestion,
  continue: ContinueQuestion,
  title: TitleMenu,
  gameover: GameOverScreen,
};

const windowsOf = (classes) => [...new Set(classes.flatMap(({ windows }) => windows))];

/** The windows whose files are loaded first, and those that follow once the title is up. */
export const FIRST_WINDOWS = [...windowsOf([TitleMenu, ListScreen]), PLATE];
export const OTHER_WINDOWS = windowsOf([
  MessageScreen, ...Object.values(ASKED), Question, Frame, FilePage, VolumePage, DisplayPage, GalleryPage, MusicPage, CutPage,
  PauseMenu, LogScreen, HelpScreen, HintScreen, FlowchartScreen, FightHud,
]);
