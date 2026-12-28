// The sound angel, 214, while Shinji plays the cello in fight 4: each note that he plays right makes it easier to see,
// and each wrong one harder. Solid it is once it is more than half there (0x31cb10). Addresses are the original's,
// SLPM_665.74.

import { cut } from '../clock.mjs';
import { STATE } from '../states.mjs';
import { HiddenAngel } from './sound-angel.mjs';

const POINTS = 20; // whatever the table says
const FADES = cut(-1 / 6000); // a step
/** What a note is worth, by its judgement: good, great, bad, missed (0x31ccb0). */
const WORTH = { 1: 0.03, 2: 0.05, 3: -0.1, 4: -0.05 };
const FOLLOWS = Math.fround(0.001); // a step
const HALF = 0.5;
const MIDDLE = { from: cut(0.498), to: cut(0.502) };
const TURNS = Math.fround(0.1); // a step, how fast it becomes solid or dissolves
/** When it is through with that. */
const SOLID = { through: 0.25, blur: 0 };
const DISSOLVED = { through: 0.75, blur: 0.5 };

const BOTH = 3; // a voice and its line
const SEES_IT = [{ voice: 45, line: 39 }, { voice: 46, line: 40 }].map((say) => ({ ...say, kind: BOTH, speaker: 1 }));
const LOST_IT = [{ voice: 49, line: 43 }, { voice: 50, line: 44 }].map((say) => ({ ...say, kind: BOTH, speaker: 3 }));

const within = (value, least, most) => Math.min(Math.max(value, least), most);

export class MusicAngel extends HiddenAngel {
  #isNew = true;
  #isChanging = false;
  #said = 0; // how often it was told that she can see it

  /** What the player has earned, 0 to 1 (+0x2e8). */
  points = 0;
  /** The same, as it can be seen: it follows the points slowly (+0x2e4). */
  shown = 0;
  /** 0 to 1 (+0x2f4). */
  through = 1;
  #blur = 1; // goes along with it, and nobody sees it (+0x2f8)

  /** 0x31cbf0. */
  update(dt) {
    super.update(dt);
    if (this.#isNew) {
      this.rec.hpMax = POINTS;
      this.rec.hp = POINTS;
      this.hpFraction = 0;
      this.#isNew = false;
    }
    if (this.state === STATE.attack) return;
    this.#earn(FADES);
    if (!this.#isChanging) this.#follow();
    this.#look();
    for (const { node } of this.layout.meshes) this.materials.set(node, { color: [1, 1, 1], alpha: 1 - this.through });
  }

  /** `judgement`: 1 good, 2 great, 3 bad, 4 missed (0x31ccb0). */
  hear(judgement) { this.#earn(cut(WORTH[judgement])); }

  /** 0x31cd80. */
  #earn(points) { this.points = within(cut(this.points + points), 0, 1); }

  /** It never rests on them, but goes to and fro (0x31cdd0). */
  #follow() {
    if (this.shown < this.points) this.shown = Math.min(cut(this.shown + FOLLOWS), 1);
    else if (this.shown > this.points) this.shown = Math.max(cut(this.shown - FOLLOWS), 0);
    this.#isChanging = this.#appears || (this.shown > MIDDLE.from && this.shown < HALF && this.points <= HALF);
  }

  get #appears() { return this.shown >= HALF && this.shown < MIDDLE.to && this.points > HALF; }

  /** 0x31cf00. */
  #look() {
    const { shown } = this;
    if (!this.#isChanging) {
      this.through = cut(shown > HALF ? (1 - shown) / 2 : cut((HALF - shown) / 2) + DISSOLVED.through);
      this.#blur = shown > HALF ? 0 : cut(1 - shown);
      return;
    }
    const { through, blur } = this.#appears ? SOLID : DISSOLVED;
    const turn = this.#appears ? -TURNS : TURNS;
    this.through = cut(this.through + turn);
    this.#blur = cut(this.#blur + turn);
    if (this.#appears && this.through <= through && this.#blur <= blur) this.#becomeSolid();
    else if (!this.#appears && this.through >= through && this.#blur >= blur) this.#dissolve();
    this.through = within(this.through, 0, 1);
    this.#blur = within(this.#blur, 0, 1);
  }

  /** Only the first two times it is said, but for that it waits for the right moment. */
  #becomeSolid() {
    this.#isChanging = false;
    if (!this.dissolved) return;
    this.dissolved = false;
    if (this.#said < SEES_IT.length && this.world.fight?.say(SEES_IT[this.#said])) this.#said += 1;
  }

  /** One of two lines, drawn also if it can't be said. */
  #dissolve() {
    this.#isChanging = false;
    if (this.dissolved) return;
    this.dissolved = true;
    this.world.fight?.say(LOST_IT[this.world.draw() & 1]);
  }
}
