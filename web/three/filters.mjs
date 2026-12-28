// What the game does to the finished 3D picture: soft focus (0x284450), then the ghost of
// the frame before (0x289920). Shifts count pixels of the original's 640x448 picture.

import {
  BufferAttribute, BufferGeometry, Camera, CanvasTexture, FramebufferTexture, Group, LinearFilter, Mesh,
  NearestFilter, NoBlending, ShaderMaterial, Vector2, Vector4, WebGLRenderTarget,
} from '../vendor/three/three.module.js';

const WIDTH = 640;
const HEIGHT = 448;
export const SMOOTHING = 4; // samples per pixel
const SOFT = [320, 240]; // the soft copy has half the size (0x284020)
const STRONGEST = 255 / 128; // a strength of 1 is 128 on the PS2, and a byte holds up to 255
const MOST_COPIES = 32;

const SCREEN = new BufferGeometry().setAttribute(
  'position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
);
const EYE = new Camera(); // unused, as the vertices are screen positions already

const VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;

const BEHIND = `
  uniform sampler2D picture;
  varying vec2 vUv;
  void main() { gl_FragColor = vec4(texture2D(picture, vec2(vUv.x, 1.0 - vUv.y)).rgb, 1.0); }`;

/** The average of four copies per round, each moved to another corner. */
const SOFTEN = `
  uniform sampler2D picture;
  uniform vec2 shift;
  uniform int copies;
  varying vec2 vUv;
  void main() {
    vec4 sum = vec4(0.0);
    for (int i = 1; i <= copies; i++) {
      vec2 a = shift * float(i);
      vec2 b = vec2(a.x, -a.y);
      sum += texture2D(picture, vUv + a) + texture2D(picture, vUv - a);
      sum += texture2D(picture, vUv + b) + texture2D(picture, vUv - b);
    }
    gl_FragColor = sum / float(copies * 4);
  }`;

const FINISH = `
  uniform sampler2D picture, soft, last;
  uniform vec4 glow, fresh, kept, cover;
  uniform bool focused, added, blurred, solid;
  varying vec2 vUv;
  void main() {
    vec4 color = texture2D(picture, vUv);
    if (focused) {
      vec4 copy = texture2D(soft, vUv);
      copy.rgb *= glow.rgb;
      color = clamp(added ? color + copy * glow.a : mix(color, copy, glow.a), 0.0, 1.0);
    }
    if (blurred) {
      vec4 before = texture2D(last, vUv);
      before = mix(before, vec4(cover.rgb, 1.0), cover.a);
      color = color * fresh + before * kept;
    }
    gl_FragColor = vec4(color.rgb, solid ? 1.0 : color.a);
  }`;

/** The parts of `rgb(255 0 0)`, from 0 to 1. */
const partsOf = (color) => color.match(/\d+/g).map((part) => part / 255);

function screenPass(fragmentShader, uniforms) {
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader,
    uniforms: Object.fromEntries(Object.entries(uniforms).map(([name, value]) => [name, { value }])),
    blending: NoBlending,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new Mesh(SCREEN, material);
  mesh.frustumCulled = false;
  return mesh;
}

export class Filters {
  #renderer;
  #soft = new WebGLRenderTarget(...SOFT, { depthBuffer: false });
  #lower = null; // the picture with the world's focus, under that of a pause
  #last;
  #canvas = null;
  #passes;
  #cover = [0, 0, 0, 0]; // what lay over the last picture

  constructor(renderer, width, height) {
    this.#renderer = renderer;
    /** The 3D picture is drawn in here. */
    this.target = new WebGLRenderTarget(width, height, { samples: SMOOTHING });
    this.#last = new FramebufferTexture(width, height);
    this.#last.magFilter = NearestFilter;
    this.#last.minFilter = NearestFilter;
    const picture = this.target.texture;
    this.#passes = {
      behind: screenPass(BEHIND, { picture: null }),
      soften: screenPass(SOFTEN, { picture, shift: new Vector2(), copies: 1 }),
      finish: screenPass(FINISH, {
        picture,
        soft: this.#soft.texture,
        last: this.#last,
        glow: new Vector4(),
        fresh: new Vector4(),
        kept: new Vector4(),
        cover: new Vector4(),
        focused: false,
        added: false,
        blurred: false,
        solid: false,
      }),
    };
    /** For getting the shaders ready. */
    this.samples = new Group().add(...Object.values(this.#passes));
  }

  /** Starts a frame. `behind` is a canvas to lay under the 3D, or null for black. */
  begin(behind) {
    const { finish, behind: pass } = this.#passes;
    this.#renderer.setRenderTarget(this.target);
    this.#renderer.clear();
    finish.material.uniforms.solid.value = Boolean(behind);
    if (!behind) return;
    if (this.#canvas?.image !== behind) this.#openCanvas(behind);
    this.#canvas.needsUpdate = true;
    pass.material.uniforms.picture.value = this.#canvas;
    this.#renderer.render(pass, EYE);
  }

  #openCanvas(canvas) {
    this.#canvas?.dispose();
    this.#canvas = new CanvasTexture(canvas);
    this.#canvas.flipY = false;
    this.#canvas.generateMipmaps = false;
    this.#canvas.minFilter = LinearFilter;
  }

  /**
   * Brings the picture to the canvas. `steps` counts the engine's steps since the last one, so that
   * the ghosts fade as fast on every screen. `cover` is the sheet over this picture: the original
   * takes its ghosts from what was on the screen, fade included. `pause` is the focus of a fight's
   * pause: it goes over the picture as it is by then, with the world's own focus (0x283f60, 0x3474a0).
   */
  finish({ focus: own, blur: ghosts }, { steps, cover, pause = null }) {
    const { finish } = this.#passes;
    const blur = steps ? ghosts : null; // drawn anew while the game stands: there is no picture before this one
    const focus = pause ?? own;
    this.#takeFrom(own && pause ? this.#focusLower(own) : this.target.texture);
    if (focus) this.#focus(focus, finish.material.uniforms);
    this.#renderer.setRenderTarget(null);
    if (blur) this.#blur(blur, steps, finish.material.uniforms);
    finish.material.uniforms.focused.value = Boolean(focus);
    finish.material.uniforms.blurred.value = Boolean(blur);
    this.#renderer.render(finish, EYE);
    this.#cover = cover ? [...partsOf(cover.color), cover.level.value] : [0, 0, 0, 0];
  }

  /** Gives the picture with this focus on it. */
  #focusLower(focus) {
    const { finish } = this.#passes;
    const { width, height } = this.target;
    this.#lower ??= new WebGLRenderTarget(width, height, { depthBuffer: false });
    this.#takeFrom(this.target.texture);
    this.#focus(focus, finish.material.uniforms);
    finish.material.uniforms.focused.value = true;
    finish.material.uniforms.blurred.value = false;
    this.#renderer.setRenderTarget(this.#lower);
    this.#renderer.render(finish, EYE);
    return this.#lower.texture;
  }

  #takeFrom(picture) {
    for (const { material } of [this.#passes.soften, this.#passes.finish]) material.uniforms.picture.value = picture;
  }

  #focus({ x, y, multiple, add, color, alpha }, { glow, added }) {
    const { soften } = this.#passes;
    const { shift, copies } = soften.material.uniforms;
    shift.value.set(x / WIDTH, y / HEIGHT);
    copies.value = Math.min(Math.max(1, Math.trunc(multiple)), MOST_COPIES);
    this.#renderer.setRenderTarget(this.#soft);
    this.#renderer.render(soften, EYE);
    const strength = Math.min(Math.max(0, alpha) * (128.5 / 128), STRONGEST);
    glow.value.set(...color.map((part) => Math.min(part, 1)), strength);
    added.value = add;
  }

  /** Several steps at once are the same mix again and again: a geometric row. */
  #blur({ color, alpha }, steps, { fresh, kept, cover }) {
    this.#renderer.copyFramebufferToTexture(this.#last); // the canvas still holds the last picture
    const level = Math.min(Math.max(0, alpha), 1);
    const row = [...color, 1].map((part) => {
      const share = Math.min(part, 1) * level;
      let sum = 0;
      for (let i = 0; i < steps; i += 1) sum = sum * share + 1 - level;
      return [sum, share ** steps];
    });
    fresh.value.set(...row.map(([now]) => now));
    kept.value.set(...row.map(([, before]) => before));
    cover.value.set(...this.#cover);
  }

  dispose() {
    this.target.dispose();
    this.#soft.dispose();
    this.#lower?.dispose();
    this.#last.dispose();
    this.#canvas?.dispose();
    for (const { material } of Object.values(this.#passes)) material.dispose();
  }
}
