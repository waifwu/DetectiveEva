// Characters, props and effects: what they play, where they stand and what hangs on them.
// The drawing reads their plain data. Addresses are the original's, SLPM_665.74.

import { Skeleton, copyPose, countFrames, createPose } from '../formats/animation.mjs';
import { sampleCurve } from '../formats/curves.mjs';
import { HIT, Solids, castRay, fall, settle } from '../formats/hits.mjs';
import { startParticles, stepParticles } from '../formats/particles.mjs';
import { ClipPlayer, SequencePlayer } from '../formats/sequence.mjs';
import { twoDigits } from './digits.mjs';
import {
  compose, createMatrix, degreesOf, frameMatrix, layoutOf, mixTurns, multiplyTurns, transform, turnFromDegrees, turnOf,
} from './matrix.mjs';

export const DEFAULT_CLIP = 1;
const RETURN = 6; // frames of mixing on the way back to it (0x2e0450)

/** Effects that clips and places make use this clip set (0x2fdf40). */
export const EFFECT_SET = 1;
/** The dust of a hard landing (0x30c190). */
export const LANDING_EFFECT = 436;
const LANDING = { speed: 3, age: 60, size: 60 }; // m/s, frames, and the radius that gives scale 1

/** Units in a frame. Less is standing still (0x2f9b10). */
export const MOVES = 0.1;

const PIN = 303; // a bowling pin with a face
const PENPEN = 219; // the one animal that counts as a person (0x313760)
const FEET = [800, 801, 802, 803];
const STAND = 2; // above the ground
const TURN_DONE = Math.PI / 180;
const TRAILS = 4;
const MOST = 1000; // ghosts, or points of a ribbon. No script comes near

/** How characters behave that the table doesn't tell about. */
const ORDINARY = { weight: 1, shadow: false, carries: false, flying: false, turnSpeed: Math.PI / 18 };

const KINDS = [null, 'simple', 'effect', 'object', 'person', 'person', 'person'];

/** The classes of the program by number (0x2f6ed0). From 3 on they stand on the ground, from 4 on they breathe. */
export function typeOf(n, simple = false) {
  if (simple || n >= 499) return 1;
  if (n >= 338) return 2;
  if (n === PIN || (n >= 113 && n < PENPEN)) return 6;
  if (n >= 220) return 3;
  return n >= 10 && n !== PENPEN ? 5 : 4;
}

/** The picture on a bowling pin. Without a number it is the plain one (0x30ea00). */
export const faceOf = (number = 11) => `chr/303/mod/pin${twoDigits(number)}.png`;

/** The particle files that the notes of a frame name: `particle=26,37`. */
export const particlesOf = ({ particle }) => (particle ? particle.split(',').map(Number).filter(Number.isInteger) : []);

/** The files that a character needs before it can stand there. Null for those its class never asks for. */
export function filesOf(assets, n, set, type) {
  const solid = type >= 3;
  return {
    model: assets.model(n),
    inks: type === 2 ? null : assets.inks(n),
    paints: type === 2 ? null : assets.paints(n),
    hits: solid ? assets.hits(n) : null,
    traits: solid ? assets.traits() : null,
    sequence: set > 0 ? assets.sequence(n, set) : null,
  };
}

const copyOf = (pose) => copyPose(pose, createPose(pose.positions.length / 3, pose.scales !== null));

/** One old picture of a character. `pose` works as in `Character`. */
class Ghost {
  poses = new Map();
  position = [0, 0, 0];
  turn = [0, 0, 0, 1];
  scale = [1, 1, 1];
  color = [1, 1, 1, 1];
  shown = false;
  #from = [0, 0, 0];

  pose(name) {
    return this.poses.get(name) ?? null;
  }

  take(character, names) {
    for (const name of names) {
      const pose = character.pose(name);
      const own = this.poses.get(name);
      if (pose) this.poses.set(name, own && own.scales !== null === (pose.scales !== null) ? copyPose(pose, own) : copyOf(pose));
    }
    this.#from = [...character.position];
    this.turn = [...character.turn];
    this.shown = true;
  }

  push(way) {
    for (let i = 0; i < 3; i += 1) this.position[i] = this.#from[i] + way[i];
  }
}

/** `<chrslave>`: copies of a character's last poses in flat colours (0x292050, 0x2924e0). */
class Ghosts {
  #slots;
  #every;
  #time = 0;
  #next = 0; // the oldest, which is taken next
  #look = { shift: 0, colors: [[1, 1, 1, 1], [1, 1, 1, 1]], scales: [[1, 1, 1], [1, 1, 1]] }; // of the newest, of the oldest

  list = [];
  making = false;

  constructor({ count, every, blend }) {
    this.blend = blend;
    this.#every = Math.max(every, 1);
    this.#slots = Array.from({ length: Math.min(count, MOST) }, () => new Ghost());
  }

  get look() { return this.#look; }

  set look(given) {
    for (const key of Object.keys(this.#look)) if (given[key] !== undefined) this.#look[key] = given[key];
  }

  /** `ahead` is the way the camera looks, or null. */
  update(dt, character, names, ahead) {
    this.#time += dt;
    if (this.#time >= this.#every) {
      this.#time = 0;
      const oldest = this.#slots[this.#next];
      if (this.making) oldest.take(character, names);
      else oldest.shown = false;
      this.#next = (this.#next + 1) % this.#slots.length;
      this.#line();
    }
    // Away from the camera, so that the real one is in front.
    const way = ahead ? ahead.map((part) => part * this.#look.shift) : [0, 0, 0];
    for (const ghost of this.list) ghost.push(way);
  }

  #line() {
    const { colors, scales } = this.#look;
    const count = this.#slots.length;
    this.list = [];
    for (let i = 0; i < count; i += 1) {
      const ghost = this.#slots[(this.#next + i) % count];
      if (!ghost.shown) continue;
      const fresh = count > 1 ? i / (count - 1) : 1;
      ghost.color = colors[0].map((newest, k) => colors[1][k] + (newest - colors[1][k]) * fresh);
      ghost.scale = scales[0].map((newest, k) => scales[1][k] + (newest - scales[1][k]) * fresh);
      this.list.push(ghost);
    }
  }
}

/**
 * `<chrtrail>`: the ribbon that two nodes leave behind (0x294780). It has a fixed number of pairs of
 * points and fades towards the oldest. Pairs from while it is off can't be seen, and the ribbon fades out
 * towards them. It is off until a clip switches it on (0x295150), and its first pair doesn't show either.
 */
export class Trail {
  #tags;
  #started = false;
  #fresh = true;

  on = false;

  constructor({ count, tags, blend, color }) {
    this.count = Math.min(count, MOST) + 1;
    this.points = new Float32Array(this.count * 6);
    this.shown = new Uint8Array(this.count); // for each pair, 1 if it can be seen
    this.blend = blend;
    this.color = [...color];
    this.#tags = tags;
  }

  /** Where one of its two sides is now, 0 or 1, or null. */
  side(out, character, n) { return character.nodePosition(out, this.#tags[n]); }

  /** Slow motion doesn't slow it down (0x295320). */
  update(character) {
    if (!this.side(spot, character, 0)) return;
    const { points } = this;
    points.copyWithin(0, 6);
    points.set(spot, points.length - 6);
    this.side(spot, character, 1);
    points.set(spot, points.length - 3);
    this.shown.copyWithin(0, 1);
    this.shown[this.count - 1] = Number(this.on && !this.#fresh);
    if (this.on) this.#fresh = false;
    if (this.#started) return;
    this.#started = true;
    for (let i = 0; i < points.length - 6; i += 1) points[i] = points[points.length - 6 + (i % 6)];
  }
}

const base = createMatrix();
const matrix = createMatrix();
const spot = [0, 0, 0];
const number = new Float32Array(1);
const goal = [0, 0, 0, 1];
const back = [0, 0, 0, 1];
const DOWN = [0, -1, 0];

/** Those of x, y and z that are given, else the present ones. */
const fill = (given, present) => ['x', 'y', 'z'].map((axis, i) => given[axis] ?? present[i]);
const mean = ([x, y, z]) => (x + y + z) / 3;

export class Character {
  #once;
  #clips = new Map(); // slot -> the handles of its files
  #fresh = true; // the first clip a script asks for always cuts in
  #turning = null; // the angle it turns to
  #stood = null;
  #aloft = false;
  #body = { y: 0, speed: 0, falling: false };
  #slides = new Map();
  #prop = null;
  #ribbons = new Array(TRAILS).fill(null);
  #shaded = true;
  #slaves;

  // What there is to draw, beside `pose()` and the files.
  visible = true;
  hidden = new Set(); // numbers of meshes
  vanished = false; // all of them, but not its ghosts
  edge = 1; // how thick the outline is, times what its file says
  materials = new Map(); // mesh -> `{ color, alpha }` of a curve, each may be null
  textures = new Map(); // node -> frame of its moving picture
  face = null; // path of the picture on a bowling pin
  feet = null; // `{ x, z, height }` of each, for the shadows
  floor = 0;
  trails = [];
  ghosts = null;
  emitters = [];

  /** To be taken out of the world. */
  gone = false;
  height = 0;
  radius = 0;

  // What the classes of the fights reach into, beside the methods they override (engine/battle).
  world;
  type; // see `typeOf`
  files;
  layout = null;
  skeleton = new Skeleton([]);
  player = null; // plays its clips, once it has all files
  requests = []; // clips asked for that still wait for their files
  link = null; // the node of the place it hangs on
  collides = { map: true, move: true, height: true };
  hull = null; // the shapes that others bump into
  hullAt = null;
  sources = []; // emitters, also those whose files are on the way
  awaits = 'clip'; // what a script may wait for, 'clip' or 'turn'
  age = 0;

  /** `once`: an effect that goes away when its clip is over. */
  constructor(world, { key, n, id = -1, set = 0, simple = false, once = false, slaves = null }) {
    this.world = world;
    this.type = typeOf(n, simple);
    this.#once = once;
    this.#slaves = slaves;
    this.key = key;
    this.n = n;
    this.id = id;
    this.kind = KINDS[this.type];
    this.face = n === PIN ? faceOf() : null;
    this.files = filesOf(world.assets, n, set, this.type);
    this.set = set;
    // A class of its own first needs its fields. Then who makes it calls this.
    if (new.target === Character) this.catchUp();
  }

  get model() { return this.files.model; }

  get inks() { return this.files.inks; }

  get paints() { return this.files.paints; }

  get position() { return this.skeleton.position; }

  get turn() { return this.skeleton.rotation; }

  get scale() { return this.skeleton.scale; }

  /** The pose of the model part of that name, or null if it is as in the model file. */
  pose(name) {
    return this.skeleton.movedPose(name);
  }

  /** The effect that its clip has made last. */
  get prop() { return this.#prop; }

  /** True while files are on their way that it needs to stand there. */
  get loading() {
    return Object.values(this.files).some((handle) => handle && !handle.ready) || (this.isPerson && !this.isHere(DEFAULT_CLIP));
  }

  /** What `chranm wait` or `chrdir` waits for, whichever came last. An endless clip counts as over. */
  get busy() {
    if (this.gone) return false;
    if (this.awaits === 'turn') return this.#turning !== null;
    return this.requests.length > 0 || !(this.player?.done ?? true);
  }

  /** Whether the water of a place takes notice (0x302f70). */
  get wades() { return this.isSolid && this.collides.height; }

  /** What bumps into others and into walls, or null. */
  get solids() { return this.player && this.collides.move ? this.hull : null; }

  get mindsWalls() { return this.collides.map; }

  /** Nothing moves it: it has no weight (0x30af40). */
  get fixed() { return !(this.traits.weight > 0); }

  /** Whether it goes through that one (0x2dfed0), and whether it doesn't mind a wall just now (0x2dfee0). */
  touchesCharacter() { return false; }

  touchesWall() { return false; }

  get airborne() { return this.traits.flying || this.#aloft; }

  get #feelsGround() { return this.isSolid && this.collides.height && this.player !== null; }

  get isPerson() { return this.type >= 4; }

  get isSolid() { return this.type >= 3; }

  get traits() { return this.files.traits?.data?.get(this.n) ?? ORDINARY; }

  // Commands. Lengths in units, angles in degrees, sizes and speeds in percent, times in frames.
  // They give false where the original drops the command.

  move(place) {
    this.skeleton.position = fill(place, this.position);
    this.#stood = null;
    return true;
  }

  rotate(angles) {
    const { x, y, z } = degreesOf(this.turn);
    this.skeleton.rotation = turnFromDegrees([0, 0, 0, 1], angles.x ?? x, angles.y ?? y, angles.z ?? z);
    return true;
  }

  /** The outline is set against the size, so that it stays as wide on the screen (0x2f4d50). */
  resize(percent) {
    const before = this.scale;
    this.skeleton.scale = fill(percent, before.map((part) => part * 100)).map((part) => part / 100);
    this.edge = mean(before) / (mean(this.scale) || 1);
    return true;
  }

  /** `{ angle }`, or `{ x, y, z }` to face a point (0x339170, 0x338a90). */
  turnTo({ angle, ...point }) {
    if (!this.isPerson) return false;
    this.awaits = 'turn';
    const [x, , z] = fill(point, this.position);
    const facing = Math.atan2(this.position[0] - x, this.position[2] - z); // along -z
    this.#turning = angle ?? (facing * 180) / Math.PI;
    return true;
  }

  play({ n = -1, blend = 0, speed = 100, start = 0, end = 0, loop = false, direct = false }) {
    this.awaits = 'clip';
    direct ||= this.#fresh;
    this.#fresh = false;
    if (n >= 0) {
      this.enqueue({ slot: n, blend, speed: speed / 100, start, end, loops: loop ? -1 : 0, direct });
      return this.isPerson || !this.clipFiles(n).clip.missing;
    }
    if (direct && !this.isPerson) this.dropClips();
    return true;
  }

  dropClips() {
    this.requests = [];
    this.player?.clear();
  }

  /**
   * Puts a clip in the queue as clip events do: `speed` 1 is normal and `loops` -1 is endless.
   * `from`, 0 to 1, starts it at that part of its length.
   */
  enqueue(request) {
    this.requests.push(request);
    this.catchUp();
  }

  /** Turned as another one is. */
  turnLike(turn) {
    this.skeleton.rotation = [...turn];
  }

  collide(part, on) {
    if (!this.isSolid || !(part in this.collides)) return false;
    this.collides[part] = on;
    return true;
  }

  /** `skin` counts the meshes, `tag` is the number of a node. Without both it is all of the model. */
  show({ skin, tag, on }) {
    this.catchUp();
    if (skin === undefined && tag === undefined) {
      this.visible = on;
      return true;
    }
    return this.#showMesh(skin === undefined ? this.#meshAt(tag) : this.#meshNumber(skin), on);
  }

  shadow(on) {
    this.#shaded = on;
    return true;
  }

  thicken(scale) {
    this.edge *= scale;
    return true;
  }

  /** Only a bowling pin has one (0x30f5a0). */
  setFace(id) {
    if (this.n !== PIN || !(id >= 1)) return false;
    this.face = faceOf(id);
    return true;
  }

  /** `colors` and `scales`: for the newest copy and for the oldest. `make` starts and stops it. */
  ghost({ make, ...look }) {
    if (!this.#slaves) return false;
    this.ghosts ??= new Ghosts(this.#slaves);
    this.ghosts.look = look;
    if (make !== undefined) this.ghosts.making = make;
    return true;
  }

  /** A ribbon between the nodes `tags`. `count` is how many steps it goes back. */
  trail({ id = 0, count, tags, blend = 'blend', color = [1, 1, 1, 1] }) {
    this.catchUp();
    if (!(id >= 0 && id < TRAILS) || !(count >= 1) || !tags.every((tag) => this.layout?.nodes.has(tag))) return false;
    this.#ribbons[id] = new Trail({ count, tags, blend, color });
    this.trails = this.#ribbons.filter(Boolean);
    return true;
  }

  /**
   * From now on the present position counts from a node of the place (0x2ea470). There is no way back.
   * What a person plays ends, and its default clip doesn't come back by itself (0x2e03c0).
   */
  linkTo({ part, tag }) {
    if (!part || !(tag >= 1)) return false;
    if (this.isPerson && !this.link) this.dropClips();
    this.link = { part, tag, way: [...this.position] };
    return true;
  }

  /** Another clip set, for a character that is made a second time. Its first clip starts without a blend. */
  change(set) {
    this.set = set;
    this.files.sequence = this.world.assets.sequence(this.n, set);
    this.#clips.clear();
    this.requests = [];
    this.player = null;
    this.catchUp();
  }

  /** It turns into character `n` where it stands. Like a new one it waits for its files, and what it did ends. */
  become(n) {
    this.n = n;
    this.files = filesOf(this.world.assets, n, this.set, this.type);
    this.#clips.clear();
    this.requests = [];
    this.player = null;
    this.emitters = this.emitters.filter((emitter) => !this.sources.some((source) => source.emitter === emitter));
    this.sources = [];
    this.layout = null;
    this.hidden.clear();
    this.materials.clear();
    this.textures.clear();
    this.#slides.clear();
    [this.height, this.radius] = [0, 0];
    this.catchUp();
  }

  // Where things are

  /** The world matrix of the node with this HAnim id in its present pose. Null if there is none. */
  nodeMatrix(out, id) {
    const node = this.layout?.nodes.get(id);
    return node ? frameMatrix(out, this.layout, node.part, node.frame, this, this.base()) : null;
  }

  nodePosition(out, id) {
    if (!this.nodeMatrix(matrix, id)) return null;
    for (let i = 0; i < 3; i += 1) out[i] = matrix[12 + i];
    return out;
  }

  /** How far below a point someone could stand on it, or null (0x2f9b10). */
  carry(from) {
    if (!this.traits.carries || !this.files.hits?.data) return null;
    return castRay(this.files.hits.data, from, DOWN, HIT.wall, this.frames);
  }

  /** Where it stood in the last frame, x and z. Its solids are still there when a frame begins. */
  get stood() { return this.#stood ?? [this.position[0], this.position[2]]; }

  get moves() { return Math.hypot(this.position[0] - this.stood[0], this.position[2] - this.stood[1]) > MOVES; }

  stay() {
    this.#stood = [this.position[0], this.position[2]];
  }

  placeSolids() {
    this.hull.place(this.frames);
    this.hull.move(this.stood[0] - this.position[0], this.stood[1] - this.position[2]);
    this.hullAt = this.stood;
  }

  /** With its solids. */
  goTo(x, z) {
    this.hull.move(x - this.hullAt[0], z - this.hullAt[1]);
    this.hullAt = [x, z];
    this.skeleton.position = [x, this.position[1], z];
  }

  frames = (id) => this.nodeMatrix(matrix, id);

  base() {
    return compose(base, this.position, this.turn, this.scale);
  }

  // The steps of one frame, in the order the world calls them

  /** Clips and what they call for (order 5000). */
  animate(dt) {
    this.age += dt;
    this.catchUp();
    for (const [node, slide] of this.#slides) {
      this.textures.set(node, Math.min(this.textures.get(node) + dt, slide));
    }
    if (!this.player) return;
    this.player.update(dt);
    this.#color();
  }

  /** Turning, and what to do when no clip is left (order 5100, 0x2ddd70). */
  think(dt) {
    if (this.#turning !== null) this.#turnOn(dt);
    if (!this.player || this.player.current || this.requests.length) return;
    if (this.#once) this.gone = true;
    else if (this.isPerson && !this.link) this.player.add({ slot: DEFAULT_CLIP, loops: -1, blend: RETURN });
  }

  followLink() {
    if (!this.link || !this.world.place?.nodePosition(spot, this.link.tag, this.link.part)) return;
    this.skeleton.position = this.link.way.map((part, i) => part + spot[i]);
    this.#stood = null;
  }

  /** Order 6000. */
  drop(dt) {
    if (!this.#feelsGround) return;
    this.#body.y = this.position[1];
    fall(this.#body, dt);
    this.skeleton.position = [this.position[0], this.#body.y, this.position[2]];
  }

  /** Order 6300. */
  stand() {
    if (!this.#feelsGround) return;
    const { flying } = this.traits;
    const body = this.#body;
    const ground = this.world.groundUnder(this, body.y);
    this.floor = ground + STAND;
    if (flying) {
      body.y = Math.max(body.y, this.floor);
    } else {
      const landing = settle(body, ground);
      this.#aloft = body.falling;
      if (this.fixed) body.falling = false;
      if (landing > LANDING.speed && this.age >= LANDING.age) this.raiseDust(body.y);
    }
    this.skeleton.position = [this.position[0], body.y, this.position[2]];
  }

  /** What hangs on the character, once it is where it will be drawn (order 7100 and up). */
  finish(dt) {
    if (!this.layout) return;
    this.#emit(dt);
    for (const trail of this.trails) trail.update(this);
    this.ghosts?.update(dt, this, this.layout.parts.map(({ name }) => name), this.world.ahead);
    this.#castShadow();
  }

  // Files

  /** Goes on with whatever had to wait for files. The first time that everything is there it calls `setUp`. */
  catchUp() {
    if (this.gone) return;
    if (!this.player) {
      if (this.loading) return;
      if (!this.#build()) return;
      this.setUp();
    }
    while (this.requests.length && this.isHere(this.requests[0].slot)) this.startClip(this.requests.shift());
  }

  /** Without its model, or without its line in the table, a character goes at once (0x2f6ed0). */
  #build() {
    const { model, traits } = this.files;
    if (model.missing || (this.isSolid && traits.data && !traits.data.has(this.n))) {
      this.gone = true;
      return false;
    }
    if (!this.layout) {
      this.layout = layoutOf(model.data);
      const { position, rotation, scale } = this.skeleton;
      this.skeleton = Object.assign(new Skeleton(this.layout.parts), { position, rotation, scale });
      this.#hangEmitters();
      this.#measure();
    }
    this.player = this.createPlayer(new SequencePlayer(this.files.sequence?.data ?? [], (event, frame) => this.heed(event, frame)));
    return true;
  }

  createPlayer(sequence) {
    return new ClipPlayer({
      length: (slot) => this.lengthOf(slot),
      begin: (slot, blend) => this.skeleton.begin(this.clipFiles(slot).clip.data, blend),
      show: (frame, mode) => this.skeleton.show(frame, mode),
      // Only the classes from 3 on carry on while a clip is mixed in (0x30af40).
      glide: (frames) => this.isSolid && this.skeleton.glide(frames),
      sequence,
    });
  }

  setUp() {
    if (this.isPerson) this.player.add({ slot: DEFAULT_CLIP, loops: -1 });
  }

  /** The number of the file that a slot plays. */
  fileOf(slot) {
    return slot;
  }

  clipFiles(slot) {
    if (!this.#clips.has(slot)) {
      const { assets } = this.world;
      const file = this.fileOf(slot);
      this.#clips.set(slot, this.set > 0 && file > 0
        ? { clip: assets.clip(this.n, this.set, file), curves: assets.curves(this.n, this.set, file) }
        : { clip: NOTHING, curves: NOTHING });
    }
    return this.#clips.get(slot);
  }

  lengthOf(slot) {
    return countFrames(this.clipFiles(slot).clip.data ?? []);
  }

  isHere(slot) {
    const { clip, curves } = this.clipFiles(slot);
    return clip.ready && curves.ready;
  }

  startClip({ direct, from, ...clip }) {
    if (from !== undefined) Object.assign(clip, { start: from * this.lengthOf(clip.slot), restart: 0 });
    // One that is missing still ends what it would have ended. Persons then go back to their default clip.
    this.player.request(clip, { direct, fighter: this.isPerson });
  }

  /** Clip events (0x2f4e10). `frame` is where the event stands in the clip. */
  heed(event) {
    this.#events[event.type]?.(event);
  }

  #events = {
    show: ({ node }) => this.#showMesh(this.#meshAt(node), true),
    hide: ({ node }) => this.#showMesh(this.#meshAt(node), false),
    particles: ({ id, on }) => {
      for (const source of this.sources) if (source.id === id) source.on = on !== 0;
    },
    nodeParticles: ({ node, on }) => {
      for (const source of this.sources) if (source.node === node) source.on = on !== 0;
    },
    prop: ({ id, on }) => {
      this.#prop = this.world.makeEffect(id, { once: on !== 0, owner: this });
    },
    propPosition: ({ node, x, y, z }) => {
      if (!this.#prop) return;
      const place = [x, y, z];
      if (node >= 0 && this.nodeMatrix(matrix, node)) transform(place, matrix, x, y, z);
      this.#prop.move({ x: place[0], y: place[1], z: place[2] });
    },
    propRotation: ({ node, x, y, z }) => {
      if (!this.#prop) return;
      const turn = turnFromDegrees([0, 0, 0, 1], x, y, z);
      if (node >= 0 && this.nodeMatrix(matrix, node)) multiplyTurns(turn, turnOf(goal, matrix), turn);
      this.#prop.turnLike(turn);
    },
    propClip: ({ slot, speed, blend, loops }) => this.#prop?.enqueue({ slot, speed, blend, loops }),
    sound: ({ id, volume }) => this.world.audio?.effect?.({ n: id, volume }),
    ghosts: ({ on }) => {
      if (this.ghosts) this.ghosts.making = on !== 0;
    },
    trail: ({ index, on }) => {
      if (this.#ribbons[index]) this.#ribbons[index].on = on !== 0;
    },
    moveTexture: ({ node, from, to }) => {
      this.textures.set(node, from);
      this.#slides.set(node, to);
    },
  };

  // Meshes

  #showMesh(mesh, on) {
    if (mesh < 0) return false;
    if (on) this.hidden.delete(mesh);
    else this.hidden.add(mesh);
    return true;
  }

  /** The program has the meshes of each part in a list that starts with the last (0x186b68, 0x2a4f10). */
  #meshNumber(skin) {
    let first = 0;
    for (let part = 0; part < (this.layout?.parts.length ?? 0); part += 1) {
      const count = this.layout.meshes.filter((mesh) => mesh.part === part).length;
      if (skin >= first && skin < first + count) return first + count - 1 - (skin - first);
      first += count;
    }
    return -1;
  }

  /** The last mesh at that node, in the first part that has one there (0x2a4e70). */
  #meshAt(node) {
    const meshes = this.layout?.meshes ?? [];
    let found = -1;
    for (let i = 0; i < meshes.length; i += 1) {
      if (meshes[i].node === node && (found < 0 || meshes[found].part === meshes[i].part)) found = i;
    }
    return found;
  }

  /** The curves beside a clip follow its time. Their last colours stay when it is over (0x2f6670). */
  #color() {
    const { current, time } = this.player;
    const curves = current && this.clipFiles(current.slot).curves.data;
    if (!curves) return;
    for (const track of curves.tracks) {
      if (track.channel === 'hitSize') this.sizeShape(track.target, sampleCurve(track, time, curves.duration, number)[0]);
      if (track.channel !== 'color' && track.channel !== 'alpha') continue;
      if (!this.materials.has(track.target)) this.materials.set(track.target, { color: null, alpha: null });
      const look = this.materials.get(track.target);
      if (track.channel === 'color') look.color = sampleCurve(track, time, curves.duration, look.color ?? [1, 1, 1]);
      else [look.alpha] = sampleCurve(track, time, curves.duration, number);
    }
  }

  /** Of a shape by which it strikes. Only effects of a fight have such curves. */
  sizeShape() {}

  // Moving

  #turnOn(dt) {
    turnFromDegrees(goal, 0, this.#turning, 0);
    const [x, y, z, w] = this.turn;
    multiplyTurns(back, goal, [-x, -y, -z, w]);
    const left = 2 * Math.acos(Math.min(Math.abs(back[3]), 1));
    if (left <= TURN_DONE) {
      this.#turning = null;
      return;
    }
    this.skeleton.rotation = mixTurns([0, 0, 0, 1], this.turn, goal, Math.min((this.traits.turnSpeed * dt) / left, 1));
  }

  /** The size of the shapes that others bump into, in the pose of the file (0x30b1d0). */
  #measure() {
    const hits = this.files.hits?.data;
    if (!hits) return;
    this.hull = new Solids(hits, HIT.wall);
    const grow = (x, y, z, more) => {
      this.height = Math.max(this.height, y + more);
      this.radius = Math.max(this.radius, Math.hypot(x, z) + more);
    };
    for (const { bone, mask, shapes } of hits.nodes) {
      const node = this.layout.nodes.get(bone);
      if (!node || !(mask & HIT.wall)) continue;
      frameMatrix(matrix, this.layout, node.part, node.frame, this, null);
      for (const { box, center: [x, y, z], half, radius } of shapes) {
        if (!box) grow(...transform(spot, matrix, x, y, z), radius);
        for (let corner = 0; box && corner < 8; corner += 1) {
          const [sx, sy, sz] = [1, 2, 4].map((bit, i) => (corner & bit ? half[i] : -half[i]));
          grow(...transform(spot, matrix, x + sx, y + sy, z + sz), 0);
        }
      }
    }
  }

  raiseDust(y) {
    const dust = this.radius > 0 && this.world.makeEffect(LANDING_EFFECT, { once: true });
    if (!dust) return;
    dust.move({ x: this.position[0], y, z: this.position[2] });
    dust.turnLike(this.turn);
    dust.skeleton.scale = Array(3).fill(this.radius / LANDING.size);
    dust.enqueue({ slot: 1 });
  }

  // What hangs on it

  /** They stay off until a clip switches them on (0x2f6c00). */
  #hangEmitters() {
    this.layout.parts.forEach(({ notes, boneOf }, part) => notes.forEach((note, frame) => {
      for (const id of particlesOf(note)) {
        const bones = this.model.data.clumps[part].bones;
        this.sources.push({
          id, node: bones[boneOf[frame]]?.id ?? -1, part, frame, file: this.world.assets.particles(id), on: false, emitter: null,
        });
      }
    }));
  }

  #emit(dt) {
    const { draw } = this.world;
    for (const source of this.sources) {
      const { file, part, frame, on } = source;
      if (!source.emitter) {
        if (!file.data) continue;
        source.emitter = { kind: file.data, state: startParticles(draw), matrix: createMatrix() };
        this.emitters.push(source.emitter);
      }
      const { kind, state, matrix: at } = source.emitter;
      frameMatrix(at, this.layout, part, frame, this, this.base());
      stepParticles(kind, state, { frames: dt, emitting: on, matrix: at, random: draw });
    }
  }

  #castShadow() {
    if (!this.#shaded || !this.traits.shadow) {
      this.feet = null;
      return;
    }
    this.feet ??= FEET.filter((id) => this.layout.nodes.has(id)).map(() => ({ x: 0, z: 0, height: 0 }));
    let foot = 0;
    for (const id of FEET) {
      if (!this.nodePosition(spot, id)) continue;
      const blob = this.feet[foot];
      blob.x = spot[0];
      blob.height = spot[1] - this.floor;
      blob.z = spot[2];
      foot += 1;
    }
  }
}

/** Stands for the clips of a character without a clip set. */
const NOTHING = { ready: true, missing: true, data: null };
