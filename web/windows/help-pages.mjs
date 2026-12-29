// What stands on the pages of the help, see help.mjs: the keys in the story and in the fights, what this version has
// besides, and the same for a gamepad, whose buttons can be changed there (../pad-bindings.mjs).

/** The original's ten lines, at their heights. `icon` is the picture of its button. */
export const LINES = [
  { y: 86, icon: 101, keys: ['Enter', 'Space'], action: 'confirm', label: '決定／テキストを進める', gloss: 'confirm or advance to the next line' },
  { y: 116, icon: 104, keys: ['Esc'], action: 'cancel', label: 'キャンセル', gloss: 'cancel or open the pause menu' },
  { y: 146, icon: 102, keys: ['Ｌ'], action: 'log', label: '読み返しモード', gloss: 'open the log to reread or replay earlier lines' },
  { y: 176, icon: 103, keys: ['Ｆ'], action: 'files', label: 'メニューを開く', gloss: 'open files and options' },
  { y: 226, icon: 105, keys: ['Ｖ'], action: 'voice', label: '表示中の台詞の音声を再生', gloss: 'hear this line again' },
  { y: 256, icon: 106, keys: ['Ｗ'], action: 'hide', label: 'ウインドウを消す', gloss: 'hide the windows and see the whole picture' },
  { y: 286, icon: 107, keys: ['Ａ'], action: 'auto', label: 'オートテキスト', gloss: 'turn automatic text advance on or off' },
  {
    y: 316, icon: 108, keys: ['Ｓ', 'Ctrl'], action: 'skip', label: 'テキストスキップ', gloss: 'skip text or a whole scene. Hold Ctrl to fast-forward',
    padGloss: 'skip text, or a whole scene',
  },
  { y: 367, icon: 109, keys: ['Esc', 'Ｐ'], action: 'pause', label: 'サブメニュー', gloss: 'pause menu' },
  { y: 402, icon: 110, keys: ['Ｈ'], action: 'help', label: 'ボタン確認を開く／閉じる', gloss: 'show or hide these controls' },
];
/** The lines of the other pages stand at the same heights. */
const atHeight = (line, i) => ({ ...line, y: LINES[i].y });
/** `said`: how the help calls what is no key. It gets a wide plate. */
const FIGHT_LINES = [
  { keys: ['WASD'], label: '移動（Shiftで歩く）', gloss: 'run or hold Shift to walk' },
  { keys: ['Ｊ'], label: 'パンチ／投げる', gloss: 'punch or throw what you’re holding' },
  { keys: ['Ｋ'], label: 'キック', gloss: 'kick' },
  { keys: ['Ｌ'], label: '防御／回避', gloss: 'guard, or press a direction while guarding to dodge' },
  { keys: ['Ｉ'], label: 'ジャンプ', gloss: 'jump' },
  { keys: ['Space'], label: 'つかむ', gloss: 'grab and hold until released' },
  { keys: ['Ｑ'], label: 'ロックオン', gloss: 'lock on or press again to release the target' },
  { keys: ['←', '→'], label: '目標の切り替え', gloss: 'switch targets' },
  { keys: ['Ｗ', 'Ｌ', 'Space'], join: ' and ', label: '必殺技', gloss: 'press all three keys together for a special move' },
  { keys: ['Esc', 'Ｐ'], label: 'ポーズ', gloss: 'pause, with a list of the keys for this fight' },
].map(atHeight);
const MORE_LINES = [
  { keys: ['Ｑ'], action: 'quickSave', label: 'クイックセーブ', gloss: 'quick save without confirmation' },
  { keys: ['Ｒ'], action: 'quickLoad', label: 'クイックロード', gloss: 'load the quick save' },
  { keys: ['Ｔ'], action: 'hint', label: 'ヒント', gloss: 'get a hint about what to do next' },
  { keys: ['Ｃ'], action: 'chart', label: 'フローチャート', gloss: 'open the flowchart to revisit earlier points in the story' },
  { keys: ['Alt', 'Enter'], join: ' and ', label: 'フルスクリーン', gloss: 'toggle full screen' },
  { keys: ['Ｅ', 'Ｉ'], label: 'セーブの書き出し／読み込み', gloss: 'in the Files menu, export all saves to a file or import them from one' },
  { keys: ['右クリック'], said: 'Right click', label: 'キャンセル／ポーズ', gloss: 'cancel or open the pause menu' },
  { keys: ['ホイール↑'], said: 'Wheel up', label: '読み返しモード', gloss: 'log' },
  { keys: ['下スワイプ'], said: 'Swipe down', label: 'ポーズ', gloss: 'pause menu' },
  { keys: ['長押し'], said: 'Touch and hold', label: '早送り／戻る', gloss: 'fast-forward until you lift your finger or go back in a menu' },
].map(atHeight);

/** The lines for a gamepad have no keys, but an `action`. */
const forPad = ({ y, action, label, gloss, padGloss = gloss }) => ({ y, action, label, gloss: padGloss });
const PAD_FIGHT_LINES = [
  { action: 'punch', label: 'パンチ／投げる', gloss: 'punch or throw what you’re holding' },
  { action: 'kick', label: 'キック', gloss: 'kick' },
  { action: 'guard', label: '防御／回避', gloss: 'guard, or move the left stick while guarding to dodge' },
  { action: 'jump', label: 'ジャンプ', gloss: 'jump' },
  { action: 'lock', label: 'ロックオン', gloss: 'lock on while you hold it' },
  { action: 'lock2', label: 'ロックオン', gloss: 'lock on, with another button' },
  { action: 'grab', label: 'つかむ', gloss: 'grab and hold until released' },
  { action: 'grab2', label: 'つかむ', gloss: 'grab, with another button' },
  { action: 'pause', label: 'ポーズ', gloss: 'pause, with a list of the buttons for this fight' },
].map(atHeight);

/** In their order. After the last comes the first. `name` stands on the plate that leads there, `group` is that of the actions. */
export const PAGES = [
  { id: 'story', title: 'ボタン機能', lines: LINES, name: '物語', gloss: 'Story controls' },
  { id: 'fights', title: 'ボタン機能（戦闘）', lines: FIGHT_LINES, name: '戦闘', gloss: 'Combat controls' },
  { id: 'more', title: 'ボタン機能（その他）', lines: MORE_LINES, name: 'ほか', gloss: 'More keys, mouse and touch' },
  { id: 'pad', group: 'story', title: 'コントローラー', lines: LINES.map(forPad), name: 'パッド', gloss: 'The buttons of a controller, and how to change them' },
  { id: 'padFights', group: 'fight', title: 'コントローラー（戦闘）', lines: PAD_FIGHT_LINES, name: '戦闘', gloss: 'The buttons of a controller in fights' },
  {
    id: 'padMore', group: 'story', title: 'コントローラー（その他）', lines: MORE_LINES.filter(({ action }) => action).map(forPad), name: 'ほか',
    gloss: 'More for the buttons of a controller',
  },
];
