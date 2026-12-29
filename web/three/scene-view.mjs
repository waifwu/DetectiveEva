// Draws the world of a cutscene on a canvas of its own. The order inside a frame is the original's:
// solid parts, then everything see-through from far to near, then the filters.

import {
  Euler, PerspectiveCamera, Quaternion, Scene, Vector3, WebGLRenderTarget, WebGLRenderer,
} from '../vendor/three/three.module.js';
import { Filters, SMOOTHING } from './filters.mjs';
import { prepareRenderer } from './materials.mjs';
import { ModelKit } from './model-kit.mjs';
import { SpriteKit, Sprites } from './sprites.mjs';

const WIDTH = 1280;
const HEIGHT = 960;
const WARM_TIME = 5; // ms of getting ready in one call
const HALF_TURN = new Quaternion(0, 1, 0, 0); // the original looks along +z, three.js along -z
/** Towards the light, as the camera sees it: from the left and from behind the viewer (0x302000). */
const LIGHT = new Vector3(-Math.SQRT1_2, 0, Math.SQRT1_2);

const COMMON = 'common'; // what all scenes need, among the things to get ready

const isThere = (handle) => !handle || handle.ready;
const isModel = ({ data }) => Boolean(data?.clumps);
const folderOf = (path) => path.slice(0, path.lastIndexOf('/'));

export class SceneView {
  #renderer;
  #filters;
  #scene = new Scene();
  #camera = new PerspectiveCamera(45, 4 / 3);
  #angles = new Euler(0, 0, 0, 'YXZ');
  #view = { camera: this.#camera, toLight: new Vector3(), viewY: 1, fog: null, time: 0 };
  #sprites = new SpriteKit();
  #kits = new Map(); // by model handle; null for one that can't be drawn
  #actors = new Map(); // by character key: { model, figure, sprites }
  #place = null; // { key, model, figure }
  #warm = new Map(); // by model handle: the work that is left, null when all is done
  #samples = new Map(); // by model handle: a figure nobody sees
  #tiny = new WebGLRenderTarget(4, 4, { samples: SMOOTHING }); // of the same kind, or graphics drivers start over
  #drawn = false; // whether the canvas shows this world
  #focus = 0; // how strong the focus of a pause was in the last picture
  #waits = false; // something that belongs in it was still on its way

  /** Whether the last `draw` has made another picture. */
  isNew = false;

  /** Throws if there is no WebGL. */
  constructor() {
    this.canvas = document.createElement('canvas');
    // The canvas keeps its picture: for frames without a step, and for the filter that needs the last one.
    this.#renderer = new WebGLRenderer({ canvas: this.canvas, alpha: true, depth: false, preserveDrawingBuffer: true });
    prepareRenderer(this.#renderer);
    this.#renderer.autoClear = false;
    this.#renderer.setClearColor(0, 0);
    this.#renderer.setSize(WIDTH, HEIGHT, false);
    this.#filters = new Filters(this.#renderer, WIDTH, HEIGHT);
    /** True while the graphics card has taken the canvas away. Everything comes back by itself. */
    this.lost = false;
    this.canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
      this.#drawn = false;
      this.#warm.clear();
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      // If the whole graphics process has crashed, nobody else sees the picture until the canvas is set up anew.
      this.#renderer.setSize(WIDTH, HEIGHT, false);
    });
  }

  /**
   * Gives the canvas with the world on it, or null if there is nothing to show. `steps` is how many
   * steps the engine has made since the last call: with 0 the picture stays, and `blur` counts them.
   * `cover` is the stage's sheet over the whole screen and `behind` a canvas to lay under the 3D;
   * the filters of the original treat both. `focus` is that of a pause, over the world's own soft focus. It is drawn
   * anew as it grows, and then only when something comes that was still on its way.
   */
  draw(world, { steps = 1, cover = null, behind = null, focus = null } = {}) {
    this.isNew = false;
    if (this.lost) return null;
    if (!world.camera) {
      if (this.#drawn) this.#wipe();
      return null;
    }
    const level = focus?.alpha ?? 0;
    if (!steps && this.#drawn && level === this.#focus && !(level && this.#waits)) return this.canvas;
    this.#focus = level;
    this.#waits = false;
    this.#aim(world.camera);
    this.#view.fog = world.fog;
    this.#view.time = world.place?.time ?? 0;
    this.#updatePlace(world.place);
    this.#updateActors(world.characters);
    this.#sprites.surroundings.set(this.#view);
    this.#filters.begin(behind);
    this.#renderer.render(this.#scene, this.#camera);
    this.#filters.finish(world, { steps, cover, pause: focus });
    this.#waits ||= !this.#sprites.ready || [...this.#kits.values()].some((kit) => kit?.ready === false);
    this.#drawn = true;
    this.isNew = true;
    return this.canvas;
  }

  #wipe() {
    this.#updatePlace(null);
    this.#updateActors([]);
    this.#renderer.setRenderTarget(null);
    this.#renderer.clear();
    this.#drawn = false;
  }

  /** `fov` is no angle: the original takes its arctangent for half the width one unit away (0x11c3c0). */
  #aim({ eye, target, roll, fov, near, far }) {
    const camera = this.#camera;
    const [x, y, z] = target.map((to, i) => to - eye[i]);
    this.#angles.set(-Math.atan2(y, Math.hypot(x, z)), Math.atan2(x, z), roll);
    camera.position.fromArray(eye);
    camera.quaternion.setFromEuler(this.#angles).multiply(HALF_TURN);
    const viewY = Math.atan((fov * Math.PI) / 180) / camera.aspect;
    Object.assign(camera, { fov: (2 * Math.atan(viewY) * 180) / Math.PI, near, far });
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    this.#view.viewY = viewY;
    this.#view.toLight.copy(LIGHT).applyQuaternion(camera.quaternion);
  }

  #updatePlace(place) {
    const old = this.#place;
    if (old && old.key !== place?.key) {
      this.#scene.remove(old.figure.group);
      old.figure.dispose();
      this.#place = null;
    }
    if (!place) return;
    if (!this.#place) {
      const figure = this.#kitOf(place)?.place();
      if (!figure) return;
      this.#place = { key: place.key, model: place.model, figure };
      this.#scene.add(figure.group);
    }
    this.#place.figure.update(place, this.#view);
  }

  #updateActors(characters) {
    const gone = new Set(this.#actors.keys());
    for (const character of characters) {
      let actor = this.#actors.get(character.key);
      if (actor && actor.model !== character.model) actor = this.#leave(character.key); // it has become another one
      actor ??= this.#enter(character);
      if (!actor) continue;
      gone.delete(character.key);
      actor.figure.update(character, this.#view);
      actor.sprites.update(character, this.#view);
    }
    for (const key of gone) this.#leave(key);
  }

  #enter(character) {
    const figure = this.#kitOf(character)?.figure();
    if (!figure) return null;
    const actor = { model: character.model, figure, sprites: new Sprites(this.#sprites) };
    this.#actors.set(character.key, actor);
    this.#scene.add(figure.group, actor.sprites.group);
    return actor;
  }

  #leave(key) {
    const { figure, sprites } = this.#actors.get(key);
    this.#actors.delete(key);
    this.#scene.remove(figure.group, sprites.group);
    figure.dispose();
    sprites.dispose();
  }

  /** The drawing of a model file, made at its first use. Null while files are on their way, and for a bad file. */
  #kitOf({ model, inks = null, paints = null }) {
    if (this.#kits.has(model)) return this.#kits.get(model);
    if (![model, inks, paints].every(isThere)) {
      this.#waits = true;
      return null;
    }
    if (!model?.data) return null;
    let kit = null;
    try {
      kit = new ModelKit(model.data, { inks: inks?.data, paints: paints?.data, path: model.path });
    } catch (error) {
      console.warn(`${model.path} can't be drawn: ${error.message}`);
    }
    this.#kits.set(model, kit);
    return kit;
  }

  /**
   * Gets models ready ahead of time, a little per call, so that they don't hold up the frame they
   * first show in. `handles` may be all files of a scene: outlines and paints go with the model
   * beside them, and so do the faces among `pictures`. True once everything is done.
   */
  warm(handles, pictures = []) {
    if (this.lost) return false;
    const end = performance.now() + WARM_TIME;
    for (const about of [COMMON, ...handles]) {
      if (this.#warm.get(about) === null || (about !== COMMON && !isModel(about))) continue;
      if (!this.#warm.has(about)) this.#warm.set(about, this.#prepare(about, handles, pictures));
      const work = this.#warm.get(about);
      for (;;) {
        const { done, value: mustWait } = work.next();
        if (done) break;
        if (mustWait || performance.now() > end) return false;
      }
      this.#warm.set(about, null);
      if (performance.now() > end) return false;
    }
    return true;
  }

  /** Portions of work. They yield true when only time helps: a picture is loading or the driver is compiling. */
  #prepare(about, handles, pictures) {
    return about === COMMON ? this.#prepareCommon() : this.#prepareModel(about, handles, pictures);
  }

  *#prepareCommon() {
    this.#sprites.load();
    while (!this.#sprites.ready) yield true;
    yield* this.#send(this.#sprites.textures);
    yield* this.#try(this.#sprites.samples);
    yield* this.#try(this.#filters.samples);
  }

  *#prepareModel(model, handles, pictures) {
    const beside = (kind) => handles.find(({ path }) => path === model.path.replace(/rp2$/, kind)) ?? null;
    const files = { model, inks: beside('ink'), paints: beside('pnt') };
    while (!isThere(files.inks) || !isThere(files.paints)) yield true;
    const kit = this.#kitOf(files);
    if (!kit) return;
    yield false;
    for (const path of pictures) if (folderOf(path) === folderOf(model.path)) kit.picture(path);
    while (!kit.ready) yield true;
    yield* this.#send(kit.textures);
    // It stays, because three.js drops a shader as soon as nothing uses it.
    const figure = this.#samples.get(model) ?? (model.data.worlds.length ? kit.place() : kit.figure());
    this.#samples.set(model, figure);
    yield* this.#try(figure.group);
  }

  *#send(textures) {
    for (const texture of textures) {
      this.#renderer.initTexture(texture);
      yield false;
    }
  }

  *#try(group) {
    let compiled = false;
    this.#renderer.compileAsync(group, this.#camera).then(() => { compiled = true; });
    while (!compiled) yield true;
    // Only drawing brings the vertices to the graphics card.
    group.traverse((object) => { object.frustumCulled = false; });
    this.#renderer.setRenderTarget(this.#tiny);
    this.#renderer.render(group, this.#camera);
  }

  /** Frees what was made for these files, or for all. */
  forget(handles = [...this.#warm.keys(), ...this.#kits.keys()]) {
    for (const model of handles) {
      const kit = this.#kits.get(model);
      this.#warm.delete(model);
      this.#kits.delete(model);
      if (!kit) continue;
      this.#samples.get(model)?.dispose();
      this.#samples.delete(model);
      if (this.#place?.model === model) this.#updatePlace(null);
      for (const [key, actor] of this.#actors) if (actor.model === model) this.#leave(key);
      kit.dispose();
    }
  }

  dispose() {
    this.forget();
    this.#sprites.dispose();
    this.#filters.dispose();
    this.#tiny.dispose();
    this.#renderer.dispose();
  }
}
