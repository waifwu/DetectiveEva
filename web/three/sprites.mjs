// The flat things around a character: particles, the blobs under its feet, and the ribbon behind
// a weapon. All of them go into the sorted list with the see-through parts of models.

import {
  BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Group, InstancedBufferGeometry,
  InstancedInterleavedBuffer, InterleavedBufferAttribute, LinearFilter, Mesh, Quaternion, ShaderMaterial, Texture,
  Vector2, Vector3,
} from '../vendor/three/three.module.js';
import { particleLook } from '../../formats/particles.mjs';
import { BLEND, Surroundings, WHITE, blendingOf, sortOrder, viewDepth } from './materials.mjs';
import { loadPicture } from './model-kit.mjs';

const PARTICLE_NUMBERS = 10; // place 3, size 2, angle 1, colour 4
/** The pairs of factors in the particle files, as modes of models. */
const PARTICLE_BLENDS = {
  'sourceAlpha oneMinusSourceAlpha': BLEND.blend,
  'sourceAlpha one': BLEND.add,
  'zero oneMinusSourceAlpha': BLEND.sub,
};

const FOG = `
  uniform vec2 fogRange;
  varying float vClear;
  float clearness(float depth) { return clamp((fogRange.y - depth) / (fogRange.y - fogRange.x), 0.0, 1.0); }`;

const FRAGMENT = `
  uniform sampler2D picture;
  uniform vec3 fogColor;
  varying vec2 vUv;
  varying vec4 vColor;
  varying float vClear;
  void main() {
    vec4 color = texture2D(picture, vUv) * vColor;
    gl_FragColor = vec4(mix(fogColor, color.rgb, vClear), color.a);
  }`;

const PARTICLE = `
  attribute vec3 place;
  attribute vec3 shape;
  attribute vec4 tint;
  uniform vec2 pivot;
  varying vec2 vUv;
  varying vec4 vColor;
  ${FOG}
  void main() {
    vec2 corner = position.xy * shape.xy + pivot * 0.5; // the original halves the sum (0x167e78)
    float s = sin(shape.z);
    float c = cos(shape.z);
    vec4 eye = viewMatrix * vec4(place, 1.0);
    eye.xy += vec2(c * corner.x + s * corner.y, c * corner.y - s * corner.x); // turns clockwise
    vUv = uv;
    vColor = tint;
    vClear = clearness(-eye.z);
    gl_Position = projectionMatrix * eye;
  }`;

/** For vertices that are in the world already. The mesh only stands where it is sorted by. */
const LOOSE = `
  attribute vec4 tint;
  varying vec2 vUv;
  varying vec4 vColor;
  ${FOG}
  void main() {
    vec4 eye = viewMatrix * vec4(position, 1.0);
    vUv = uv;
    vColor = tint;
    vClear = clearness(-eye.z);
    gl_Position = projectionMatrix * eye;
  }`;

function material(vertexShader, picture, mode, { surroundings }, uniforms = {}) {
  const { fogColor, fogRange } = surroundings;
  return new ShaderMaterial({
    vertexShader,
    fragmentShader: FRAGMENT,
    uniforms: { picture: { value: picture }, fogColor, fogRange, ...uniforms },
    ...blendingOf(mode),
    transparent: true,
    side: DoubleSide,
  });
}

/** Puts a drawing into the sorted list as if it stood at this point. */
function standAt(mesh, { camera }, x, y, z) {
  mesh.renderOrder = sortOrder(viewDepth(camera, x, y, z));
}

function sprite(geometry, look) {
  const mesh = new Mesh(geometry, look);
  mesh.frustumCulled = false; // the shader places the vertices, so three.js can't know where they are
  return mesh;
}

/** What all sprites share. Until a picture has come its texture is see-through, so nothing shows. */
export class SpriteKit {
  #loading = 0;
  #disposed = false;
  #missing = new Map(); // texture -> path of its picture
  surroundings = new Surroundings();

  constructor() {
    this.particle = this.#picture('/tex/particle0.png');
    this.shadow = this.#picture('/tex/battle3d.png');
    this.load();
    /** For getting the two shaders ready, and to keep them while no sprite is about. */
    this.samples = new Group().add(...[PARTICLE, LOOSE].map((shader) => (
      sprite(new BufferGeometry(), material(shader, this.particle, BLEND.blend, this, { pivot: { value: new Vector2() } })))));
  }

  get ready() {
    return this.#loading === 0;
  }

  get textures() {
    return [this.particle, this.shadow];
  }

  #picture(path) {
    const texture = new Texture();
    Object.assign(texture, { flipY: false, generateMipmaps: false, minFilter: LinearFilter });
    this.#missing.set(texture, path);
    return texture;
  }

  /** Asks for the pictures that aren't there yet. For every scene, so that one that failed to load comes with the next. */
  load() {
    for (const [texture, path] of this.#missing) {
      this.#missing.delete(texture);
      this.#loading += 1;
      loadPicture(path).catch(() => null).then((image) => {
        this.#loading -= 1;
        if (!image) this.#missing.set(texture, path);
        else if (!this.#disposed) Object.assign(texture, { image, needsUpdate: true });
      });
    }
  }

  dispose() {
    this.#disposed = true;
    for (const texture of this.textures) texture.dispose();
    for (const mesh of this.samples.children) mesh.material.dispose();
  }
}

/** One emitter, drawn in one go: a square for each particle, always facing the camera. */
class ParticleCloud {
  constructor({ kind }, kit) {
    const [left, top, right, bottom] = kind.uv;
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array([
      -0.5, 0.5, 0, -0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0,
    ]), 3));
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array([
      left, top, left, bottom, right, bottom, right, top,
    ]), 2));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.numbers = new InstancedInterleavedBuffer(new Float32Array(Math.max(1, kind.max) * PARTICLE_NUMBERS), PARTICLE_NUMBERS);
    this.numbers.setUsage(DynamicDrawUsage);
    geometry.setAttribute('place', new InterleavedBufferAttribute(this.numbers, 3, 0));
    geometry.setAttribute('shape', new InterleavedBufferAttribute(this.numbers, 3, 3));
    geometry.setAttribute('tint', new InterleavedBufferAttribute(this.numbers, 4, 6));
    const mode = kind.blended ? PARTICLE_BLENDS[kind.blend.join(' ')] : BLEND.not;
    const pivot = { value: new Vector2(...kind.pivot) };
    this.mesh = sprite(geometry, material(PARTICLE, kit.particle, mode ?? BLEND.blend, kit, { pivot }));
  }

  update({ kind, state, matrix }, view) {
    const { particles } = state;
    const { array } = this.numbers;
    const room = array.length / PARTICLE_NUMBERS;
    let count = 0;
    for (const particle of particles) {
      if (count === room) break;
      if (particle.time >= particle.life) continue;
      const { size, color, angle } = particleLook(kind, particle);
      const at = count * PARTICLE_NUMBERS;
      array.set(particle.position, at);
      array[at + 3] = size[0];
      array[at + 4] = size[1];
      array[at + 5] = angle;
      for (let i = 0; i < 4; i += 1) array[at + 6 + i] = color[i] / 255;
      count += 1;
    }
    this.mesh.geometry.instanceCount = count;
    this.mesh.visible = count > 0;
    if (!count) return;
    this.numbers.clearUpdateRanges();
    this.numbers.addUpdateRange(0, count * PARTICLE_NUMBERS);
    this.numbers.needsUpdate = true;
    standAt(this.mesh, view, matrix[12], matrix[13], matrix[14]);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/**
 * A soft blob under each foot, drawn out away from a light at 5000, 20000, -5000 (0x308410).
 * Its picture is one unit a pixel, and the middle of the dark part lies under the foot.
 */
class FootShadows {
  static CORNERS = [[32, 32, 0, 0], [32, -32, 0, 1], [-96, -32, 1, 1], [-96, 32, 1, 0]];
  static MOST = 4; // feet
  static LIFT = 5; // above the ground
  static FADE = 100; // a foot this high has no shadow
  static LIGHT = [5000, -5000];
  /** From standing upright to lying on the ground. */
  static LYING = new Quaternion(0, 1, 0, 1).normalize().multiply(new Quaternion(1, 0, 0, 1).normalize());

  #turn = new Quaternion();
  #corner = new Vector3();

  constructor(kit) {
    const { CORNERS, MOST } = FootShadows;
    const geometry = new BufferGeometry();
    this.places = new BufferAttribute(new Float32Array(MOST * CORNERS.length * 3), 3).setUsage(DynamicDrawUsage);
    this.tints = new BufferAttribute(new Float32Array(MOST * CORNERS.length * 4).fill(1), 4).setUsage(DynamicDrawUsage);
    const uvs = Array.from({ length: MOST }, () => CORNERS.map(([, , u, v]) => [u, v])).flat(2);
    geometry.setAttribute('position', this.places);
    geometry.setAttribute('tint', this.tints);
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
    geometry.setIndex(Array.from({ length: MOST }, (_, i) => [0, 1, 2, 0, 2, 3].map((n) => i * 4 + n)).flat());
    this.mesh = sprite(geometry, material(LOOSE, kit.shadow, BLEND.blend, kit));
  }

  update({ feet, floor, scale, visible, position }, view) {
    const count = visible && feet ? Math.min(feet.length, FootShadows.MOST) : 0;
    this.mesh.visible = count > 0;
    if (!count) return;
    for (let i = 0; i < count; i += 1) this.#foot(i, feet[i], floor, scale);
    this.mesh.geometry.setDrawRange(0, count * 6);
    this.places.needsUpdate = true;
    this.tints.needsUpdate = true;
    standAt(this.mesh, view, position[0], floor, position[2]);
  }

  #foot(number, { x, z, height }, floor, scale) {
    const { CORNERS, LIGHT, LIFT, FADE, LYING } = FootShadows;
    // The original puts the angle itself where a sine belongs, so this turns by twice its arctangent.
    const angle = Math.atan2(x - LIGHT[0], z - LIGHT[1]);
    this.#turn.set(0, angle, 0, 1).normalize().multiply(LYING);
    const strength = Math.min(Math.max(0, 1 - height / FADE), 1);
    CORNERS.forEach(([right, up], i) => {
      const at = number * CORNERS.length + i;
      this.#corner.set(right * scale[0], up * scale[1], 0).applyQuaternion(this.#turn);
      this.places.setXYZ(at, x + this.#corner.x, floor + LIFT + this.#corner.y, z + this.#corner.z);
      this.tints.setW(at, strength);
    });
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/** The ribbon between two bones over the last steps (0x294780). It fades out evenly towards its old end, and at once where it went on or off. */
class Trail {
  #room = 0; // pairs of points
  #blend = null;

  constructor(kit) {
    this.kit = kit;
    this.mesh = sprite(new BufferGeometry(), null);
    this.mesh.visible = false;
  }

  update({ points, shown, count, color, blend }, view) {
    this.mesh.visible = count > 1 && shown.includes(1);
    if (!this.mesh.visible) return;
    if (blend !== this.#blend) {
      this.#blend = blend;
      this.mesh.material?.dispose();
      this.mesh.material = material(LOOSE, WHITE, BLEND[blend] ?? BLEND.blend, this.kit);
    }
    if (count > this.#room) this.#grow(Math.max(count, points.length / 6));
    this.places.array.set(points.subarray(0, count * 6));
    this.places.needsUpdate = true;
    for (let i = 0; i < count; i += 1) {
      const alpha = shown[i] * color[3] * (i / (count - 1));
      this.tints.setXYZW(i * 2, color[0], color[1], color[2], alpha);
      this.tints.setXYZW(i * 2 + 1, color[0], color[1], color[2], alpha);
    }
    this.tints.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, (count - 1) * 6);
    standAt(this.mesh, view, ...points.subarray(count * 6 - 6, count * 6 - 3));
  }

  #grow(room) {
    this.#room = room;
    this.mesh.geometry.dispose();
    this.mesh.geometry = new BufferGeometry();
    this.places = new BufferAttribute(new Float32Array(room * 6), 3).setUsage(DynamicDrawUsage);
    this.tints = new BufferAttribute(new Float32Array(room * 8), 4).setUsage(DynamicDrawUsage);
    this.mesh.geometry.setAttribute('position', this.places);
    this.mesh.geometry.setAttribute('tint', this.tints);
    this.mesh.geometry.setAttribute('uv', new BufferAttribute(new Float32Array(room * 4), 2));
    this.mesh.geometry.setIndex(Array.from({ length: room - 1 }, (_, i) => [0, 1, 2, 2, 1, 3].map((n) => i * 2 + n)).flat());
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material?.dispose();
  }
}

/** Everything flat that belongs to one character. */
export class Sprites {
  #lists = { emitters: [], trails: [] };
  #shadows = null;

  constructor(kit) {
    this.kit = kit;
    this.group = new Group();
  }

  /** `view` as in `Figure.update`. */
  update(character, view) {
    const { kit } = this;
    if (character.feet && !this.#shadows) this.#shadows = this.#add(new FootShadows(kit));
    this.#shadows?.update(character, view);
    this.#match('emitters', character.emitters, (emitter) => new ParticleCloud(emitter, kit), view);
    this.#match('trails', character.trails, () => new Trail(kit), view);
  }

  /** Makes and drops drawings so that there is one for each thing in `list`. */
  #match(name, list, make, view) {
    const drawn = this.#lists[name];
    if (!list.length && !drawn.length) return;
    const kept = new Map(drawn.map((entry) => [entry.of, entry]));
    this.#lists[name] = list.map((of) => {
      const entry = kept.get(of) ?? { of, drawing: this.#add(make(of)) };
      kept.delete(of);
      entry.drawing.update(of, view);
      return entry;
    });
    for (const { drawing } of kept.values()) this.#drop(drawing);
  }

  #add(drawing) {
    this.group.add(drawing.mesh);
    return drawing;
  }

  #drop(drawing) {
    this.group.remove(drawing.mesh);
    drawing.dispose();
  }

  dispose() {
    for (const { drawing } of Object.values(this.#lists).flat()) this.#drop(drawing);
    if (this.#shadows) this.#drop(this.#shadows);
  }
}
