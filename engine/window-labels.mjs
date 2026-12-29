// The plain words of the menus. The original has them painted into the pictures of its windows (`d/win/tex`), at 640x480
// and as wide as Japanese is. Here they are text: as sharp as the screen, in the language of the page, and never squeezed.
// Lettering that is a drawing of its own stays a picture: PAUSE, GAME OVER, NEW!, the signs for auto and skip.

import { BOLD_ADVANCES } from './latin.mjs';
import { isTranslated, t } from './translation.mjs';

/** These lie on a part that has more than the word in its picture. Of the others nothing but the word is drawn. */
const ON_PLATES = new Set(['tab', 'button', 'panel']);

/** How wide a label is, in pixels of the picture. A Japanese one is as wide as its cells. */
export function labelWidth({ word, size, spacing = 0 }) {
  const letters = [...t(word)];
  const width = letters.reduce((sum, letter) => sum + (BOLD_ADVANCES.get(letter) ?? 1) * size + spacing, 0);
  return width - spacing;
}

/**
 * One word. `x` is its middle, or its left end with `align: 'left'`, and `y` the middle of its height, both counted from
 * the node. `latin` is what is different in a translation. A label of a node that is bigger at rest than in its file has that
 * as `rest`, and its other numbers are in pixels all the same.
 */
const label = (node, word, style, { latin, ...place }) => ({
  node, word, style, align: 'center', x: 0, y: 0, spacing: 0, rest: 1, onPlate: ON_PLATES.has(style), ...place, ...(isTranslated() ? latin : null),
});

export const tabLabels = (word) => [label(100, word, 'tab', { y: -5.8, size: 17, latin: { y: -6.8, size: 18 } })];
const tab = (word) => () => tabLabels(word);

/** Yes and no. In Latin letters their middles are as far from the middle of the window. */
const answers = (yes, no, [left, right] = [-1.5, -2.2]) => [
  label(yes, 'はい', 'answer', { x: -0.6, y: -0.6, size: 21, rest: 1.2, latin: { x: left } }),
  label(no, 'いいえ', 'answer', { x: 2.4, y: -0.6, size: 21, rest: 1.2, latin: { x: right } }),
];

const button = (node, word, tone) => label(node, word, 'button', { y: -0.4, size: 13.5, tone, latin: { size: 15 } });
const panel = (node, word) => label(node, word, 'panel', { align: 'left', x: -221.5, y: -60.6, size: 18, latin: { size: 21 } });

/** The rows of window 028: the first node of a row, how high its words stand, and where the nodes are. */
const SPEEDS = { words: ['遅い', 'やや遅い', '普通', 'やや速い', '速い', '瞬時'], nodes: [241, 309, 376, 444, 511, 562], ink: [-1, 2, 1, -1.5, 1.5, 0.5] };
const KINDS = { words: ['なし', '既読スキップ', '全文スキップ'], nodes: [293, 369, 479], ink: [-1.5, 0, 2.5] };
const ON_OFF = { words: ['ON', 'OFF'], nodes: [371, 419], ink: [0, 0], gap: 40 };
const ROW = { left: 190, right: 580 };

/** Japanese words stand where they always did. Translated ones fill the row from edge to edge, with equal gaps, or with this `gap`. */
function optionRow(first, { words, nodes, ink, gap }) {
  const labels = words.map((word, i) => label(first + i, word, 'value', { x: ink[i], y: -1, size: 15.7, latin: { size: 16 } }));
  if (!isTranslated()) return labels;
  const widths = labels.map(labelWidth);
  const between = gap ?? (ROW.right - ROW.left - widths.reduce((a, b) => a + b, 0)) / (words.length - 1);
  let left = ROW.left;
  return labels.map((one, i) => {
    const x = left + widths[i] / 2 - nodes[i];
    left += widths[i] + between;
    return { ...one, x };
  });
}

/**
 * Each language in its own words, so that everybody finds theirs. The original has no such row. This one hangs on that of
 * the speed of the text, which has its nodes from `first` on.
 */
const LANGUAGES = { words: ['English', 'Español', '日本語'], nodes: [241, 241, 241], ink: [73, 163, 249], gap: 40 };

const rowName = (node, word, x, size, spacing) => (
  label(node, word, 'name', { align: 'left', x, y: -2, size, spacing, latin: { size: 17, spacing: 0 } }));
const volumeName = (node, word, x) => label(node, word, 'volume', { align: 'left', x, y: -0.5, size: 17 });

const title = (node, word, y = 0.5) => label(node, word, 'title', { x: -12.5, y, size: 25, spacing: 1 });

/** Our keys and what they do, one after the other. The original has pictures of its buttons there, which go with the words. */
function keyRow(node, pairs, { left, y, size }) {
  let x = left;
  return pairs.flatMap(([key, does]) => [[key, 'key', 0.35], [does, 'hint', 0.9]].map(([word, style, gap]) => {
    const one = label(node, word, style, { align: 'left', x, y, size });
    x += labelWidth(one) + gap * size;
    return one;
  }));
}

/** In window 035: what plays a tune, and what stops it. */
export const musicKeys = (play, stop) => keyRow(100, [[play, '= 再生'], [stop, '= 停止']], { left: -78, y: -0.4, size: 14 });

/** The labels of the row for the language in window 028, `up` pixels above the row that it hangs on: its name, and the words. */
export function languageRow(up) {
  const [name, first] = [101, 107];
  const words = optionRow(first, LANGUAGES).map((one) => ({ ...one, node: first }));
  return [rowName(name, '言語', -57, 19, -0.3), ...words].map((one) => ({ ...one, y: one.y - up, lit: false }));
}

/** By window. */
const LABELS = {
  15: () => [
    label(105, '移動', 'command', { x: -7.4, size: 27, latin: { size: 25 } }),
    label(106, '話す', 'command', { x: -3.3, size: 27, latin: { size: 25 } }),
    label(107, '調べる', 'command', { x: -3.5, size: 26, latin: { size: 25 } }),
    label(108, 'ファイル', 'command', { x: 29.9, size: 25.5, latin: { size: 25 } }),
  ],
  19: () => [
    label(101, 'このアイテムを使用しますか？', 'question', { x: -3, y: -1.5, size: 16, spacing: -0.8, latin: { x: 0, size: 20, spacing: 0 } }),
    label(102, 'はい', 'command', { x: -5.2, y: -0.5, size: 22, latin: { x: 3 } }),
    label(103, 'いいえ', 'command', { x: -6.8, y: -0.5, size: 22, latin: { x: 6 } }),
  ],
  21: tab('データ'),
  22: tab('音量調節'),
  23: tab('振動/表示'),
  24: () => [button(100, 'セーブ', '#4b7468'), button(101, 'ロード', '#465588'), button(114, 'データ削除', '#6a2b27')],
  25: () => [panel(100, 'セーブ'), panel(101, 'ロード'), panel(102, 'データ削除'), ...answers(103, 104)],
  26: () => [
    label(100, 'アドベンチャーパート', 'name', { align: 'left', x: -102.5, y: -0.6, size: 20, spacing: -0.5, latin: { size: 18, spacing: 0 } }),
    label(101, 'アクションパート', 'name', { align: 'left', x: -76.5, y: -0.6, size: 20, spacing: -1, latin: { size: 18, spacing: 0 } }),
    volumeName(102, '音声', -16.5), volumeName(103, 'BGM', -22.5), volumeName(104, '効果音', -26.9),
    volumeName(105, '音声', -16.5), volumeName(106, 'BGM', -22.5), volumeName(107, '効果音', -26.9),
    label(109, '音量テスト', 'volume', { y: -1, size: 14, latin: { size: 16 } }),
  ],
  28: () => [
    rowName(100, 'フルスクリーン', -66.3, 18, -2.5), // the original's vibration of the controller, see web/windows/options.mjs
    rowName(101, '文字表示速度', -57, 19, -0.3),
    rowName(102, 'オートテキスト', -56.3, 18, -2.5),
    rowName(103, 'メッセージスキップ', -75.3, 18, -2),
    ...optionRow(105, ON_OFF), ...optionRow(107, SPEEDS), ...optionRow(113, SPEEDS), ...optionRow(119, KINDS),
  ],
  31: tab('CGギャラリー'),
  32: tab('音楽鑑賞'),
  35: () => musicKeys('Enter', 'Esc'),
  41: () => answers(101, 102),
  43: () => [
    title(100, 'NEW GAME'), title(101, 'DATA LOAD'), title(102, 'EXTRA'), title(103, 'OPTION'),
    label(104, '(C) GAINAX・カラー', 'rights', { align: 'left', x: -132, y: -1, size: 12 }),
    label(104, '(C) BROCCOLI', 'rights', { align: 'left', x: 7.5, y: -1, size: 12 }),
  ],
  60: () => answers(101, 102),
};

/** The labels of a window, in the language of the page. */
export const labelsOf = (n) => LABELS[n]?.() ?? [];

/** One more line for the title, over NEW GAME, which has it in the original's place. */
export const titleLabel = (word, up) => title(100, word, 0.5 - up);

/**
 * Where a word is painted on a plate, by picture: `[left, top, right, bottom]` in its dots. The view fills the place from
 * both sides.
 */
export const PAINTED_WORDS = {
  '009': {
    fill: [
      [14, 10, 130, 42], [14, 164, 130, 202], [14, 317, 130, 354], // on the panels of 025
      [322, 128, 399, 147], [322, 183, 399, 202], [322, 238, 399, 257], // on the tabs
      [292, 395, 338, 415], [292, 431, 338, 451], [377, 395, 420, 415], [377, 431, 420, 451], // on the buttons of 024
    ],
  },
  '010': { fill: [[15, 472, 88, 493], [122, 472, 196, 493]] },
  '011': { fill: [[324, 14, 445, 33], [340, 71, 416, 90]] },
};
