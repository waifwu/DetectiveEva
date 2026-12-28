// The controls in one line at the lower edge of the picture, for as long as the player can use them. The original has
// nothing like it. The buttons for fingers have their names on them, so with those there is no line.
//
// Reads of the fight: `id`, `paused`, `frozen`, `result`, `phase`, `bowling`, `hud`, and `thinks` and `held` of the player.

import { textWidth } from '../../../engine/letters.mjs';
import { isEnglish } from '../../../engine/translation.mjs';
import { CHOSEN } from '../../../engine/windows.mjs';
import { modeOf } from '../../pad-keys.mjs';
import { controlNames } from './glosses.mjs';
import { HudScreen } from './hud-screen.mjs';
import { buttonName, isGamepad, nameOf } from './names.mjs';

const HAMMER = 302;
const BLACK = [0, 0, 0];

/** The band goes over the whole width, like the one of the radio. In front of the dark behind a big text. */
const BAND = { image: null, x: 320, y: 469, width: 640, height: 22, z: 1, alpha: 0.6 };
const LINE = { y: 461, z: -210, room: 616, size: 15 };
/** In parts of the size of the letters. */
const GAP = { inside: 0.35, between: 1.1 };

/** What a control does, in English and Japanese. */
const DOES = {
  move: ['run', '移動'],
  punch: ['punch', 'パンチ'],
  kick: ['kick', 'キック'],
  guard: ['guard', '防御'],
  jump: ['jump', 'ジャンプ'],
  grab: ['grab', 'つかむ'],
  lock: ['lock on', 'ロックオン'],
  pause: ['pause', 'ポーズ'],
};
/** Where it does something else, by fight. */
const DOES_HERE = {
  1: { jump: ['duck', 'しゃがむ'] },
  3: { jump: ['jump, stamp', '踏む'] },
  5: { punch: ['fork on building', 'ビルに音叉'], kick: ['fork on knee', 'ひざに音叉'] },
  6: { punch: ['fork on building', 'ビルに音叉'], kick: ['fork on knee', 'ひざに音叉'] },
  15: { move: ['swim', '泳ぐ'], jump: ['up, down', '上下'] },
};
const ORDER = Object.keys(DOES);

/** Short names, where the usual one is long or English. */
const SHORT = {
  keys: { aim: ['A  D'], shake: ['WASD + IJKL'], stamp: ['Q E U O I J K L'], near: ['S  K'], far: ['A  L'], walkAside: ['← ↑ ↓ →'] },
  gamepad: {
    move: ['Left stick', '左スティック'], aim: ['Left stick', '左スティック'], shake: ['Both sticks', '両スティック'],
    stamp: ['All eight buttons', '８つのボタン'], bow: ['Right stick', '右スティック'], walkAside: ['Left stick', '左スティック'],
  },
};
SHORT.xbox = SHORT.gamepad;

const inLanguage = ([english, japanese = english]) => (isEnglish() ? english : japanese);
const nameHere = (control, device) => {
  if (SHORT[device][control]) return inLanguage(SHORT[device][control]);
  return control === 'grab' && isGamepad(device) ? ['l2', 'r2'].map((button) => buttonName(button, device)).join(' / ') : nameOf(control, device);
};

const PAUSE = ['pause', DOES.pause];
const HOLD = ['grab', ['keep holding', '持ち続ける']];
const BOW = {
  keys: [['near', ['green ← →', '緑 ← →']], ['far', ['orange ← →', 'オレンジ ← →']]],
  pad: [['bow', ['a little for green, far for orange', '緑は浅く、オレンジは深く']]],
};

/** What stands in the line now: `[control, words]` each. */
function controlsNow(fight, device) {
  if (fight.frozen) return [['confirm', ['continue', '進む']]];
  const mode = modeOf(fight);
  if (mode === 'bow') return [...(device === 'keys' ? BOW.keys : BOW.pad), ['walkAside', ['walk', '移動']], PAUSE];
  if (mode === 'shake') return [['shake', ['shake it off, fast', '素早く振りほどく']], PAUSE];
  if (mode === 'stamp') return [['stamp', ['press the one that is shown', '表示されたら押す']], PAUSE];
  if (fight.bowling?.isAiming) return [HOLD, ['aim', ['aim', '方向調整']], ['punch', ['bowl', '投球']], PAUSE];
  if (fight.arena.player.held?.n === HAMMER) return [HOLD, ['punch', ['get ready to bowl', '投球フォーム']], ['move', DOES.move], PAUSE];
  const has = controlNames(fight.id);
  return ORDER.filter((name) => has.includes(name)).map((name) => [name, DOES_HERE[fight.id]?.[name] ?? DOES[name]]);
}

/** The same in words: `[{ control, does }]`, or nothing while the player can do nothing. */
export function lineOf(fight, device) {
  const { frozen, paused, result, phase, arena, hud } = fight;
  if (device === 'touch' || paused || result || phase === 'end' || !(frozen || arena.player?.thinks)) return [];
  const pressed = hud.find(({ kind, button }) => kind === 'Continuation' && button)?.button;
  return controlsNow(fight, device).map(([control, does]) => ({
    control: control === 'stamp' && pressed ? buttonName(pressed, device) : nameHere(control, device),
    does: inLanguage(control === 'stamp' && pressed ? ['stamp now', '踏みつける'] : does),
  }));
}

export class ControlsLine extends HudScreen {
  #layer;
  #shown = '';

  open() {
    this.#layer = this.openWindow(null, { z: LINE.z });
  }

  /** Also while the fight stands still: a big text has a key, too, and the pause has a list of its own. */
  update() {
    super.update();
    const line = this.desk.active ? [] : lineOf(this.fight, this.device());
    const key = JSON.stringify(line);
    if (key === this.#shown) return;
    this.#shown = key;
    this.#write(line);
  }

  /** In the middle, and as big as there is room for. */
  #write(line) {
    const layer = this.#layer;
    layer.areas.clear();
    layer.pictures = line.length ? [BAND] : [];
    const widthAt = (size) => line.reduce((sum, { control, does }) => sum + textWidth(control, size) + textWidth(does, size), 0)
      + (line.length * GAP.inside + (line.length - 1) * GAP.between) * size;
    const size = LINE.size * Math.min(1, LINE.room / widthAt(LINE.size));
    const y = LINE.y + (LINE.size - size) / 2;
    let x = 320 - widthAt(size) / 2;
    const write = (id, text, color) => {
      layer.addArea(`${id} shadow`, { x: x + 1, y: y + 1, size, color: BLACK });
      layer.addArea(id, { x, y, size, color, z: -1 });
      for (const area of [id, `${id} shadow`]) layer.setText(area, text);
      x += textWidth(text, size);
    };
    line.forEach(({ control, does }, i) => {
      write(`control ${i}`, control, CHOSEN);
      x += GAP.inside * size;
      write(`does ${i}`, does);
      x += GAP.between * size;
    });
  }
}
