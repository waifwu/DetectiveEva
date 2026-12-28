// What the player can do from the pause. One list for the drawn menu, for the plain one, and for the pause of a fight,
// so that all three offer the same.
//
// `{ id, label, gloss, disabled, closes, go }`: `label` is Japanese, in the words of the game's own help. `gloss` is the
// English line, and says why if the way is `disabled`. `closes`: the pause ends first. The others open over it, and lead
// back to it. `go` gives false if it makes a sound of its own.

import { isGamepad } from './windows/hud/names.mjs';

const NO_SAVE = "You can't save here";
const NOTHING_TO_SKIP = "This part can't be skipped";

/** The ways of the pause that make sense now, from top to bottom. */
export function pauseWays(game) {
  const { story, roll, menus, canSave, desk, pad } = game;
  const isFight = !roll && Boolean(story.battle);
  const isScene = Boolean(roll) || Boolean(story.inCutscene || story.notice);
  const files = (at) => () => {
    menus.openFiles(at);
    return !canSave;
  };
  const scene = (label, gloss, isOpen) => ({
    id: 'skip', label, gloss: isOpen ? gloss : NOTHING_TO_SKIP, disabled: !isOpen, closes: true, go: () => game.skipScene(),
  });

  const back = { id: 'back', label: isFight ? '戦闘に戻る' : 'ゲームに戻る', gloss: isFight ? 'Back to the fight' : 'Back to the game', closes: true, go() {} };
  const load = { id: 'load', label: 'ロード', gloss: 'Load a save', go: files('load') };
  const options = { id: 'options', label: 'オプション', gloss: 'Settings', go: files('options') };
  const keys = { id: 'help', label: 'ボタン確認', gloss: 'What the keys do', go: () => menus.openHelp() };
  const help = desk.working ? [keys] : []; // the log and this are drawn only
  const title = {
    id: 'leave', label: game.cut ? 'ＥＸＴＲＡに戻る' : 'タイトルに戻る', gloss: game.cut ? 'Back to EXTRA' : 'Back to the title', go: () => menus.askToLeave(),
  };
  if (isFight) {
    // The keys stand in the pause already. The question whether to skip comes over it, like that before the title.
    const skip = { ...scene('戦闘をスキップ', 'Skip this fight', story.battle.result !== 1), closes: false };
    const buttons = { id: 'buttons', label: 'ボタン確認', gloss: 'The buttons of the controller, and how to change them', go: () => menus.openButtons() };
    return [back, skip, options, ...(desk.working && isGamepad(pad?.device) ? [buttons] : []), title];
  }
  if (isScene) {
    const label = roll ? 'スタッフロールをスキップ' : 'イベントをスキップ';
    return [back, scene(label, 'Skip this scene', Boolean(roll || story.canSkipCutscene)), load, options, ...help, title];
  }

  // With something to choose on the screen the original's line for skipping does nothing, either (0x2c40c0).
  const refusal = story.request ? 'There is something to choose now' : null;
  const isAuto = story.mode === 'auto';
  return [
    back,
    {
      id: 'skip', label: '次の選択肢までスキップ', gloss: refusal ?? 'Skip to the next choice', disabled: refusal !== null, closes: true,
      go: () => story.setMode('skip', { evenNew: true }),
    },
    {
      id: 'auto', label: isAuto ? 'オートテキスト解除' : 'オートテキスト', disabled: refusal !== null, closes: true,
      gloss: refusal ?? (isAuto ? 'Lines wait for you again' : 'Lines move on by themselves'),
      go: () => story.setMode(isAuto ? 'normal' : 'auto'),
    },
    ...(desk.working ? [{ id: 'log', label: '読み返しモード', gloss: 'Read past lines again', disabled: !menus.hasLog, go: () => menus.openLog() }] : []),
    { id: 'save', label: 'セーブ', gloss: canSave ? 'Save' : NO_SAVE, disabled: !canSave, go: files('save') },
    load, options, ...help, title,
  ];
}

/**
 * The small ways beside those: a save without a question, back to it, a hint, and the flowchart. They have keys of their
 * own. `hasWindow`: only the drawn windows have them.
 */
export function quickWays(game) {
  const { story, roll, menus, canQuickSave, hasQuickSave, hasHint, chart, desk } = game;
  const isScene = Boolean(roll) || Boolean(story.inCutscene || story.notice);
  const ways = [
    !isScene && {
      id: 'quick-save', label: 'クイックセーブ', gloss: canQuickSave ? 'Save this moment, without a question' : NO_SAVE, disabled: !canQuickSave,
      closes: true, go: () => game.quickSave(),
    },
    {
      id: 'quick-load', label: 'クイックロード', gloss: hasQuickSave ? 'Load the quick save' : 'There is no quick save yet', disabled: !hasQuickSave,
      go: () => menus.askToQuickLoad(),
    },
    hasHint && { id: 'hint', label: 'ヒント', gloss: 'What to do next', hasWindow: true, go: () => menus.openHint() },
    {
      id: 'chart', label: 'フローチャート', gloss: 'Your way through the story, and back to any point of it', disabled: chart.isEmpty, hasWindow: true,
      go: () => menus.openChart(),
    },
  ];
  return ways.filter((way) => way && (desk.working || !way.hasWindow));
}
