// Shinji in fight 4, 6, who plays the cello: his bow goes where the right stick is, over whatever else he does
// (0x31aeb0). Addresses are the original's, SLPM_665.74.

import { createPose, samplePose } from '../../../formats/animation.mjs';
import { Fighter } from '../fighter.mjs';
import { STATE } from '../states.mjs';

const BOWING = 69; // the clip with the whole way of the bow, from the right to the left
const WALKS = 10; // his clips from here on: forward, to the left, to the right and back
const WAYS = 4; // each has its own bowing: 69, 68, 67, 66
/** The bones of the arm, the bow and the cello (0x4794b0). */
const BONES = [1095, 1003, 1039, 1020, 1021, 1004, 1006, 1005, 1011, 1057, 1093, 1074, 1075, 1058, 1060, 1059, 1065];
/** In these he has other things to do. */
const LETS_GO = new Set([STATE.step, STATE.down, STATE.hurt, STATE.dying]);
const PARTS = [['rotations', 4], ['positions', 3], ['scales', 3]]; // of a pose, and how many numbers a bone has there

export class Cellist extends Fighter {
  #bones = []; // `{ part, bone }`
  #covered = []; // what the clip says of them: `[numbers, at, own]`
  #poses = new Map(); // by name of the part, to read the bowing into

  /** Where the bow is, 0 on the right to 1 on the left. His mind sets it (+0x2d0). */
  bow = 0;

  /** Without them he couldn't play. */
  get loading() {
    if (super.loading) return true;
    return !this.player && Array.from({ length: WAYS }, (_, i) => this.isHere(BOWING - i)).includes(false);
  }

  setUp() {
    super.setUp();
    const { nodes, parts } = this.layout;
    this.#bones = BONES.map((id) => nodes.get(id)).filter((node) => node && parts[node.part].boneOf[node.frame] >= 0)
      .map(({ part, frame }) => ({ part, bone: parts[part].boneOf[frame] }));
  }

  /** The next clip is mixed with the pose of the last one, and not with the bow. */
  animate(dt) {
    for (const [numbers, at, own] of this.#covered) numbers.set(own, at);
    this.#covered = [];
    super.animate(dt);
  }

  /** 0x31b060. */
  update(dt) {
    super.update(dt);
    if (this.player && !LETS_GO.has(this.state)) this.#play();
  }

  /** 0x31b0c0. */
  #play() {
    const way = this.state === STATE.walk ? this.slot - WALKS : 0;
    const clips = this.clipFiles(BOWING - (way > 0 && way < WAYS ? way : 0)).clip.data ?? [];
    const time = (this.bow * this.lengthOf(BOWING)) / 60;
    this.#bones.forEach(({ part, bone }) => {
      const { name } = this.layout.parts[part];
      const [pose, clip] = [this.skeleton.pose(name), clips.find((one) => one.name === name)];
      if (!clip || bone >= clip.tracks.length) return;
      const played = this.#read(name, clip, time);
      for (const [key, size] of PARTS) {
        if (!pose[key] || !played[key]) continue;
        const at = bone * size;
        this.#covered.push([pose[key], at, pose[key].slice(at, at + size)]);
        pose[key].set(played[key].subarray(at, at + size), at);
      }
    });
  }

  /** The bowing at that time, once a step for each part of the model. */
  #read(name, clip, time) {
    let read = this.#poses.get(name);
    if (!read) {
      read = { pose: createPose(clip.tracks.length, clip.tracks.some(({ scales }) => scales)), clip: null, time: NaN };
      this.#poses.set(name, read);
    }
    if (read.clip !== clip || read.time !== time) Object.assign(read, { clip, time, pose: samplePose(clip, time, read.pose) });
    return read.pose;
  }
}
