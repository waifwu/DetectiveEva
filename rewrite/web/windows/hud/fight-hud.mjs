// Opens the windows that a fight asks for, and closes them when it says so. It is open for as long as the fight is.
//
// Reads of `story.battle`: `id`, `hud`, `talk`, `help`, `paused`, `frozen`, and what the single windows need, which
// stands at the top of their files.

import { ControlsLine } from './controls-line.mjs';
import { FADE, soften } from './focus.mjs';
import { GaugeScreen } from './gauge.mjs';
import { angelGloss, captionOf, tutorialGloss } from './glosses.mjs';
import { HudScreen } from './hud-screen.mjs';
import { MarkerScreen } from './marker.mjs';
import { onRadar } from './numbers.mjs';
import { BEHIND_PAUSE, FightPause } from './pause.mjs';
import { PinsScreen } from './pins.mjs';
import { RadarScreen } from './radar.mjs';
import { ButtonScreen, StickScreen } from './sticks.mjs';
import { TalkScreen } from './talk.mjs';
import { TuneScreen } from './tune.mjs';

/** By the name in `<make NAME>`. What isn't here has no window. */
const SCREENS = {
  Gauge: GaugeScreen,
  GaugeBasillus: GaugeScreen,
  Talk: TalkScreen,
  Radar: RadarScreen,
  BowlingWindow: PinsScreen,
  MusicGameManager: TuneScreen,
  AnalogStick: StickScreen,
  AnalogStick2: StickScreen,
  Continuation: ButtonScreen,
};

const ANGEL = 6; // type
/** From there on the angel of the tutorial doesn't fight her any more (0x323970). */
const FAR = 600; // cm

/** In the picture, seen from her: the way she has to run. */
function wayTo({ player, camera }, { position }) {
  if (Math.hypot(position[0] - player.position[0], position[2] - player.position[2]) <= FAR) return null;
  const [right, down] = onRadar(camera, player.position, position);
  if (Math.abs(down) >= Math.abs(right)) return down < 0 ? 'ahead' : 'behind you';
  return right < 0 ? 'to the left' : 'to the right';
}

export class FightHud extends HudScreen {
  static windows = [...new Set([FightPause, MarkerScreen, ...Object.values(SCREENS)].flatMap(({ windows }) => windows))];

  #parts = new Map(); // by entry of `fight.hud`: its screen
  #marker;
  #line;
  #pause = null;
  #softness = 0; // steps, up to FADE

  /** `ways()`: the lines for the menu of the pause. */
  constructor({ ways, ...options }) {
    super(options);
    this.ways = ways;
  }

  open() {
    this.#marker = this.desk.open(new MarkerScreen(this));
    this.#line = this.desk.open(new ControlsLine(this));
  }

  /** What a window says, else the keys. A question that lies over the fight has its own help. */
  get hint() {
    const { fight, desk } = this;
    if (desk.active) return null;
    const gloss = [...this.#parts.values()].map((screen) => screen?.gloss).find(Boolean);
    if (gloss || fight.result || fight.phase !== 'fight') return gloss ?? null;
    return tutorialGloss(fight.tutorial, this.device()) ?? this.#angelGloss() ?? captionOf(fight.id, this.device());
  }

  /** Only the angel of the tutorial can be so far away and look like something else. */
  #angelGloss() {
    const { arena, tutorial } = this.fight;
    const angel = tutorial && arena.fighters.find(({ type }) => type === ANGEL);
    if (!angel || !arena.player || !arena.camera) return null;
    return angelGloss({ shape: angel.shape ?? 0, way: wayTo(arena, angel) }, this.device());
  }

  /** The fight is in its pause, and nothing lies over that. */
  get isPaused() {
    return Boolean(this.#pause?.active);
  }

  update() {
    const { fight, desk } = this;
    for (const part of fight.hud) if (!this.#parts.has(part) && !part.closing) this.#open(part);
    for (const [part, screen] of this.#parts) if (part.closing || !fight.hud.includes(part)) screen?.close();
    if (fight.result) this.#marker.close();
    if (fight.paused && !this.#pause?.isOpen) this.#pause = desk.open(new FightPause(this));
    else if (!fight.paused) this.#pause?.close(); // the player has given up on it
    this.#softness = Math.min(FADE, Math.max(0, this.#softness + (this.isPaused ? 1 : -1)));
    desk.soft = { level: soften(this.#softness), z: BEHIND_PAUSE };
  }

  /** What lies behind the pause, for the filter over the 3D picture. Null: nothing to do. */
  get focus() {
    return this.#softness > 0 ? this.desk.soft.level : null;
  }

  #open(part) {
    const Type = SCREENS[part.kind];
    this.#parts.set(part, Type ? this.desk.open(new Type({ fight: this.fight, device: this.device, part })) : null);
  }

  /** Ends the pause, if it has opened completely. */
  resume() {
    if (this.#pause?.settled) this.#pause.close();
  }

  close(options) {
    if (!this.isOpen) return;
    this.desk.soft = null;
    for (const screen of [this.#pause, this.#marker, this.#line, ...this.#parts.values()]) screen?.close(options);
    super.close(options);
  }
}
