// One bone of a figure that its class moves by itself, whatever the clips say: the clips pose it anew in each step,
// so whoever moves it says every time how it lies.

import { createMatrix, frameMatrix, turnOf } from '../matrix.mjs';

const matrix = createMatrix();

export class Bone {
  #owner;
  #name; // of its part
  #part;
  #above; // the frame that it hangs on
  #at; // its row in the pose

  /** `id`: the HAnim id. The owner has its model already. */
  constructor(owner, id) {
    const { layout } = owner;
    const { part, frame } = layout.nodes.get(id);
    const { name, parents, boneOf } = layout.parts[part];
    this.#owner = owner;
    this.#name = name;
    this.#part = part;
    this.#above = parents[frame];
    this.#at = boneOf[frame];
  }

  get #pose() { return this.#owner.skeleton.pose(this.#name); }

  /** Against the frame above, `[x, y, z, w]`. */
  get turn() { return [...this.#pose.rotations.subarray(this.#at * 4, this.#at * 4 + 4)]; }

  set turn(turn) { this.#pose.rotations.set(turn, this.#at * 4); }

  get place() { return [...this.#pose.positions.subarray(this.#at * 3, this.#at * 3 + 3)]; }

  set place(place) { this.#pose.positions.set(place, this.#at * 3); }

  /** How the frame above it is turned in the world. */
  get base() {
    const owner = this.#owner;
    return turnOf([0, 0, 0, 1], frameMatrix(matrix, owner.layout, this.#part, this.#above, owner, owner.base()));
  }
}
