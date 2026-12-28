// The radar of fights 5 and 6: window 002 (0x347860), and on it the rings 007 of the tuning fork.
//
// Reads of `fight.arena`: `player`, `camera`, `fighters` (`n`, `type`, `side`, `position`, `yaw`, `away`) and
// `effects` (`n`, `position`, `clip.slot`, `clip.over`).

import { HudScreen } from './hud-screen.mjs';
import { arrowTurn, onRadar } from './numbers.mjs';

const PLACE = { x: 300, y: 220, z: 500 };
const CLIP = { opening: 1, idle: 2, found: 4, lost: 5 };
const ROOT = 900;
const NODES = { arrow: 103, enemy: 500, friend: 501 };

const EVA = 5;
const ANGEL = 6;
const STAND_IN = 415; // the answer of an Angel that can't be seen

const WAVE = 403; // the sound of the fork
const RINGS = { slots: [1, 2], point: [-40, 0, 0], clip: (slot) => 6 - slot };

const areFriends = (a, b) => Boolean(a.side) && a.side === b.side;

export class RadarScreen extends HudScreen {
  static windows = [2, 7];

  #radar;
  #rings = new Map(); // by slot of the wave
  #seesEnemy = false;

  open() {
    this.#radar = this.openWindow(2, PLACE);
  }

  step() {
    const { arena } = this.fight;
    const { player, camera, fighters } = arena;
    if (!player || !camera) return;
    this.#radar.moveNode(NODES.arrow, { turn: arrowTurn(camera, player.yaw) });
    this.#showRings(arena.effects);
    const others = fighters.filter((one) => one !== player && !one.gone && !one.away);
    const enemy = others.find((one) => one.type === ANGEL && !areFriends(one, player))
      ?? arena.effects.find(({ n }) => n === STAND_IN);
    this.#showEnemy(Boolean(enemy));
    this.#put(NODES.enemy, enemy);
    this.#put(NODES.friend, others.find((one) => one.type === EVA && areFriends(one, player)));
  }

  /** Without a character the mark stays where it is, or in the corner where its clip has it. */
  #put(node, character) {
    if (!character) return;
    const { player, camera } = this.fight.arena;
    const [right, down] = onRadar(camera, player.position, character.position);
    this.#radar.moveNode(node, { place: [right, 1, down] });
  }

  #showEnemy(isThere) {
    if (this.#radar.clip.slot === CLIP.opening || !this.#radar.isOpen || isThere === this.#seesEnemy) return;
    this.#seesEnemy = isThere;
    if (isThere) this.#radar.play(CLIP.found, { replace: true }); // and stays at its end
    else this.#radar.play(CLIP.lost, { replace: true }).play(CLIP.idle, { loop: true });
  }

  /** As long as a wave runs, new rings follow the ones that are over. */
  #showRings(effects) {
    for (const slot of RINGS.slots) {
      const rings = this.#rings.get(slot);
      if (rings?.settled) {
        rings.close();
        this.#rings.delete(slot);
        this.windows = this.windows.filter((window) => window !== rings);
      }
      if (this.#rings.has(slot) || !effects.some(({ n, clip }) => n === WAVE && clip.slot === slot && !clip.over)) continue;
      this.#rings.set(slot, this.openWindow(7, { enter: RINGS.clip(slot), idle: null }).hangOn(this.#radar, ROOT, RINGS.point));
    }
  }
}
