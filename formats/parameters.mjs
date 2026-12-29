// The tables of the fights in `prm/`: what each character is like (chrparam.hpd), what its attacks
// do (atkparam.hpd) and the values that all share (cmnparam.hpd). Addresses are the original's, SLPM_665.74.

import { Reader } from './chunks.mjs';

const MAGIC = 0x68706430; // '0dph'
const VERSION = 2;
const HEADER = 0x24;
const KIND = { characters: 0, attacks: 1, common: 2 };
const GROUP = 0x10;
const ENTRY = 0xc;
const CHARACTER = 0x78;
const ATTACK_GROUPS = [0x10, 0x1c, 0x1c]; // sizes of the records of a character, a motion and an attack
const VALUE = 4;

function table(reader, start, count, size) {
  if (start < HEADER || start + count * size > reader.end) throw new Error('damaged parameter file: a table is outside');
  return new Reader(reader.view, start, start + count * size);
}

const list = (count, read) => Array.from({ length: count }, (_, i) => read(i));

/** A map of `[number, record]`. The original looks from the beginning on, and takes the first (0x351fc0, 0x352050, 0x3520d0). */
function firstOfEach(pairs) {
  const map = new Map();
  for (const [number, record] of pairs) if (!map.has(number)) map.set(number, record);
  return map;
}

/** The head that all three share: the groups of records and who has which one (0x351a60). */
function readHead(data, kind) {
  const reader = Reader.over(data);
  if (reader.u32() !== MAGIC || reader.u32() !== VERSION || reader.u32() !== kind) throw new Error('not that kind of parameter file');
  const [groupCount, entryCount] = [reader.u32(), reader.u32()];
  const [groupSize, entrySize] = [reader.u32(), reader.u32()];
  const [groupsAt, entriesAt] = [reader.u32(), reader.u32()];
  if (groupSize !== GROUP || (entryCount > 0 && entrySize !== ENTRY)) throw new Error('damaged parameter file: strange sizes');
  const head = table(reader, groupsAt, groupCount, GROUP);
  const groups = list(groupCount, () => {
    const [number, size, count, start] = [head.i32(), head.u32(), head.u32(), head.u32()];
    return { number, size, count, records: table(reader, start, count, size) };
  });
  const keys = entryCount > 0 ? table(reader, entriesAt, entryCount, ENTRY) : null;
  const entries = list(entryCount, () => ({ number: keys.i32(), group: keys.i32(), index: keys.u32() }));
  return { groups, entries };
}

function groupOf(groups, number, size) {
  const group = groups.find((one) => one.number === number);
  if (group?.size !== size) throw new Error('damaged parameter file: records of another size');
  return group;
}

function recordAt({ size, count, records }, index) {
  if (index >= count) throw new Error('damaged parameter file: no such record');
  const start = records.at + index * size;
  return new Reader(records.view, start, start + size);
}

function readCharacter(record) {
  const number = record.u16();
  record.skip(2);
  const character = {
    number,
    hpMax: record.i32(),
    hp: record.i32(),
    weight: record.f32(), // kg. Nothing moves one that has none
    caught: record.u8(), // how it can be grabbed: 0 not, 1 lifted, 2 wrestling, 3 pulled
    shadow: record.u8(),
    damageRule: record.u8(), // 0 as the attack says, 1 never, 2 always one point
    flags: record.u8(), // 1 can be stood on, 2 flies, 4 taken by the other hand, 8 hurt by walls, 0x10 hurt by the ground
    dragRadius: record.u16(), // cm
    boundSe: record.u16(),
    breakEffect: record.u16(),
    vanish: record.u16() & 0xff, // objects: 0 gone at once, 1 breaks, 2 burns
    bounce: record.f32(),
    staticFriction: record.f32(),
    slidingFriction: record.f32(),
    shadowOffset: list(3, () => record.f32()),
    turnSpeed: record.f32(), // radians in a step
    turnStop: record.f32(), // radians. With more to turn the feet stand still
    neckSpeed: record.f32(),
    neckLeft: record.f32(),
    neckRight: record.f32(),
    neckUp: record.f32(),
    neckDown: record.f32(),
    neckShare: list(5, () => record.f32()),
    springK: record.f32(), // soft bodies: along the diagonals, then between all other corners
    springDamp: record.f32(),
    shearK: record.f32(),
    shearDamp: record.f32(),
    holdDistance: record.f32(), // cm between two that wrestle
  };
  return { ...character, carries: (character.flags & 1) !== 0, flying: (character.flags & 2) !== 0 };
}

/** `chrparam.hpd`: a map from the number of a character to its record. */
export function readCharacters(data) {
  const { groups, entries } = readHead(data, KIND.characters);
  return new Map(entries.map(({ number, group, index }) => [
    number, readCharacter(recordAt(groupOf(groups, group, CHARACTER), index)),
  ]));
}

/** Of a character or a motion that the file doesn't know (0x351c00). */
export const DEFAULT_ATTACK = Object.freeze({
  id: 0,
  power: 1,
  extraPower: 0,
  force: 150,
  dirX: 0,
  dirY: 0,
  invincibleFrames: 30,
  blow: 0,
  calc: 1,
  ignoreInvincible: false,
  ignoreFriends: false,
  mark: 432,
  sound: 0,
});
export const DEFAULT_MOTION = Object.freeze({
  motionId: 60, near: 0, far: 50, direction: 0, angle: Math.PI / 4, attacks: new Map([[0, DEFAULT_ATTACK]]),
});

function readAttack(record) {
  const id = record.u16();
  const power = record.u16();
  const [force, dirX, dirY] = [record.f32(), record.f32(), record.f32()];
  const invincibleFrames = record.u16();
  const [blow, calc] = [record.u8(), record.u8()];
  record.skip(1);
  const bits = record.u8();
  const [mark, sound, extraPower] = [record.u16(), record.u16(), record.u16()];
  return {
    id,
    power, // points
    extraPower, // points for each level of the attacker's sync rate
    force, // N s
    dirX, // radians upwards
    dirY,
    invincibleFrames, // how long the same victim doesn't feel the same blow again
    blow, // 0 none, 1 small, 2 middle, 3 large
    calc, // 0: takes no points
    ignoreInvincible: (bits & 1) !== 0,
    ignoreFriends: (bits & 2) !== 0,
    mark, // number of the effect, 0 none. 432 changes with the points
    sound,
  };
}

function readMotion(record, attacks) {
  const motionId = record.u16();
  record.skip(2);
  const [near, far] = [record.u16(), record.u16()]; // cm
  const [direction, angle] = [record.f32(), record.f32()]; // radians
  const [group, count, first] = [record.i32(), record.u32(), record.u32()];
  if (group !== attacks.number || count > attacks.count) throw new Error('damaged parameter file: attacks are missing');
  const found = list(count, (i) => readAttack(recordAt(attacks, first + i)));
  return { motionId, near, far, direction, angle, attacks: firstOfEach(found.map((attack) => [attack.id, attack])) };
}

/**
 * `atkparam.hpd`: a map from the number of a character to its motions, a map by the number of the clip file.
 * A motion is `{ motionId, near, far, direction, angle, attacks }`, with `attacks` by the number that event 8
 * gives. Angles are radians here, as in the file. Of two with the same number the first counts.
 */
export function readAttacks(data) {
  const { groups, entries } = readHead(data, KIND.attacks);
  const [characters, motions, attacks] = ATTACK_GROUPS.map((size, number) => groupOf(groups, number, size));
  return firstOfEach(entries.map(({ number, index }) => {
    const record = recordAt(characters, index);
    record.skip(4);
    const [group, count, first] = [record.i32(), record.u32(), record.u32()];
    if (group !== motions.number || count > motions.count) throw new Error('damaged parameter file: motions are missing');
    const found = list(count, (i) => readMotion(recordAt(motions, first + i), attacks));
    return [number, firstOfEach(found.map((motion) => [motion.motionId, motion]))];
  }));
}

/**
 * `cmnparam.hpd`: a function that gives the value at a byte offset. The file doesn't say which are whole
 * numbers, but read as a float those would be absurdly small or none at all.
 */
export function readCommon(data) {
  const { groups } = readHead(data, KIND.common);
  const { records, count } = groupOf(groups, 0, VALUE);
  const values = list(count, () => {
    const at = records.skip(VALUE);
    const value = records.view.getFloat32(at, true);
    return Math.abs(value) >= 2 ** -126 ? value : records.view.getInt32(at, true);
  });
  return (offset) => {
    const value = values[offset / VALUE];
    if (value === undefined) throw new Error(`no common value at ${offset}`);
    return value;
  };
}
