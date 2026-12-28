// The world of a cutscene: a place, its camera, the characters and the filters over the picture.
// Plain data for the page to draw. The order of the steps in a frame is the original's (0x26b5d0).

import { meet } from '../formats/hits.mjs';
import { sharedRandom } from '../formats/particles.mjs';
import { Assets } from './assets.mjs';
import { Camera } from './camera.mjs';
import { Character, EFFECT_SET, MOVES } from './figure.mjs';
import { Place } from './place.mjs';

const MOST_FOCUS = 1.99; // 0x284450
const MOST_SPEED = 100; // our own limit. Scripts only slow things down

/** What `<filteranm>` can move (0x2853b0): the filter and its value. */
const MOVABLE = {
  blur_color: ['blur', 'color'],
  blur_alpha: ['blur', 'alpha'],
  focus_xshift: ['focus', 'x'],
  focus_yshift: ['focus', 'y'],
  focus_color: ['focus', 'color'],
  focus_alpha: ['focus', 'alpha'],
};
const FOCUS = { x: 1.5, y: 1.5, multiple: 1, add: false };

const soft = (u) => u * u * (3 - 2 * u);
const clamp = (value, most = 1) => Math.min(Math.max(value, 0), most);

const TURN = Math.PI / 36;
const TRIES = 20;
const ASIDE = { step: 3, most: 10 };
const RING = { step: 5, turn: 0.2268928, tries: 27, most: 1e4 };

/** `way` is free and one `step` less isn't: goes back to somewhere near the edge, halving the steps. */
function closeIn(free, way, step) {
  let isFree = true;
  for (;;) {
    if (isFree) way -= step;
    step /= 2;
    if (step < (isFree ? 1 : 0.1)) return;
    way += step;
    isFree = free(way);
  }
}

/** One frame of a character's way, past the others and past walls (0x2f9b10). */
export class Step {
  #character;
  #from;
  #way = [0, 0];
  #length = 0;
  #turn = 0;
  #moves = false;

  constructor(character) {
    this.#character = character;
    this.#from = character.stood;
    character.goTo(character.position[0], character.position[2]);
  }

  /** False if there is no end to it: then the ground has to wait for the next frame. */
  passOthers(solid, random) {
    for (let tries = 0; tries < TRIES; tries += 1) if (this.#pass(solid, random)) return true;
    return false;
  }

  /** Goes round the ones in the way. If it can't, or stands still, it goes away from those that it touches. */
  #pass(solid, random) {
    const character = this.#character;
    const [x, z] = this.#from;
    this.#way = [character.position[0] - x, character.position[2] - z];
    this.#length = Math.hypot(...this.#way);
    this.#moves = this.#length > MOVES;
    let [awayX, awayZ] = [0, 0];
    for (const other of solid) {
      if (other === character || (!this.#moves && other.moves)) continue;
      const touch = character.solids.touch(other.solids);
      if (!touch || character.touchesCharacter(other, touch) || other.touchesCharacter(character, touch)) continue;
      if (this.#moves) {
        if (this.#turnAside(touch)) return false;
        if (!character.solids.touch(other.solids)) return true;
        this.#moves = false;
      } else if (other.airborne && !character.airborne) continue;
      if (character.fixed) continue;
      let [dx, dz] = [x - other.stood[0], z - other.stood[1]];
      if (dx === 0 && dz === 0) [dx, dz] = [-random(), -random()];
      const length = Math.hypot(dx, dz) || 1;
      awayX += dx / length;
      awayZ += dz / length;
    }
    const length = Math.hypot(awayX, awayZ);
    if (!this.#moves && length > MOVES) this.#goAside(solid, awayX / length, awayZ / length);
    return true;
  }

  /** Until it is free, or for 12 units. The next frame goes on (0x2fab40). */
  #goAside(solid, dx, dz) {
    const character = this.#character;
    const [x, , z] = character.position;
    const free = (way) => {
      character.goTo(x + dx * way, z + dz * way);
      return !solid.some((other) => other !== character && character.solids.touch(other.solids));
    };
    let way = ASIDE.step;
    while (!free(way)) {
      if (way >= ASIDE.most) return;
      way += ASIDE.step;
    }
    closeIn(free, way, ASIDE.step);
  }

  /** Slides along: turns to the left and to the right in turn, ever farther and slower, up to 90 degrees. */
  #turnAside([mine, theirs]) {
    const [x, z] = this.#way;
    do {
      this.#turn = -(this.#turn + (this.#turn < 0 ? -TURN : TURN));
      const [sin, cos] = [Math.sin(this.#turn), Math.cos(this.#turn)];
      const rest = 1 - Math.abs(this.#turn) / (Math.PI / 2);
      this.#character.goTo(this.#from[0] + (x * cos + z * sin) * rest, this.#from[1] + (z * cos - x * sin) * rest);
      if (!meet(mine, theirs)) return true;
    } while (this.#turn < Math.PI / 2);
    this.#character.goTo(...this.#from);
    return false;
  }

  /** Slides along a wall. In one, it looks for a free place on ever wider rings. */
  passWalls(walls) {
    const character = this.#character;
    const { solids } = character;
    const first = solids.touch(walls);
    if (first && character.touchesWall(first)) return;
    for (let touch = first; touch && this.#moves; touch = solids.touch(walls)) this.#moves = this.#turnAside(touch);
    if (!solids.touch(walls)) return;
    let turn = 0;
    let radius = RING.step;
    const free = (way) => {
      character.goTo(this.#from[0] + way * Math.sin(turn), this.#from[1] + way * Math.cos(turn));
      return !solids.touch(walls);
    };
    for (let tries = 1; !free(radius); tries += 1) {
      turn += RING.turn;
      if (tries % RING.tries) continue;
      radius += RING.step;
      if (radius > RING.most) return;
    }
    closeIn(free, radius, RING.step);
  }
}

/**
 * From one number or colour to another, starting and ending softly (0x284fe0, 0x2e89f0).
 * These run before the script does, so one that the script just made waits for the next step.
 */
class Movement {
  #from;
  #to;
  #frames;
  #time = 0;
  #fresh = true;

  constructor(from, to, frames) {
    this.#from = from;
    this.#to = to;
    this.#frames = frames;
  }

  get over() {
    return this.#time >= this.#frames;
  }

  update(frames) {
    if (this.#fresh) this.#fresh = false;
    else this.#time += frames;
    return this.now;
  }

  get now() {
    const u = this.over ? 1 : soft(this.#time / this.#frames);
    const mix = (from, to) => from + (to - from) * u;
    return Array.isArray(this.#from) ? this.#from.map((from, i) => mix(from, this.#to[i])) : mix(this.#from, this.#to);
  }
}

export class World {
  #waiting = null; // what the last command made
  #keys = 0;
  #movements = new Map();
  #tempo = null;
  #ahead = [0, 0, 1];

  /** Everything there is to draw, in the order of making. Clips and places add effects to it. */
  characters = [];
  /** Those that a script made, the oldest first. */
  cast = [];
  current = null;
  place = null;
  camera = null;
  fog = null;
  focus = null;
  blur = null;
  /** How fast the clock runs: what the next `update` should get. */
  speed = 1;
  /** Keeps the camera from shaking, for people who want less motion. */
  steady = false;

  constructor({ assets = new Assets(), audio = null, random = Math.random } = {}) {
    this.assets = assets;
    this.audio = audio;
    /** The program's shared random numbers, as whole numbers and from 0 to 1. */
    this.draw = sharedRandom(Math.floor(random() * 2 ** 32));
    this.random = () => this.draw() * 2 ** -32;
  }

  reset() {
    this.cast = [];
    this.#waiting = null;
    this.#movements.clear();
    this.#tempo = null;
    this.characters = [];
    this.current = null;
    this.place = null;
    this.camera = null;
    this.fog = null;
    this.focus = null;
    this.blur = null;
    this.speed = 1;
  }

  /** True while a file is on its way that the last thing made can't do without. */
  get loading() {
    return this.#waiting?.loading ?? false;
  }

  /** `dt`: how many sixtieths of a second. Comes after the script. */
  update(dt = 1) {
    this.moveFilters(dt);
    this.place?.update(dt);
    const { characters } = this;
    // A clip can make an effect, which then plays from the same step on.
    for (let i = 0; i < characters.length; i += 1) characters[i].animate(dt);
    for (const character of characters) character.think(dt);
    if (characters.some(({ gone }) => gone)) this.clear();
    for (const character of this.characters) character.followLink();
    this.camera?.followLink();
    for (const character of this.characters) character.drop(dt);
    this.standAll();
    this.place?.center();
    this.camera?.update(dt, this.steady);
    this.look();
    for (const character of this.characters) character.finish(dt);
    this.keepTime();
  }

  /** Goes on with slow motion. */
  keepTime() {
    if (!this.#tempo) return;
    this.speed = this.#tempo.update(1);
    if (this.#tempo.over) this.#tempo = null;
  }

  // Characters. `world.current` is the one that scripts talk to.

  /**
   * Makes a character and gives false if there can't be one. With the number and id of one that is
   * there, it takes that one again, which plays on. `wait`: only loads it, and `ready()` puts it in the scene.
   */
  make({ n, id = -1, set = 0, simple = false, wait = false, slaves = null }) {
    if (!(n >= 0)) return false;
    const there = this.find(n, id);
    if (there) {
      if (set > 0 && set !== there.set) there.change(set);
      this.current = there;
    } else {
      this.current = this.create({ n, id, set, simple, slaves });
      this.cast.push(this.current);
    }
    this.#waiting = wait ? null : this.current;
    if (!wait) this.ready();
    return true;
  }

  ready() {
    const { current } = this;
    if (!current) return false;
    this.#waiting = current;
    if (!this.characters.includes(current)) this.characters.push(current);
    if (current.gone) this.clear();
    return true;
  }

  remove() {
    if (!this.current) return false;
    this.current.gone = true;
    this.clear();
    return true;
  }

  select({ n = -1, id = -1 }) {
    this.current = this.find(n, id);
    return true;
  }

  /** For clip events and places. `once`: it goes when its clip is over. */
  makeEffect(n, { once = false } = {}) {
    const effect = this.create({ n, set: EFFECT_SET, once });
    this.characters.push(effect);
    return effect;
  }

  create(options, Class = Character) {
    this.#keys += 1;
    const one = new Class(this, { key: this.#keys, ...options });
    if (Class !== Character) one.catchUp();
    return one;
  }

  /** The oldest that fits, or null. What isn't given, or -1, fits all (0x2ea240). */
  find(n = -1, id = -1) {
    return this.cast.find((one) => (n === -1 || one.n === n) && (id === -1 || one.id === id)) ?? null;
  }

  clear() {
    this.characters = this.characters.filter(({ gone }) => !gone);
    this.cast = this.cast.filter(({ gone }) => !gone);
    if (this.current?.gone) this.current = null;
  }

  // The place and its camera

  /** Characters stay. The camera is a new one, and fog goes with the old (0x300c70, 0x299de0). */
  makePlace(n, { halted = false } = {}) {
    if (!(n >= 0)) return false;
    if (this.place?.n === n) return true;
    this.removePlace();
    this.#keys += 1;
    this.place = new Place(this, n, { key: this.#keys, halted });
    this.camera = new Camera();
    this.#waiting = this.place;
    return true;
  }

  removePlace() {
    if (!this.place) return false;
    this.place.leave();
    this.place = null;
    this.camera = null;
    this.fog = null;
    this.clear();
    return true;
  }

  /** One after the other, persons first (0x2f94f0, 0x2f96b0). Fights have their own. */
  standAll() {
    const standing = ['person', 'object'].flatMap((kind) => this.characters.filter((one) => one.kind === kind));
    const solid = standing.filter(({ solids }) => solids);
    for (const character of solid) character.placeSolids();
    if (solid.some(({ mindsWalls }) => mindsWalls)) this.place?.placeWalls();
    for (const character of standing) this.standOne(character, solid);
  }

  standOne(character, solid, random = this.random) {
    const step = character.solids && new Step(character);
    if (!step || step.passOthers(solid, random)) {
      character.stand();
      if (step && character.mindsWalls && this.place?.walls) step.passWalls(this.place.walls);
    }
    character.stay();
  }

  /** The highest thing below `character` that can carry it (0x2f9b10). */
  groundUnder(character, y) {
    const [x, , z] = character.position;
    let ground = this.place ? this.place.ground(x, y, z) : 0;
    for (const other of this.characters) {
      const below = other === character ? null : other.carry([x, y, z]);
      if (below !== null) ground = Math.max(ground, y - below);
    }
    return ground;
  }

  // The camera

  get cameraBusy() {
    return this.camera?.busy ?? false;
  }

  /** Which way it looks, with the length 1. */
  get ahead() {
    return this.camera && this.#ahead;
  }

  look() {
    if (!this.camera) return;
    const { eye, target } = this.camera;
    const [x, y, z] = [target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]];
    const length = Math.hypot(x, y, z);
    if (length > 0) this.#ahead = [x / length, y / length, z / length];
  }

  cameraTo(way) {
    this.camera?.moveTo(way);
    return this.camera !== null;
  }

  /** Two lists of keys `{ time, x, y, z }`. One that is missing doesn't move. */
  cameraAlong(way) {
    this.camera?.moveAlong(way);
    return this.camera !== null;
  }

  /** With `part` the present numbers count from that node of the place, with `character` it keeps its distance. */
  linkCamera(to) {
    if (!this.camera) return false;
    const { place, current } = this;
    if (to?.character && current) {
      const { tag = 0 } = to;
      this.camera.link(() => (current.gone ? null : tag === 0 ? current.position : current.nodePosition([0, 0, 0], tag)), false);
    } else if (to?.part && to.tag >= 1) {
      this.camera.link(() => place.nodePosition([0, 0, 0], to.tag, to.part), true);
    } else {
      this.camera.link(null);
    }
    return true;
  }

  setLens(fov) {
    if (this.camera) this.camera.fov = fov;
    return this.camera !== null;
  }

  shake(push) {
    this.camera?.shake(push);
    return this.camera !== null;
  }

  stopShaking() {
    this.camera?.stopShaking();
    return this.camera !== null;
  }

  follow({ n, ...way }) {
    if (!this.camera) return false;
    const body = this.cast.find((one) => one.n === n);
    if (body) this.camera.follow(body, way);
    return true;
  }

  // Filters

  setFog(fog) {
    if (!this.camera) return false;
    this.fog = fog;
    return true;
  }

  /** What moves its values goes on, also from one blur to the next (0x2842e0). */
  setBlur(blur) {
    this.blur = blur && { color: blur.color.map((part) => clamp(part)), alpha: clamp(blur.alpha) };
    return true;
  }

  /**
   * One that is there keeps what isn't given, and `add` until it goes (0x284450). What moves its
   * values goes on until then (0x285170).
   */
  setFocus(focus) {
    if (!focus) {
      this.focus = null;
      for (const key of this.#movements.keys()) if (MOVABLE[key][0] === 'focus') this.#movements.delete(key);
      return true;
    }
    const old = this.focus ?? FOCUS;
    this.focus = {
      x: focus.x ?? old.x,
      y: focus.y ?? old.y,
      multiple: focus.multiple ?? old.multiple,
      add: Boolean(focus.add) || old.add,
      color: focus.color.map((part) => clamp(part)),
      alpha: clamp(focus.alpha, MOST_FOCUS),
    };
    return true;
  }

  /** `from` shows at once. A second movement of the same value ends the first. Without a blur it goes on unseen. */
  animateFilter(key, from, to, frames) {
    const [filter] = MOVABLE[key] ?? [];
    if (!filter || (filter === 'focus' && !this.focus)) return false;
    const movement = new Movement(from, to, frames);
    this.#movements.set(key, movement);
    this.#apply(key, movement.now);
    return true;
  }

  moveFilters(dt) {
    for (const [key, movement] of this.#movements) {
      this.#apply(key, movement.update(dt));
      if (movement.over) this.#movements.delete(key);
    }
  }

  #apply(key, value) {
    const [filter, name] = MOVABLE[key];
    if (!this[filter]) return;
    const most = key === 'focus_alpha' ? MOST_FOCUS : 1;
    if (name === 'color') this[filter].color = value.map((part) => clamp(part));
    else this[filter][name] = name === 'alpha' ? clamp(value, most) : value;
  }

  /** Slow motion, in real steps (0x2e9200). */
  setSpeed(from, to, frames) {
    if (!(from >= 0 && to >= 0)) return false;
    const [first, last] = [clamp(from, MOST_SPEED), clamp(to, MOST_SPEED)];
    this.#tempo = frames > 0 ? new Movement(first, last, frames) : null;
    if (!this.#tempo) this.speed = last;
    return true;
  }
}
