// A head that turns to somebody (0x304b70). The bones of the neck share the turn. The clips know nothing of it: each
// step starts again from the pose that they give. Addresses are the original's, SLPM_665.74.

import { angleBetween, joined, turnAlong, turned, wrap } from './turns.mjs';
import { createMatrix, degreesOf, frameMatrix, mixTurns, turnFromDegrees, turnOf } from '../matrix.mjs';

const RADIAN = Math.PI / 180;
const HEAD = 1001;
const ROLL = 90; // degrees. The bone of the head lies on its side
const ROUNDS = 2; // the head moves a little when it turns, so the second look is a better one

const matrix = createMatrix();
const inverse = ([x, y, z, w]) => [-x, -y, -z, w];
const limited = (angle, least, most) => Math.min(Math.max(angle, least), most);

export class Neck {
  #owner;
  #bones; // the head first. `own` is its turn in the clip, `last` the one that the neck gave it
  #last = null; // where the head looked, against the body

  /** `owner` has its line of the table and its model already (0x2dfb90). */
  constructor(owner) {
    this.#owner = owner;
    const { rec: { neckShare }, layout } = owner;
    const node = layout.nodes.get(HEAD);
    const { parents, boneOf } = layout.parts[node?.part ?? 0];
    this.#bones = [];
    for (let frame = node?.frame ?? -1; frame >= 0 && neckShare[this.#bones.length] > 0; frame = parents[frame]) {
      this.#bones.push({
        part: node.part, frame, above: parents[frame], at: boneOf[frame] * 4, share: neckShare[this.#bones.length], own: null, last: null,
      });
    }
  }

  /** Before the clips go on, which mix the next one with the pose of the last. */
  release() {
    for (const bone of this.#bones) if (bone.own) this.#rotations(bone).set(bone.own, bone.at);
  }

  /** `point` in the world, or null to look where the clip does. */
  update(point) {
    if (this.#bones.length === 0) return;
    for (const bone of this.#bones) bone.own = [...this.#rotations(bone).subarray(bone.at, bone.at + 4)];
    const goal = point ? this.#look(point) : this.#goBack();
    this.#last = joined(inverse(this.#owner.turn), goal);
  }

  #look(point) {
    const { turn, rec } = this.#owner;
    const body = degreesOf(turn);
    const last = this.#last && joined(turn, this.#last);
    const above = this.#bones.map((bone) => inverse(this.#turnAt(bone, bone.above)));
    let goal;
    for (let round = 0; round < ROUNDS; round += 1) {
      goal = this.#aim(point, body);
      const way = last ? angleBetween(last, goal) : 0;
      if (rec.neckSpeed > 0 && way > rec.neckSpeed) goal = mixTurns([0, 0, 0, 1], last, goal, rec.neckSpeed / way);
      this.#bones.forEach((bone, i) => this.#pose(bone, mixTurns([0, 0, 0, 1], bone.own, joined(above[i], goal), bone.share)));
    }
    return goal;
  }

  /** The turn of the head towards that point, as far as a neck can. */
  #aim(point, body) {
    const { rec } = this.#owner;
    const [head] = this.#bones;
    this.#matrixAt(head, head.frame);
    const way = degreesOf(turnAlong([0, 1, 2].map((i) => matrix[12 + i] - point[i])));
    const over = (angle, least, most) => angle - limited(angle, least, most);
    const [x, y] = ['x', 'y'].map((axis) => wrap((way[axis] - body[axis]) * RADIAN));
    return turnFromDegrees(
      [0, 0, 0, 1],
      way.x - over(x, -rec.neckDown, rec.neckUp) / RADIAN,
      way.y - over(y, -rec.neckRight, rec.neckLeft) / RADIAN,
      ROLL,
    );
  }

  #goBack() {
    const { neckSpeed } = this.#owner.rec;
    const step = neckSpeed / this.#bones.length;
    for (const bone of this.#bones) {
      if (!bone.last) continue; // it has never looked at anybody
      const way = angleBetween(bone.last, bone.own);
      if (way > step) this.#pose(bone, mixTurns([0, 0, 0, 1], bone.last, bone.own, step / way));
      else bone.last = bone.own;
    }
    const [head] = this.#bones;
    return this.#turnAt(head, head.frame);
  }

  // Bones

  #rotations({ part }) { return this.#owner.skeleton.pose(this.#owner.layout.parts[part].name).rotations; }

  #pose(bone, turn) {
    this.#rotations(bone).set(turn, bone.at);
    bone.last = turn;
  }

  #matrixAt({ part }, frame) {
    const owner = this.#owner;
    return frameMatrix(matrix, owner.layout, part, frame, owner, owner.base());
  }

  #turnAt(bone, frame) { return turnOf([0, 0, 0, 1], this.#matrixAt(bone, frame)); }
}
