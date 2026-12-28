// How the original paints models, as shaders. No lights and no colour management: every number
// goes to the screen as it is stored. Addresses are the original's, SLPM_665.74.

import {
  ColorManagement, CustomBlending, DataTexture, DoubleSide, FrontSide, GLSL3, LinearSRGBColorSpace, Matrix3,
  NoBlending, NoToneMapping, OneFactor, OneMinusSrcAlphaFactor, RawShaderMaterial, SrcAlphaFactor, Vector2,
  Vector3, Vector4, ZeroFactor,
} from '../vendor/three/three.module.js';

/**
 * Sets up the renderer that draws figures. Things that go into the sorted list need a `transparent`
 * material and `renderOrder = sortOrder(depth)`, new in every frame.
 */
export function prepareRenderer(renderer) {
  ColorManagement.enabled = false;
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  renderer.sortObjects = true;
  // A mesh with several materials keeps its own order, as the sort is stable.
  renderer.setTransparentSort((a, b) => a.renderOrder - b.renderOrder || a.id - b.id);
}

const PRIORITY = 100000;

/** Three.js draws the lowest number first, the original the largest key (0x299810, 0x2a6910). */
export const sortOrder = (depth, priority = 0) => -(priority * PRIORITY + depth);

/** How far a point is into the picture. Not the distance: everything in one plane is equally deep. */
export function viewDepth(camera, x, y, z) {
  const m = camera.matrixWorldInverse.elements;
  return -(m[2] * x + m[6] * y + m[10] * z + m[14]);
}

/** Script names of the numbers that `transparent=` takes in the models (0x477400). */
export const BLEND = { not: 0, blend: 1, add: 2, sub: 3, mul: 4, invert: 5 };

// Source and target factor for each of these numbers. The PS2 can't do 4 and 5 and falls back.
const FACTORS = [
  null,
  [SrcAlphaFactor, OneMinusSrcAlphaFactor],
  [SrcAlphaFactor, OneFactor],
  [ZeroFactor, OneMinusSrcAlphaFactor],
  [ZeroFactor, OneMinusSrcAlphaFactor],
  [SrcAlphaFactor, ZeroFactor],
];

/** Material settings for a mode. The picture's own alpha says how much of what is behind it is covered. */
export function blendingOf(mode) {
  if (!mode) return { blending: NoBlending, depthWrite: true };
  const [blendSrc, blendDst] = FACTORS[mode];
  const covers = blendDst !== OneFactor;
  return {
    transparent: true,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc,
    blendDst,
    blendSrcAlpha: covers ? OneFactor : ZeroFactor,
    blendDstAlpha: covers ? OneMinusSrcAlphaFactor : OneFactor,
  };
}

/** For parts without a picture. */
export const WHITE = new DataTexture(new Uint8Array(4).fill(255), 1, 1);
WHITE.needsUpdate = true;

/** The PS2 keeps a pixel from 90 of 128 on (0x299920, 0x224a48). */
export const SOLID = 0.703;

const CLEAR = [1e9, 2e9]; // fog that starts behind everything

/** What all materials of a figure share; `view` as in `Figure.update`. */
export class Surroundings {
  toLight = { value: new Vector3() };
  inkUnit = { value: new Vector2() };
  fogColor = { value: new Vector3() };
  fogRange = { value: new Vector2().fromArray(CLEAR) };

  set({ toLight, viewY, fog }) {
    this.toLight.value.copy(toLight);
    // Half a pixel of the 640x448 picture for each unit of thickness, more with a longer lens (0x1420a0).
    this.inkUnit.value.set(1 / 640 / viewY, 1 / 448 / viewY);
    if (fog) {
      this.fogColor.value.fromArray(fog.color);
      this.fogRange.value.set(fog.near, fog.far);
    } else {
      this.fogRange.value.fromArray(CLEAR);
    }
  }
}

/** `bones` holds three texels a bone, the rows of its matrix, and one line for each skin of the model. */
const BONES = `
  uniform highp sampler2D bones;
  uniform int skin;
  mat3x4 boneMatrix(uvec4 numbers, vec4 weights) {
    mat3x4 sum = mat3x4(0.0);
    for (int i = 0; i < 4; i++) {
      if (weights[i] == 0.0) continue;
      int at = int(numbers[i]) * 3;
      sum += weights[i] * mat3x4(
        texelFetch(bones, ivec2(at, skin), 0),
        texelFetch(bones, ivec2(at + 1, skin), 0),
        texelFetch(bones, ivec2(at + 2, skin), 0)
      );
    }
    return sum;
  }`;

const HEAD = `
  precision highp float;
  precision highp int;`;

/** `toWorld` moves a vertex, `turn` its normal. */
const PLACE = `
  uniform mat4 viewMatrix;
  uniform mat4 projectionMatrix;
  in vec3 position;
  #ifdef SKINNED
    ${BONES}
    in uvec4 boneNumbers;
    in vec4 boneWeights;
    mat3x4 toWorld;
    void prepare() { toWorld = boneMatrix(boneNumbers, boneWeights); }
    vec3 place(vec3 point) { return vec4(point, 1.0) * toWorld; }
    vec3 turn(vec3 way) { return vec4(way, 0.0) * toWorld; }
  #else
    uniform mat4 modelMatrix;
    void prepare() {}
    vec3 place(vec3 point) { return (modelMatrix * vec4(point, 1.0)).xyz; }
    vec3 turn(vec3 way) { return mat3(modelMatrix) * way; }
  #endif`;

const PLAIN = {
  vertexShader: `${HEAD}
    ${PLACE}
    uniform vec4 color;
    uniform mat3 uvMatrix;
    uniform vec2 fogRange;
    in vec2 uv;
    in vec4 tint;
    out vec2 vUv;
    out vec4 vColor;
    out float vClear;
    void main() {
      prepare();
      vec4 seen = viewMatrix * vec4(place(position), 1.0);
      vUv = (uvMatrix * vec3(uv, 1.0)).xy;
      vColor = tint * color;
      vClear = clamp((fogRange.y + seen.z) / (fogRange.y - fogRange.x), 0.0, 1.0);
      gl_Position = projectionMatrix * seen;
    }`,
  fragmentShader: `${HEAD}
    uniform sampler2D map;
    uniform vec3 fogColor;
    in vec2 vUv;
    in vec4 vColor;
    in float vClear;
    out vec4 pixel;
    void main() {
      pixel = texture(map, vUv) * vColor;
      #ifndef BLENDED
        if (pixel.a < ${SOLID}) discard;
        pixel.a = 1.0;
      #endif
      pixel.rgb = mix(fogColor, pixel.rgb, vClear);
    }`,
};

/**
 * The picture, then the ramp's shade taken away from it. That is a subtraction, not a
 * multiplication: the PS2 blends target - source, with the ramp inverted (0x1420a0, 0x2a5670).
 */
const TOON = {
  vertexShader: `${HEAD}
    ${PLACE}
    uniform mat3 uvMatrix;
    in vec3 normal;
    in vec2 uv;
    out vec2 vUv;
    out vec3 vNormal;
    void main() {
      prepare();
      vUv = (uvMatrix * vec3(uv, 1.0)).xy;
      vNormal = turn(normal);
      gl_Position = projectionMatrix * viewMatrix * vec4(place(position), 1.0);
    }`,
  fragmentShader: `${HEAD}
    uniform sampler2D map;
    uniform sampler2D ramp;
    uniform vec4 color;
    uniform vec3 toLight;
    in vec2 vUv;
    in vec3 vNormal;
    out vec4 pixel;
    void main() {
      vec4 base = texture(map, vUv) * color;
      #ifndef BLENDED
        if (base.a < ${SOLID}) discard;
      #endif
      vec3 lit = texture(ramp, vec2(dot(normalize(vNormal), toLight), 0.5)).rgb;
      pixel = vec4(max(base.rgb - (1.0 - lit) * color.rgb, 0.0), 1.0);
    }`,
};

/**
 * Every triangle that faces away gives three ribbons, one for each side: from the side to the same
 * side pushed out along the normals (0x445630, 0x446da0). A pushed copy of the whole model is simpler
 * but loses the lines of thin strands. So each triangle has six corners here, three of them pushed,
 * and each corner looks up all three of its triangle to find out which way that faces.
 */
const INK = {
  vertexShader: `${HEAD}
    uniform mat4 viewMatrix;
    uniform mat4 projectionMatrix;
    uniform highp sampler2D shape;
    uniform vec2 inkUnit;
    uniform float edge;
    in uvec4 corners; // the triangle, and which of its corners this is; from 3 on: pushed
    in vec4 ink;
    in float thickness;
    out vec3 vInk;
    vec4 stored(uint vertex, int part) {
      int at = int(vertex) * PARTS + part;
      int width = textureSize(shape, 0).x;
      return texelFetch(shape, ivec2(at % width, at / width), 0);
    }
    #ifdef SKINNED
      ${BONES}
      mat3x4 toWorldOf(uint vertex) { return boneMatrix(uvec4(stored(vertex, 2)), stored(vertex, 3)); }
      vec3 place(uint vertex) { return vec4(stored(vertex, 0).xyz, 1.0) * toWorldOf(vertex); }
      vec3 turn(uint vertex) { return vec4(stored(vertex, 1).xyz, 0.0) * toWorldOf(vertex); }
    #else
      uniform mat4 modelMatrix;
      vec3 place(uint vertex) { return (modelMatrix * vec4(stored(vertex, 0).xyz, 1.0)).xyz; }
      vec3 turn(uint vertex) { return mat3(modelMatrix) * stored(vertex, 1).xyz; }
    #endif
    vec3 seen(uint vertex) { return (viewMatrix * vec4(place(vertex), 1.0)).xyz; }
    void main() {
      vec3 all[3] = vec3[3](seen(corners.x), seen(corners.y), seen(corners.z));
      vec3 facing = cross(all[1] - all[0], all[2] - all[0]);
      vInk = ink.rgb;
      if (dot(facing, all[0]) <= 0.0) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // outside the picture, all six in one point
        return;
      }
      uint corner = corners.w % 3u;
      gl_Position = projectionMatrix * vec4(all[corner], 1.0);
      if (corners.w < 3u) return;
      // Not normalized: the figure's size counts, and the factor makes up for it (0x2f4d50).
      vec3 normal = mat3(viewMatrix) * turn(corners[corner]);
      gl_Position.xy += normal.xy * thickness * edge * inkUnit * gl_Position.w;
    }`,
  fragmentShader: `${HEAD}
    in vec3 vInk;
    out vec4 pixel;
    void main() { pixel = vec4(vInk, 1.0); }`,
};

function materialOf(shaders, { mode, sorted, bones, skin }, uniforms, settings) {
  if (bones) Object.assign(uniforms, { bones: { value: bones }, skin: { value: skin } });
  return new RawShaderMaterial({
    ...shaders,
    glslVersion: GLSL3,
    uniforms,
    ...settings,
    defines: { ...settings.defines, ...(bones && { SKINNED: '' }), ...(mode > 0 && { BLENDED: '' }) },
    transparent: sorted,
  });
}

/**
 * Picture x stored colour x material colour, with fog. For places, props and effects. In `part`:
 * `mode` as in `BLEND`, `sorted` for everything that waits for the sorted list, `foggy`, and
 * `bones` and `skin` for skinned meshes, else null.
 */
export function plainMaterial(part, map, surroundings) {
  const { fogColor, fogRange } = surroundings;
  return materialOf(PLAIN, part, {
    map: { value: map },
    color: { value: new Vector4(1, 1, 1, 1) },
    uvMatrix: { value: new Matrix3() },
    fogColor,
    fogRange: part.foggy ? fogRange : { value: new Vector2(...CLEAR) },
  }, { ...blendingOf(part.mode), side: FrontSide });
}

/**
 * For characters: both sides, no fog (0x4893b0). `ramp` is a uniform, as its picture may come later.
 * These are solid with any mode, which only puts them in the sorted list and turns off the alpha
 * test: the PS2 is never told to blend them (0x1420a0 sends 0x300a4000, without bit 6 of PRIM). It
 * also writes no depth then, and the order of its batches decides. Here a figure hides its own back.
 */
export function toonMaterial(part, map, ramp, { toLight }) {
  return materialOf(TOON, part, {
    map: { value: map },
    ramp,
    color: { value: new Vector4(1, 1, 1, 1) },
    uvMatrix: { value: new Matrix3() },
    toLight,
  }, { blending: NoBlending, side: DoubleSide });
}

/** The outline, solid as well. */
export function inkMaterial(part, shape, { inkUnit }) {
  return materialOf(INK, part, {
    shape: { value: shape },
    edge: { value: 1 },
    inkUnit,
  }, { blending: NoBlending, side: DoubleSide, defines: { PARTS: part.bones ? 4 : 2 } });
}
