// Particle effects (d/ptd/NNN.ptd): what is in a file, and one step of the movement.
// The numbers and their order are the original's, SLPM_665.74.
import { Reader } from './chunks.mjs';

const MAGIC = 0x20445450; // 'PTD '
const SIZE = 0xd0;
const VERSION = 0x10000;
const FLAG = { turning: 0x10000, attached: 0x100000 };

const FRAME = Math.fround(1 / 60);
const RADIAN = Math.PI / 180;
const HALF_TURN = Math.PI;
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** The names of the blend factors, by the number in the file. */
export const BLEND = [
  null, 'zero', 'one', 'sourceColor', 'oneMinusSourceColor', 'sourceAlpha', 'oneMinusSourceAlpha',
  'destinationAlpha', 'oneMinusDestinationAlpha', 'destinationColor', 'oneMinusDestinationColor',
  'sourceAlphaSaturate',
];

const triple = (reader) => [reader.f32(), reader.f32(), reader.f32()];
const color = (reader) => [reader.u8(), reader.u8(), reader.u8(), reader.u8()];

/** A value and how far a random number can move it to either side. */
const pair = (reader, read) => ({ value: read(reader), spread: read(reader) });

/**
 * One effect. Lengths are the game's units (about 1 cm), times are seconds, colours are bytes
 * where 255 is full strength, and sizes are the whole width and height of a sprite.
 */
export function readParticles(data) {
  const reader = Reader.over(data);
  if (reader.end !== SIZE || reader.u32() !== MAGIC || reader.u32() !== VERSION) {
    throw new Error('not a particle file');
  }
  const float = (from) => from.f32();
  const max = reader.i32();
  const emitterSize = triple(reader);
  reader.skip(8); // one size for all particles, replaced by the start and end sizes
  const count = pair(reader, (from) => from.i32());
  const gap = pair(reader, (from) => Math.fround(from.f32() * FRAME));
  const life = pair(reader, float);
  const speed = pair(reader, float);
  const direction = pair(reader, triple);
  if (direction.value[2] === 0) direction.value[2] = Math.fround(0.0001);
  const force = triple(reader);
  reader.skip(4); // one colour for all particles, replaced by the start and end colours
  const uv = [reader.f32(), reader.f32(), reader.f32(), reader.f32()];
  const startColor = color(reader);
  const endColor = color(reader);
  const startSize = [pair(reader, float), pair(reader, float)];
  const endSize = [pair(reader, float), pair(reader, float)];
  const blended = reader.u8() !== 0;
  const source = reader.u8();
  const target = reader.u8();
  const texture = reader.u8();
  const angle = reader.f32();
  const spin = reader.f32();
  const endSizeJitter = reader.f32();
  const flags = reader.u32();
  reader.skip(12); // the same flags again, and a radius no effect uses
  const angleSpread = reader.f32();
  const spinSpread = reader.f32();
  const pivot = [reader.f32(), reader.f32()];
  if (max < 0 || count.spread < 0) throw new Error('damaged particle file');
  return {
    max,
    emitterSize,
    count,
    gap,
    life,
    speed,
    direction,
    force,
    uv,
    startColor,
    endColor,
    startSize,
    endSize,
    endSizeJitter,
    blended,
    blend: [BLEND[source] ?? null, BLEND[target] ?? null],
    texture,
    turning: (flags & FLAG.turning) !== 0,
    attached: (flags & FLAG.attached) !== 0,
    angle: { value: angle * RADIAN, spread: angleSpread * RADIAN },
    spin: { value: spin * RADIAN, spread: spinSpread * RADIAN }, // per frame
    pivot,
  };
}

/** The game's shared random numbers: every call gives the next one, from 0 to 2^32 - 1. */
export function sharedRandom(seed = 0) {
  let last = seed >>> 0;
  return () => {
    last = (Math.imul(last, 0x19660d) + 0x3c6ef35f) >>> 0;
    return last;
  };
}

const nextSeed = (seed) => (Math.imul(seed, 0xbb38435) + 0x3619636b) >>> 0;
const ratio = (random) => Math.fround(random) * 2 ** -32;
const eitherWay = (random) => 2 * ratio(random) - 1;

/**
 * The state of one running effect: plain data, so it can be saved or copied.
 * `random` is a function like the one from `sharedRandom`.
 */
export function startParticles(random) {
  return { seed: random() & 0x3ff, time: 0, nextEmission: 0, particles: [] };
}

function normalize(vector) {
  const length = Math.hypot(...vector);
  return length > 0 ? vector.map((part) => part / length) : vector;
}

/** `matrix` has the axes in 0-2, 4-6 and 8-10 and the position in 12-14, as in three.js. */
function turn(matrix, [x, y, z]) {
  return [0, 1, 2].map((i) => matrix[i] * x + matrix[4 + i] * y + matrix[8 + i] * z);
}

function place(matrix, point) {
  return turn(matrix, point).map((part, i) => part + matrix[12 + i]);
}

function move(kind, state, dt) {
  state.particles = state.particles.filter((particle) => particle.time < particle.life);
  for (const particle of state.particles) {
    const { position, velocity } = particle;
    for (let i = 0; i < 3; i++) {
      velocity[i] += kind.force[i] * dt;
      position[i] += velocity[i] * dt;
    }
    particle.time = Math.fround(particle.time + dt);
  }
}

/** What the game adds to the standard particles: turning, and following the emitter. */
function moveExtras(kind, state, dt, matrix) {
  for (const particle of state.particles) {
    if (particle.time >= particle.life) continue;
    if (kind.turning && particle.spin !== 0) {
      particle.angle += particle.spin * 60 * dt;
      if (particle.angle > HALF_TURN) particle.angle -= 2 * HALF_TURN;
      else if (particle.angle < -HALF_TURN) particle.angle += 2 * HALF_TURN;
    }
    if (kind.attached) {
      for (let i = 0; i < 3; i++) particle.offset[i] += particle.drift[i] * dt;
      particle.position = place(matrix, particle.offset);
    }
  }
}

function makeParticle(kind, matrix, endSize, signed) {
  const spread = ({ value, spread: range }) => value + signed() * range;
  const life = Math.fround(spread(kind.life));
  const { value: ahead, spread: wide } = kind.direction;
  const direction = turn(matrix, normalize(ahead.map((part, i) => part + signed() * wide[i])));
  const speed = spread(kind.speed);
  const position = place(matrix, kind.emitterSize.map((half) => signed() * half));
  const startSize = kind.startSize.map(spread);
  const particle = {
    time: 0,
    life,
    position,
    velocity: direction.map((part) => part * speed),
    startSize,
    endSize: kind.endSize.map(({ spread: range }, i) => endSize[i] + signed() * range),
    angle: 0,
    spin: 0,
  };
  for (let i = 0; i < 8; i++) signed(); // for the colours, which no effect varies
  return particle;
}

function addExtras(kind, particle, matrix, random) {
  if (kind.turning) {
    const { angle, spin } = kind;
    particle.spin = spin.value;
    if (spin.spread !== 0) particle.spin += (0.5 * ratio(random()) - 1) * spin.spread;
    particle.angle = angle.value;
    if (angle.spread !== 0) particle.angle += ratio(random()) * angle.spread;
  }
  if (kind.attached) {
    const { value: ahead, spread: wide } = kind.direction;
    particle.offset = kind.emitterSize.map((half) => 2 * half * ratio(random()));
    const direction = normalize(ahead.map((part, i) => part + ratio(random()) * wide[i]));
    const speed = kind.speed.value + ratio(random()) * kind.speed.spread;
    particle.drift = direction.map((part) => part * speed);
    particle.position = place(matrix, particle.offset);
  }
}

function emit(kind, state, matrix, endSize, random) {
  let { seed } = state;
  const signed = () => {
    seed = nextSeed(seed);
    return eitherWay(seed);
  };
  const wanted = kind.count.value + Math.trunc(signed() * kind.count.spread);
  const count = Math.min(wanted, kind.max - state.particles.length);
  if (count <= 0) return; // the original forgets the number it drew here
  const added = Array.from({ length: count }, () => makeParticle(kind, matrix, endSize, signed));
  for (const particle of added) addExtras(kind, particle, matrix, random);
  state.seed = seed;
  state.particles.push(...added);
}

/**
 * Moves `state` on by `frames` sixtieths of a second and returns it.
 * `emitting` is false while the effect is switched off: what is in the air still flies on.
 * `matrix` is where the emitter is now, and `random` the shared random numbers.
 */
export function stepParticles(kind, state, { frames = 1, emitting = true, matrix = IDENTITY, random }) {
  const dt = Math.fround(frames * FRAME);
  const jitter = kind.endSizeJitter;
  const extra = jitter === 0 ? 0 : 2 * jitter * ratio(random()) + 1 - jitter;
  const endSize = kind.endSize.map(({ value }) => value + extra);

  state.time = Math.fround(state.time + dt);
  move(kind, state, dt);
  moveExtras(kind, state, dt, matrix);
  const due = state.time >= state.nextEmission;
  if (due && emitting) emit(kind, state, matrix, endSize, random);
  if (due) {
    state.seed = nextSeed(state.seed);
    const gap = kind.gap.value + eitherWay(state.seed) * kind.gap.spread;
    state.nextEmission = Math.fround(state.time + gap);
  }
  return state;
}

/** How a particle looks now: size in units, colour in bytes, angle in radians. */
export function particleLook(kind, particle) {
  const t = Math.min(particle.time / particle.life, 1);
  const between = (from, to) => from + (to - from) * t;
  return {
    size: particle.startSize.map((from, i) => between(from, particle.endSize[i])),
    color: kind.startColor.map((from, i) => Math.trunc(between(from, kind.endColor[i]))),
    angle: particle.angle,
  };
}
