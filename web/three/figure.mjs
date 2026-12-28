// Puts models on the screen: poses, colours and moving pictures of one character or place, taken
// from the engine's plain data in every frame. Nothing here remembers how it got there.

import {
  DataTexture, Euler, FloatType, Group, Matrix4, Mesh, Quaternion, RGBAFormat, Vector3,
} from '../vendor/three/three.module.js';
import { sampleUv } from '../../formats/animation.mjs';
import {
  BLEND, SOLID, Surroundings, WHITE as NO_PICTURE, inkMaterial, plainMaterial, sortOrder, toonMaterial, viewDepth,
} from './materials.mjs';

const ROLL = 4; // the bit that `billboard=xyz` has and `xy` lacks
const HALF_TURN = new Quaternion(0, 1, 0, 0);

const place = new Vector3();
const turn = new Quaternion();
const size = new Vector3();
const holderTurn = new Quaternion();
const local = new Matrix4();
const whole = new Matrix4();
const angles = new Euler(0, 0, 0, 'YXZ');
const ONE = new Vector3(1, 1, 1);
const WHITE = [1, 1, 1, 1];
const MIDDLE = new Matrix4();

/** How a billboard stands: along the camera's view, upright or leaning with it (0x29cb10). */
const facing = { upright: new Quaternion(), leaning: new Quaternion() };

function faceCamera({ quaternion }) {
  // The original's camera looks along +z, three.js along -z.
  facing.leaning.copy(quaternion).multiply(HALF_TURN);
  angles.setFromQuaternion(facing.leaning, 'YXZ');
  angles.z = 0;
  facing.upright.setFromEuler(angles);
}

const clamp = (value) => Math.min(Math.max(value, 0), 1);

const baseOf = ({ position, turn: way, scale }) => (
  whole.compose(place.fromArray(position), turn.fromArray(way), size.fromArray(scale)));

/** One copy of a model in one pose. */
class Body {
  #kit;
  #world; // of every frame
  #bones = null;
  #parts;

  /** `mode`, as in `BLEND`, is for all of it, whatever the model says. */
  constructor(kit, surroundings, group, mode = null) {
    this.#kit = kit;
    this.#world = kit.frames.map(() => new Matrix4());
    if (kit.skins.length) {
      const [width, height] = [kit.boneCount * 3, kit.skins.length];
      this.#bones = new DataTexture(new Float32Array(width * height * 4), width, height, RGBAFormat, FloatType);
    }
    this.#parts = kit.parts.map((part) => this.#build(part, surroundings, mode));
    for (const { mesh, line } of this.#parts) group.add(mesh, ...(line ? [line] : []));
  }

  #build(part, surroundings, mode) {
    const bones = part.skin < 0 ? null : this.#bones;
    const drawing = {
      mode: mode ?? part.mode, sorted: mode === null ? part.sorted : mode > 0, foggy: part.foggy, bones, skin: part.skin,
    };
    const materials = part.materials.map(({ map, ramp }) => (
      part.toon ? toonMaterial(drawing, map, ramp, surroundings) : plainMaterial(drawing, map, surroundings)));
    const mesh = new Mesh(part.geometry, materials.length === 1 ? materials[0] : materials);
    const line = part.ribbons && new Mesh(part.ribbons, inkMaterial(drawing, part.shape, surroundings));
    for (const one of line ? [mesh, line] : [mesh]) {
      one.matrixAutoUpdate = false;
      one.frustumCulled = !bones; // bones can carry a mesh far from its stored sphere
    }
    // Lines come after the surfaces they lie on, at the same depth.
    if (line && !drawing.sorted) line.renderOrder = 1;
    return { ...part, mode: drawing.mode, sorted: drawing.sorted, materials, about: part.materials, mesh, line };
  }

  get parts() {
    return this.#parts;
  }

  /** Works out where all frames are. `source.pose(name)` gives a clump's pose, or null for the one in the file. */
  pose(base, source, camera) {
    const { frames } = this.#kit;
    let name = null;
    let pose = null;
    for (let i = 0; i < frames.length; i += 1) {
      const { parent, matrix, clump, bone, axes } = frames[i];
      if (clump !== name) {
        name = clump;
        pose = source.pose(name);
      }
      const holder = parent < 0 ? base : this.#world[parent];
      let own = matrix;
      if (pose && bone >= 0) {
        place.fromArray(pose.positions, bone * 3);
        turn.fromArray(pose.rotations, bone * 4);
        own = local.compose(place, turn, pose.scales ? size.fromArray(pose.scales, bone * 3) : ONE);
      }
      if (axes) own = this.#billboard(own, holder, axes);
      this.#world[i].multiplyMatrices(holder, own);
    }
    if (this.#bones) this.#poseBones();
    for (const { frame, skin, mesh, line } of this.#parts) {
      // A skinned mesh goes where its bones are, its own frame only counts for sorting.
      if (frame < 0 || skin >= 0) continue;
      this.#put(mesh, this.#world[frame]);
      if (line) this.#put(line, this.#world[frame]);
    }
    this.#sort(camera);
  }

  /** Only the place of the frame is left of what the clip says, also without its scale (0x29d050). */
  #billboard(own, holder, axes) {
    holder.decompose(size, holderTurn, size);
    turn.copy(axes & ROLL ? facing.leaning : facing.upright).premultiply(holderTurn.invert());
    return local.compose(place.setFromMatrixPosition(own), turn, ONE);
  }

  #put(mesh, matrix) {
    mesh.matrix.copy(matrix);
    mesh.matrixWorldNeedsUpdate = true;
  }

  #poseBones() {
    const { skins, boneCount } = this.#kit;
    const { data } = this.#bones.image;
    for (let s = 0; s < skins.length; s += 1) {
      const { inverseBind: b, frames } = skins[s];
      let to = s * boneCount * 12;
      for (let i = 0; i < frames.length; i += 1) {
        const a = this.#world[frames[i]].elements;
        const from = i * 16;
        for (let row = 0; row < 3; row += 1) {
          for (let column = 0; column < 16; column += 4) {
            data[to] = a[row] * b[from + column] + a[row + 4] * b[from + column + 1]
              + a[row + 8] * b[from + column + 2] + a[row + 12] * b[from + column + 3];
            to += 1;
          }
        }
      }
    }
    this.#bones.needsUpdate = true;
  }

  #sort(camera) {
    for (const { frame, sorted, priority, mesh, line } of this.#parts) {
      if (!sorted) continue;
      const m = this.#world[frame].elements;
      mesh.renderOrder = sortOrder(viewDepth(camera, m[12], m[13], m[14]), priority);
      if (line) line.renderOrder = mesh.renderOrder;
    }
  }

  /** `curve` is `{ color, alpha }` or nothing. It replaces `base`, the colour, or null for the material's own. */
  paint(part, hidden, curve, base, edge) {
    const { mode, toon, materials, about, mesh, line } = part;
    let seen = 0;
    for (let i = 0; i < materials.length; i += 1) {
      const from = curve ? WHITE : base ?? about[i].color;
      const rgb = curve?.color ?? from;
      const alpha = clamp(curve?.alpha ?? from[3]);
      materials[i].uniforms.color.value.set(clamp(rgb[0]), clamp(rgb[1]), clamp(rgb[2]), alpha);
      seen = Math.max(seen, alpha);
    }
    mesh.visible = !hidden && (mode ? toon || seen > 0 : seen >= SOLID);
    if (!line) return;
    line.visible = !hidden && edge > 0;
    line.material.uniforms.edge.value = edge;
  }

  /** Slides or turns the pictures of a part to `frame` of their animation. */
  move({ about, materials }, frame, repeat) {
    for (let i = 0; i < about.length; i += 1) {
      if (!about[i].motion) continue;
      const [a, b, c, d, e, f] = sampleUv(about[i].motion, frame, { repeat });
      materials[i].uniforms.uvMatrix.value.set(a, c, e, b, d, f, 0, 0, 1);
    }
  }

  dispose() {
    this.#bones?.dispose();
    for (const { materials, line } of this.#parts) {
      for (const material of materials) material.dispose();
      line?.material.dispose();
    }
  }
}

/** A character, prop or effect. */
export class Figure {
  #kit;
  #surroundings = new Surroundings();
  #body;
  #ghosts = [];
  #ghostMode = 0;

  group = new Group();

  constructor(kit) {
    this.#kit = kit;
    this.#body = new Body(kit, this.#surroundings, this.group);
  }

  /**
   * Takes over everything from a `Character` of the engine. `view` is `{ camera, toLight, viewY, fog,
   * time }`: a three.js camera with its matrices up to date, the direction to the light in the world,
   * half the height of the picture one unit away, and `world.fog`.
   */
  update(character, view) {
    this.group.visible = character.visible;
    if (!character.visible) return;
    this.#surroundings.set(view);
    faceCamera(view.camera);
    this.#body.pose(baseOf(character), character, view.camera);
    const { hidden, vanished, materials, textures, edge, face } = character;
    for (const part of this.#body.parts) {
      // Colours in the file don't count: every mesh is set to white when a model is made (0x288110, 0x298270).
      this.#body.paint(part, vanished || hidden.has(part.number), materials.get(part.node), WHITE, edge);
      const frame = textures.get(part.node);
      if (frame !== undefined) this.#body.move(part, frame, false);
    }
    if (face) this.#setFace(face);
    this.#haunt(character, view);
  }

  /** Only bowling pins have one. It is the second material of the first mesh (0x30f6e0). */
  #setFace(path) {
    const { value } = this.#kit.picture(path);
    const { materials } = this.#body.parts[0];
    if (value !== NO_PICTURE && materials[1]) materials[1].uniforms.map.value = value;
  }

  /** Old poses that trail behind (0x2924e0). */
  #haunt({ ghosts, hidden, edge }, { camera }) {
    const list = ghosts?.list ?? [];
    if (ghosts && BLEND[ghosts.blend] !== this.#ghostMode) this.#dropGhosts(BLEND[ghosts.blend]);
    while (this.#ghosts.length < list.length) {
      const group = new Group();
      this.group.add(group);
      this.#ghosts.push({ group, body: new Body(this.#kit, this.#surroundings, group, this.#ghostMode) });
    }
    for (let i = 0; i < this.#ghosts.length; i += 1) {
      const { group, body } = this.#ghosts[i];
      group.visible = i < list.length;
      if (!group.visible) continue;
      body.pose(baseOf(list[i]), list[i], camera);
      for (const part of body.parts) body.paint(part, hidden.has(part.number), null, list[i].color, edge);
    }
  }

  #dropGhosts(mode) {
    for (const { group, body } of this.#ghosts) {
      group.removeFromParent();
      body.dispose();
    }
    this.#ghosts = [];
    this.#ghostMode = mode;
  }

  dispose() {
    this.group.removeFromParent();
    this.#body.dispose();
    this.#dropGhosts(0);
  }
}

/** A place: its ground and buildings, and the parts that move by themselves. */
export class PlaceFigure {
  #surroundings = new Surroundings();
  #body;

  group = new Group();

  constructor(kit) {
    this.#body = new Body(kit, this.#surroundings, this.group);
  }

  /** Takes over a `Place` of the engine. */
  update(place, view) {
    this.#surroundings.set(view);
    faceCamera(view.camera);
    this.#body.pose(MIDDLE, place, view.camera);
    for (const part of this.#body.parts) {
      this.#body.paint(part, false, place.materials.get(part.node), null, 1);
      this.#body.move(part, place.time, true);
    }
  }

  dispose() {
    this.group.removeFromParent();
    this.#body.dispose();
  }
}
