// What the hints say: the way that `Guide` has found, in the words of the menus that the player goes through.

import { isTranslated, t } from '../engine/translation.mjs';

const COMMANDS = ['移動', '話す', '調べる', 'ファイル'];
const COMMAND = 'command';
const BACK = '戻る';
const NOTHING = -1; // the answer that leaves a menu, and in a picture the id of nothing
/** Where something is in a picture, by thirds. */
const PLACES = [['左上', '上', '右上'], ['左', '中央', '右'], ['左下', '下', '右下']];
const MOST_LINES = 5;
const MORE = '……';

const third = (n, whole) => Math.min(2, Math.max(0, Math.floor((n * 3) / whole)));

/** Where the middle of an area is, in words. */
export function placeInPicture(points) {
  const middle = (k) => {
    const all = points.map((point) => point[k]);
    return (Math.min(...all) + Math.max(...all)) / 2;
  };
  return PLACES[third(middle(1), 480)][third(middle(0), 640)];
}

/** One pick: `request` of the story and the `answer` to it. */
function wordsOf({ request, answer }, nameOf) {
  switch (request.type) {
    case COMMAND: return t(COMMANDS[answer]);
    case 'choice': return t(answer === NOTHING ? BACK : request.options.find(({ index }) => index === answer).label);
    case 'question': return `${t('証言')}${isTranslated() ? ' ' : ''}${answer + 1}`;
    case 'items': return answer === NOTHING ? t(BACK) : nameOf(answer);
    case 'look': {
      const area = request.areas.find(({ id }) => id === answer.id);
      return t(area ? placeInPicture(area.points) : BACK);
    }
    default: return '';
  }
}

/** The lines of the hint for `picks`: one for each command with what follows it. `nameOf(item)` names a piece of evidence. */
export function linesOf(picks, nameOf) {
  const lines = [];
  for (const pick of picks) {
    const words = wordsOf(pick, nameOf);
    if (!lines.length || pick.request.type === COMMAND) lines.push(words);
    else lines.push(`${lines.pop()} → ${words}`);
  }
  return lines.length > MOST_LINES ? [...lines.slice(0, MOST_LINES - 1), MORE] : lines;
}
