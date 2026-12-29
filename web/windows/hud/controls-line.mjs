// The controls in one line at the lower edge of the picture, for as long as the player can use them. The original has
// nothing like it. The buttons for fingers have their names on them, so with those there is no line.
//
// Reads of the fight: `id`, `paused`, `frozen`, `result`, `phase`, `bowling`, `hud`, and `thinks` and `held` of the player.

import { textWidth } from '../../../engine/letters.mjs';
import { language } from '../../../engine/translation.mjs';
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

/** What a control does, in each language. */
const DOES = {
  move: { en: 'run', es: 'correr', ja: '移動' },
  punch: { en: 'punch', es: 'puño', ja: 'パンチ' },
  kick: { en: 'kick', es: 'patada', ja: 'キック' },
  guard: { en: 'guard', es: 'defensa', ja: '防御' },
  jump: { en: 'jump', es: 'salto', ja: 'ジャンプ' },
  grab: { en: 'grab', es: 'agarrar', ja: 'つかむ' },
  lock: { en: 'lock on', es: 'fijar blanco', ja: 'ロックオン' },
  pause: { en: 'pause', es: 'pausa', ja: 'ポーズ' },
};
/** Where it does something else, by fight. */
const FORK_ON = {
  building: { en: 'fork on building', es: 'diapasón al edificio', ja: 'ビルに音叉' },
  knee: { en: 'fork on knee', es: 'diapasón a la rodilla', ja: 'ひざに音叉' },
};
const DOES_HERE = {
  1: { jump: { en: 'duck', es: 'agacharse', ja: 'しゃがむ' } },
  3: { jump: { en: 'jump, stamp', es: 'saltar, pisar', ja: '踏む' } },
  5: { punch: FORK_ON.building, kick: FORK_ON.knee },
  6: { punch: FORK_ON.building, kick: FORK_ON.knee },
  15: { move: { en: 'swim', es: 'nadar', ja: '泳ぐ' }, jump: { en: 'up, down', es: 'subir, bajar', ja: '上下' } },
};
const ORDER = Object.keys(DOES);

/** Short names, where the usual one is long or English. What a language lacks is as in English. */
const LEFT_STICK = { en: 'Left stick', es: 'Stick izq.', ja: '左スティック' };
const SHORT = {
  keys: {
    grab: { en: 'Space', es: 'Espacio' }, aim: { en: 'A  D' }, shake: { en: 'WASD + IJKL' }, stamp: { en: 'Q E U O I J K L' }, near: { en: 'S  K' },
    far: { en: 'A  L' }, walkAside: { en: '← ↑ ↓ →' },
  },
  gamepad: {
    move: LEFT_STICK, aim: LEFT_STICK, walkAside: LEFT_STICK, shake: { en: 'Both sticks', es: 'Ambos sticks', ja: '両スティック' },
    stamp: { en: 'All eight buttons', es: 'Los ocho botones', ja: '８つのボタン' }, bow: { en: 'Right stick', es: 'Stick der.', ja: '右スティック' },
  },
};
SHORT.xbox = SHORT.gamepad;

const inLanguage = (words) => words[language()] ?? words.en;
const nameHere = (control, device) => {
  if (SHORT[device][control]) return inLanguage(SHORT[device][control]);
  return control === 'grab' && isGamepad(device) ? ['l2', 'r2'].map((button) => buttonName(button, device)).join(' / ') : nameOf(control, device);
};

const PAUSE = ['pause', DOES.pause];
const HOLD = ['grab', { en: 'keep holding', es: 'no soltar', ja: '持ち続ける' }];
const BOW = {
  keys: [['near', { en: 'green ← →', es: 'verde ← →', ja: '緑 ← →' }], ['far', { en: 'orange ← →', es: 'naranja ← →', ja: 'オレンジ ← →' }]],
  pad: [['bow', { en: 'a little for green, far for orange', es: 'poco para verde, a fondo para naranja', ja: '緑は浅く、オレンジは深く' }]],
};
const NOW = {
  goOn: { en: 'continue', es: 'continuar', ja: '進む' },
  walk: { en: 'walk', es: 'caminar', ja: '移動' },
  shake: { en: 'shake it off, fast', es: 'zafarse, rápido', ja: '素早く振りほどく' },
  wait: { en: 'press the one that is shown', es: 'presionar el que se indique', ja: '表示されたら押す' },
  stamp: { en: 'stamp now', es: 'pisar ahora', ja: '踏みつける' },
  aim: { en: 'aim', es: 'apuntar', ja: '方向調整' },
  bowl: { en: 'bowl', es: 'lanzar', ja: '投球' },
  stance: { en: 'get ready to bowl', es: 'prepararse para lanzar', ja: '投球フォーム' },
};

/** What stands in the line now: `[control, words]` each. */
function controlsNow(fight, device) {
  if (fight.frozen) return [['confirm', NOW.goOn]];
  const mode = modeOf(fight);
  if (mode === 'bow') return [...(device === 'keys' ? BOW.keys : BOW.pad), ['walkAside', NOW.walk], PAUSE];
  if (mode === 'shake') return [['shake', NOW.shake], PAUSE];
  if (mode === 'stamp') return [['stamp', NOW.wait], PAUSE];
  if (fight.bowling?.isAiming) return [HOLD, ['aim', NOW.aim], ['punch', NOW.bowl], PAUSE];
  if (fight.arena.player.held?.n === HAMMER) return [HOLD, ['punch', NOW.stance], ['move', DOES.move], PAUSE];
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
    does: inLanguage(control === 'stamp' && pressed ? NOW.stamp : does),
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
