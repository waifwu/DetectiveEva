// The arms of the schoolgirl in fight 1, 301: chains that grow into Rei, can be pulled out of her with patience, and
// strike. The girl, 213, makes two of them and leads them through a step. They are no bodies of the world: their shapes
// count as hers. Addresses are the original's, SLPM_665.74.

import { Solids } from '../../../formats/hits.mjs';
import { compose, createMatrix, frameMatrix, layoutOf, mixTurns } from '../../matrix.mjs';
import { Bodied, MassPoint, pullTogether } from '../body.mjs';
import { RESULT, meetingPoint, showMark } from '../combat.mjs';
import { middleOfHands } from '../hold.mjs';
import { blowAlong, joined, turnAlong, turned } from '../turns.mjs';

const EFFECT = 2; // a type that isn't a body
const COUNT = 11; // nodes
const FIRST_NODE = 100;
const LINKS = COUNT - 1;
const LINK = { width: 10, height: 20, mask: 0x11 }; // half sizes. The mask: it strikes, and can be hit
const CLIPS = 15;
const CLIP = { stuck: 1, grows: 2 };
const AT_ONCE = 1000;
const BLEND = 6;
const PALE = 0.6; // it turns blue as its points go

const STUCK = { mass: 1, weight: 0, drag: 0.4, strength: 2000, damping: 10, stiffness: 20 };
const LOOSE = { mass: 0.5, weight: 0.5 * -2.94198, drag: 0.35, strength: 320, damping: 5, stiffness: 15 };
const AIR_RADIUS = 0.1; // m
const STIFFER = 25; // by a metre of the two links
const TIGHT = 0.1; // of the length that a link would have
const SWAY = { base: 330, part: 0.25, held: 0.12 };
const DRAWN = { first: 50, others: 5, least: 0.1, near: 10, apart: 0.1 }; // cm, in a step
const PUSH = { below: 10, near: 150, force: 1000 };
const SHOVE = { node: 0.15, neighbours: 0.3 };

const MARK = 406;
const HOLDS_MARK = 2; // its clip for as long as one is held
const SOUND = { stuck: 1068, drawn: 1022 };

const matrix = createMatrix();
const minus = (a, b) => a.map((part, i) => part - b[i]);
const plus = (a, b) => a.map((part, i) => part + b[i]);
const times = (a, factor) => a.map((part) => part * factor);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix = (a, b, part) => a.map((one, i) => one * (1 - part) + b[i] * part);
const back = ([x, y, z, w]) => [-x, -y, -z, w];
const distance = (a, b) => Math.hypot(...minus(a, b));
const unit = (v) => times(v, 1 / (Math.hypot(...v) || 1));

/** Three points in a row want to be on a line (0x2797b0). */
function straighten(a, b, c, stiffness) {
  const [one, other] = [minus(a.at, b.at), minus(c.at, b.at)];
  const [near, far] = [Math.hypot(...one) / 100, Math.hypot(...other) / 100];
  if (!(near > 0 && far > 0)) return;
  const [u, v] = [unit(one), unit(other)];
  const bent = Math.acos(Math.min(Math.max(dot(u, v), -1), 1)) - Math.PI;
  const force = bent * (stiffness + STIFFER * (near + far));
  const axis = unit(cross(u, v));
  const [first, last] = [unit(cross(axis, u)), unit(cross(axis, v))];
  for (let i = 0; i < 3; i += 1) {
    a.force[i] += first[i] * force;
    b.force[i] += (last[i] - first[i]) * force;
    c.force[i] -= last[i] * force;
  }
}

const loosened = new WeakMap();

/** The model with all nodes of the arm hanging side by side. Then each can go where it wants, however long it is. */
function loosen(handle) {
  if (loosened.has(handle)) return loosened.get(handle);
  const clumps = handle.data.clumps.map((clump) => {
    const root = clump.frames.findIndex(({ bone }) => bone === FIRST_NODE);
    const { parent } = clump.frames[root] ?? {};
    return { ...clump, frames: clump.frames.map((frame) => (frame.bone >= FIRST_NODE && frame.bone < FIRST_NODE + COUNT ? { ...frame, parent } : frame)) };
  });
  const loose = { path: handle.path, ready: true, missing: false, data: { ...handle.data, clumps } };
  loosened.set(handle, loose);
  return loose;
}

/** The last link has no box: the original gives it one, but forgets to hang it up (0x3170d0). */
const boxes = () => new Solids({
  nodes: Array.from({ length: LINKS - 1 }, (_, bone) => ({
    bone, mask: LINK.mask, shapes: [{ box: true, center: [0, 0, 0], half: [LINK.width, LINK.height, 0], radius: 0 }],
  })),
}, LINK.mask);

export class Feeler extends Bodied {
  #girl;
  #chain = null; // the layout of the model as the clips know it
  #drawn = null; // the pose that is seen
  #nodes = Array.from({ length: COUNT }, (_, i) => [0, 0, -30 * i]); // in its own frame
  #points = [];
  #springs = [];
  #stiffness = 0;
  #state = 'start';
  #next = 'start';
  #goal = null; // `{ victim, node }`
  #heldNode = -1;
  #heldAt = [0, 0, 0];
  #mark = null;
  #pull = 0;
  #rest = 0;
  #hidden = 0;
  #quiet = 0;
  #grown = 0; // how often
  #most; // points at first
  #stretch = 1;

  technique = -1;
  /** The boxes between its nodes, for the girl's `shapes`. */
  links = boxes();

  constructor(world, options) {
    super(world, options);
    this.type = EFFECT;
    this.#girl = options.girl;
    this.visible = false;
  }

  get slotCount() { return CLIPS; }

  setUp() {
    this.rec ??= this.world.recordOf(this.n);
    this.#most = this.rec.hpMax;
    this.#chain = this.layout;
    this.files.model = loosen(this.files.model);
    this.layout = layoutOf(this.files.model.data);
    this.#drawn = this.layout.parts.map(({ rest, bones, name }) => ({
      name, positions: rest.positions.slice(), rotations: rest.rotations.slice(), scales: new Float32Array(bones * 3).fill(1),
    }));
    const { air } = this.world.place ?? {};
    this.#points = this.#nodes.map((at) => Object.assign(new MassPoint({ mass: 1, radius: AIR_RADIUS, air }), { at: [...at] }));
    this.#springs = Array.from({ length: LINKS }, () => ({ rest: 0, strength: 0, damping: 0 }));
  }

  /** What is drawn isn't what the clip says. */
  pose(name) {
    return this.#drawn?.find((part) => part.name === name) ?? null;
  }

  // What the girl asks

  get isStuck() { return this.#state === 'stuck'; }

  /** Node `node` of `victim` is where its end belongs, or nowhere (0x319f20). */
  aimAt(victim, node) {
    this.#goal = victim && { victim, node };
  }

  /** It comes out, whoever wants it or not. */
  drawIn() {
    if (this.isStuck) this.#next = 'drawnIn';
  }

  /** 0 to 3. Only out of Rei. */
  strike(technique) {
    if (!this.isStuck) return;
    this.#next = 'windUp';
    this.technique = technique;
  }

  // One step (0x317630). The girl calls it, once she has moved

  think() {
    if (!this.#girl || this.#girl.gone) this.gone = true;
  }

  /** `root`: where it grows out of her. */
  follow(root, dt) {
    this.skeleton.position = [...root];
    if (this.#next) {
      this.#states[this.#state].leave?.();
      this.#state = this.#next;
      this.#states[this.#state].enter?.();
      this.#next = null;
    }
    this.#states[this.#state].run(dt);
    if (this.#state !== 'hidden') this.#show();
    this.#color();
    super.update(dt);
  }

  #states = {
    start: { enter: () => this.#beginAtOnce(), run: () => this.#goal && this.#grow() },
    hidden: { enter: () => { this.visible = false; }, run: (dt) => this.#hide(dt) },
    grows: { enter: () => this.#begin(), run: () => this.#grow() },
    stuck: { enter: () => this.#stick(), run: (dt) => this.#stay(dt), leave: () => this.#comeOut() },
    drawnIn: { enter: () => this.#loosen(), run: () => this.#shorten() },
    windUp: { enter: () => this.#swing(), run: () => this.#windUp() },
    strikes: { run: () => this.#strike() },
    returns: { run: () => this.#return(), leave: () => { this.technique = -1; } },
  };

  #play(...clips) {
    this.player.clear();
    for (const clip of clips) this.player.add(clip);
  }

  /** What part of its first clip is over. */
  #part() {
    const { running, time } = this.player;
    const seconds = Math.max(...this.clipFiles(running.slot).clip.data.map(({ duration }) => duration));
    return time / (seconds * 60);
  }

  // Growing

  /** With fewer points each time (0x317cb0). */
  #begin() {
    const { rec, world } = this;
    const share = [null, 0xc8, 0xcc, 0xd0][Math.min(this.#grown, 3)];
    if (this.#grown > 0) rec.hpMax = Math.trunc(this.#most * world.cmn(share));
    this.changeHp(rec.hpMax);
    this.#grown += 1;
    this.#stretch = 1;
    this.#play({ slot: CLIP.grows, speed: 0.9 + 0.2 * (world.dice.next() / 2 ** 32) });
  }

  #beginAtOnce() {
    this.#begin();
    this.#play({ slot: CLIP.grows, speed: AT_ONCE });
  }

  /** The clip, stretched so that its end comes to the goal (0x317e80). */
  #grow() {
    const [root, goal] = [this.position, this.#aim()];
    this.skeleton.rotation = turnAlong(minus(root, goal));
    if (this.player.running) {
      const longer = this.#stretch * (distance(root, goal) / (LINKS * this.#linkLength) - 1);
      const wider = 1 + longer * SWAY.part;
      this.#nodes = this.#clipNodes().map(([x, y, z]) => [x * wider, y * wider, z * (1 + longer)]);
    }
    if (!this.player.current) this.#next = 'stuck';
  }

  #hide(dt) {
    this.#hidden -= dt;
    if (this.#hidden > 0 || !this.#goal || this.#goal.victim.death) return;
    this.#next = 'grows';
  }

  // Stuck in her

  /** 0x3181b0. */
  #stick() {
    const [root, goal] = [this.position, this.#aim()];
    this.#points.forEach((point, i) => {
      point.at = mix(root, goal, i / LINKS);
      point.velocity.fill(0);
      point.fixed = i === 0 || i === LINKS;
    });
    this.#make(STUCK);
    this.#play({ slot: CLIP.stuck, loops: -1 });
    this.#girl.feelerStuck(this);
    this.#pull = this.world.cmn(0xb8);
    this.#rest = 0;
    this.#waitForSound();
  }

  #comeOut() {
    this.holder?.letGoOf({ ends: true });
    this.#girl.feelerLeft(this);
  }

  /** 0x3183c0. */
  #stay(dt) {
    const { world } = this;
    if (this.holder) this.#bePulled(dt);
    else this.#pull = world.cmn(0xb8);
    if (this.#rest >= world.cmn(0xbc)) this.changeHp(dt * world.cmn(0xc0));
    else this.#rest += dt;
    const [root, goal] = [this.position, this.#aim()];
    this.skeleton.rotation = turnAlong(minus(root, goal));
    this.#points[0].at = [...root];
    this.#points[LINKS].at = goal;
    const length = this.#tighten(root, goal);
    this.#takePoints();
    if (this.player.running) this.#sway(length);
    this.#quiet -= dt;
    if (this.#quiet > 0) return;
    this.#sound(SOUND.stuck, root);
    this.#waitForSound();
  }

  /** Only time gets it out: first all its points, then a second more. */
  #bePulled(dt) {
    const { world } = this;
    this.#heldAt = middleOfHands(this.holder);
    this.#points[this.#heldNode].at = [...this.#heldAt];
    this.changeHp(-dt * world.cmn(0xb0));
    this.#rest = 0;
    if (this.hp > 0) return;
    this.#pull -= dt;
    if (this.#pull <= 0) this.#next = 'drawnIn';
  }

  /** The links want to be far shorter than they are. A held one has two halves. Gives the whole length. */
  #tighten(root, goal) {
    const share = (length, count) => (length / count) * TIGHT / 100;
    const held = this.#heldNode;
    if (held < 0) {
      const length = distance(root, goal);
      for (const spring of this.#springs) spring.rest = share(length, LINKS);
      return length;
    }
    const [near, far] = [distance(root, this.#heldAt), distance(goal, this.#heldAt)];
    this.#springs.forEach((spring, i) => {
      spring.rest = i < held - 1 ? share(near, held - 1) : share(far, COUNT - held + 1); // one link off, as in the original
    });
    return near + far;
  }

  /** The clip moves it a little, but not where it is held. */
  #sway(length) {
    const size = 1 + (length / SWAY.base - 1) * SWAY.part;
    this.#clipNodes().forEach(([x, y, z], i) => {
      const quiet = this.#heldNode < 0 ? 1 : Math.min(SWAY.held * Math.max(Math.abs(this.#heldNode - i) - 1, 0), 1);
      const way = times([x, y, z + i * this.#linkLength], size * quiet);
      this.#nodes[i] = plus(this.#nodes[i], way);
    });
  }

  #waitForSound() {
    const { cmn, dice } = this.world;
    this.#quiet = cmn(0x23c) + cmn(0x240) * (dice.next() / 2 ** 32);
  }

  // Pulled out

  /** 0x318e10. */
  #loosen() {
    this.#points[LINKS].fixed = false;
    this.#gather();
    this.#make(LOOSE);
    this.#springs.forEach((spring, i) => { spring.rest = distance(this.#points[i].at, this.#points[i + 1].at) / 100; });
    this.#sound(SOUND.drawn, this.#points[LINKS].at);
  }

  /** Link after link goes back into her (0x318f90). */
  #shorten() {
    const [girl, points] = [this.#girl, this.#points];
    this.skeleton.rotation = [...girl.turn];
    let last = points.findIndex(({ fixed }) => !fixed) - 1;
    for (let i = 0; i <= last; i += 1) points[i].at = this.#toWorld([0, 0, -DRAWN.apart * i]);
    this.#springs.forEach((spring, i) => {
      if (i < last) return;
      spring.rest = Math.max(spring.rest * 100 - (i === last ? DRAWN.first : DRAWN.others), DRAWN.least) / 100;
    });
    if (distance(points[last].at, points[last + 1].at) < DRAWN.near) {
      last += 1;
      points[last].fixed = true;
      if (last === LINKS) {
        this.#hidden = this.world.cmn(0xb4);
        this.#next = 'hidden';
      }
    }
    for (const point of points.slice(last)) this.#lie(point, girl);
    this.#takePoints();
  }

  /** On the ground it rubs as she does, and it lies around her and not on her feet. */
  #lie(point, { ground, body, position }) {
    point.contact = point.at[1] < ground;
    point.friction = body.friction;
    if (point.contact) point.at[1] = ground;
    if (point.at[1] >= this.position[1] - PUSH.below) return;
    const [x, z] = [point.at[0] - position[0], point.at[2] - position[2]];
    const away = Math.hypot(x, z);
    if (away >= PUSH.near || away === 0) return;
    const force = PUSH.force / (away * away) / away;
    point.force[0] += x * force;
    point.force[2] += z * force;
  }

  // Striking

  /** 0x3193d0. */
  #swing() {
    this.#gather();
    const first = 3 * (this.technique + 1);
    this.#play({ slot: first, blend: BLEND }, { slot: first + 1 }, { slot: first + 2 });
  }

  /** From the chain to the clip, and from the way to the goal to hers (0x319500). */
  #windUp() {
    const { running } = this.player;
    let part = 0;
    if (running) part = running.slot === 3 * (this.technique + 1) ? Math.max(this.#part(), 0) : 1;
    const turn = turnAlong(minus(this.position, this.#aim()));
    this.skeleton.rotation = mixTurns([0, 0, 0, 1], turn, this.#girl.turn, part);
    if (part >= 1) {
      this.#next = 'strikes';
      return;
    }
    this.#takePoints();
    if (part > 0) this.#clipNodes().forEach((node, i) => { this.#nodes[i] = mix(this.#nodes[i], node, part); });
  }

  /** 0x319840. */
  #strike() {
    this.#nodes = this.#clipNodes();
    if (this.player.running?.slot !== 3 * this.technique + 4) this.#next = 'returns';
  }

  /** 0x319980. */
  #return() {
    this.#stretch = this.player.running ? this.#part() : 1;
    this.#grow();
  }

  // Being hit and held

  /** Blows make the pulling short, but never take it out (0x31a150). `solid`: the box that was hit. */
  takeBlow(attacker, mask, solid) {
    const { world } = this;
    if (this.alreadyHitBits(attacker) & mask) return RESULT.ignored;
    const attack = attacker.attackRecord();
    this.remember(attacker, mask, attack.invincibleFrames);
    this.changeHp(-world.cmn(0xac));
    this.#rest = 0;
    if (this.hp === 0) this.changeHp(1);
    const push = times(blowAlong(attacker.turn, attack), SHOVE.node);
    const node = this.links.list.indexOf(solid);
    this.#points[node].push(push);
    for (const next of [node - 1, node + 1]) this.#points[next]?.push(times(push, SHOVE.neighbours));
    const place = meetingPoint(world.touching);
    if (attack.mark) showMark(world, MARK, place).turnLike(attacker.turn);
    if (attack.sound) this.#sound(attack.sound, place);
    return RESULT.hit;
  }

  /** 0x31a3a0. */
  getCaught(by) {
    if (!this.isStuck) return false;
    this.#heldAt = middleOfHands(by);
    this.#heldNode = this.#nodeNear(this.#heldAt);
    this.#points[this.#heldNode].fixed = true;
    this.#dropMark();
    this.#mark = showMark(this.world, MARK, this.#heldAt);
    this.#mark.turnLike(by.turn);
    this.#mark.enqueue({ slot: HOLDS_MARK, loops: -1 });
    const { sound } = by.attackRecord();
    if (sound) this.#sound(sound, meetingPoint(this.world.touching));
    this.holder = by;
    return true;
  }

  /** Never one of the two ends (0x319f60). */
  #nodeNear(place) {
    const root = this.position;
    const way = minus(this.#aim(), root);
    const length = Math.hypot(...way) || 1;
    const part = dot(times(way, 1 / length), minus(place, root)) / length;
    const node = Math.trunc(Math.min(Math.max(part, 0), 1) * COUNT + 0.5);
    return Math.min(Math.max(node, 1), COUNT - 2);
  }

  /** 0x31a560. */
  release() {
    if (this.holder) {
      this.#points[this.#heldNode].fixed = false;
      this.#heldNode = -1;
      this.holder = null;
    }
    this.#dropMark();
  }

  #dropMark() {
    if (this.#mark) this.#mark.gone = true;
    this.#mark = null;
  }

  /** It holds back who walks away from one of its ends with it (0x31a5b0). */
  limit(way) {
    if (!this.isStuck || !way.some((part) => part !== 0)) return;
    const held = this.#toWorld(this.#nodes[this.#heldNode]);
    for (const [end, beside] of [[0, this.#heldNode - 1], [LINKS, this.#heldNode + 1]]) {
      const from = this.#toWorld(this.#nodes[end]);
      const along = unit([this.#heldAt[0] - from[0], 0, this.#heldAt[2] - from[2]]);
      const speed = dot(along, way);
      if (speed <= 0) continue;
      const tight = Math.min(distance(held, this.#toWorld(this.#nodes[beside])) / this.world.cmn(0xc4), 1);
      for (let i = 0; i < 3; i += 1) way[i] -= along[i] * speed * tight;
    }
  }

  onRemoved(other) {
    if (this.holder === other) this.release();
    super.onRemoved(other);
  }

  /** At first it comes without a sound (0x31aa70). */
  onEvent(event) {
    if (this.#state !== 'start') super.onEvent(event);
  }

  // The chain

  get #linkLength() { return this.world.cmn(0xa8); }

  /** Without a goal it is the middle of the place, as in the original. */
  #aim() {
    if (!this.#goal) return [0, 0, 0];
    const { victim, node } = this.#goal;
    return victim.nodePosition([0, 0, 0], node) ?? [...victim.position];
  }

  #toWorld(place) { return plus(turned(this.turn, place), this.position); }

  /** Where the clip has its nodes, in its own frame. */
  #clipNodes() {
    const poses = { pose: (name) => this.skeleton.movedPose(name) };
    return this.#nodes.map((_, i) => {
      const { part, frame } = this.#chain.nodes.get(FIRST_NODE + i);
      frameMatrix(matrix, this.#chain, part, frame, poses, null);
      return [matrix[12], matrix[13], matrix[14]];
    });
  }

  /** The points are where it is drawn, and rest (0x319c80). */
  #gather() {
    this.#points.forEach((point, i) => {
      point.at = this.#toWorld(this.#nodes[i]);
      point.velocity.fill(0);
    });
  }

  /** It is drawn where the points are (0x319e70). */
  #takePoints() {
    const turn = back(this.turn);
    this.#nodes = this.#points.map(({ at }) => turned(turn, minus(at, this.position)));
  }

  #make({ mass, weight, drag, strength, damping, stiffness }) {
    for (const point of this.#points) {
      point.force[1] += weight - point.weight;
      Object.assign(point, { mass, weight, drag, contact: false });
    }
    for (const spring of this.#springs) Object.assign(spring, { strength, damping });
    this.#stiffness = stiffness;
  }

  drop(steps) {
    const points = this.#points;
    for (let step = 0; step < steps; step += 1) {
      this.#springs.forEach((spring, i) => pullTogether(points[i], points[i + 1], spring));
      for (let i = 1; i < LINKS; i += 1) straighten(points[i - 1], points[i], points[i + 1], this.#stiffness);
      for (const point of points) {
        point.step();
        point.at = plus(point.at, point.moved);
        point.moved = [0, 0, 0];
      }
    }
  }

  // What is seen and heard

  /** Each node looks to the next and is as long as the way there. The boxes lie in between. */
  #show() {
    this.visible = true;
    const nodes = this.#nodes;
    for (let i = 0; i < LINKS; i += 1) {
      const way = minus(nodes[i], nodes[i + 1]);
      const length = Math.hypot(...way);
      this.#put(i, nodes[i], turnAlong(way), length / this.#linkLength);
      const box = this.links.list[i];
      if (!box) continue;
      box.half[2] = length / 2;
      box.reach = Math.hypot(...box.half);
    }
    this.#put(LINKS, nodes[LINKS], this.#turns[LINKS - 1], 1);
    if (!this.#mark) return;
    const [x, y, z] = this.#toWorld(nodes[this.#heldNode]);
    this.#mark.move({ x, y, z });
  }

  #turns = Array.from({ length: COUNT }, () => [0, 0, 0, 1]);

  #put(i, place, turn, length) {
    this.#turns[i] = turn;
    const { part, frame } = this.layout.nodes.get(FIRST_NODE + i);
    const bone = this.layout.parts[part].boneOf[frame];
    const { positions, rotations, scales } = this.#drawn[part];
    positions.set(place, bone * 3);
    rotations.set(turn, bone * 4);
    scales[bone * 3 + 2] = length;
  }

  /**
   * The middle of a link, for its box. The boxes count only while it is seen (0x317630), or a blow could give a pulled one
   * a point again.
   */
  linkFrame = (i) => {
    if (this.#state === 'hidden') return null;
    const middle = mix(this.#nodes[i], this.#nodes[i + 1], 0.5);
    return compose(matrix, this.#toWorld(middle), joined(this.turn, this.#turns[i]));
  };

  #color() {
    const pale = PALE + (1 - PALE) * (this.hp / this.#most);
    for (const { node } of this.layout.meshes) this.materials.set(node, { color: [pale, pale, 1], alpha: null });
  }

  #sound(n, at) {
    this.world.audio?.effect?.({ n, volume: 1, at: [...at] });
  }
}
