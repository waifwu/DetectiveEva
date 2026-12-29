// The cameras of the fights beside the original. The numbers in the tables, the rays, the clock of the door and the
// scene of fight 13 are what SLPM_665.74 itself gave, run step by step with characters that went the same ways.
// Lengths in cm, one step is 1/60 s.

import assert from 'node:assert/strict';
import test from 'node:test';

import { HIT, castRay, pierce } from '../formats/hits.mjs';
import { BowlingBall, FightCamera, rumbleOf } from '../engine/battle/cameras.mjs';
import { Place } from '../engine/place.mjs';
import { createAssets } from './assets.mjs';

const assets = createAssets();
const cmn = (at) => assets.common().data(at);
const effect = () => ({ position: [0, 0, 0], move() {}, rotate() {}, resize() {}, enqueue() {} });

function makePlace(n, characters = []) {
  const place = new Place({ assets, characters, random: () => 0.5, makeEffect: effect }, n, { key: 1 });
  place.update(1);
  return place;
}

const turnTo = (yaw) => [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
const someone = (height = 0) => ({ position: [0, 0, 0], turn: turnTo(0), height });
const put = (one, { position, yaw = 0, ...more }) => Object.assign(one, { position, turn: turnTo(yaw), ...more });

/** A way round and round in the field: `[middle, width, steps]` for x and for z. */
const round = (i, [x, wide, slow], [z, deep, late], y = 2) => [x + wide * Math.sin(i / slow), y, z + deep * Math.cos(i / late)];

const far = (a, b) => Math.hypot(...a.map((part, i) => part - b[i]));

/**
 * Lets the camera run by itself for as long as the table goes, and compares the places of eye and target in it.
 * `go(i)` puts the characters where they are in step `i` and gives the commands of that step.
 */
function follows(camera, table, most, go) {
  const last = Math.max(...Object.keys(table).map(Number));
  for (let i = 1; i <= last; i += 1) {
    go(i);
    camera.update(1);
    if (!table[i]) continue;
    const { eye, target } = camera.view;
    const [away, beside] = [far(eye, table[i].slice(0, 3)), far(target, table[i].slice(3))];
    assert.ok(away < most && beside < most, `step ${i}: eye ${away} and target ${beside} away from the original`);
  }
}

test('the rail camera of map 2 goes from rail to rail like the original', () => {
  const [player, place] = [someone(), makePlace(2)];
  const camera = new FightCamera({ place, fighters: [], cmn });
  follows(camera, {
    50: [1415.954, 478.791, 1899.014, 1039.593, 103.404, 1757.205],
    200: [341.725, 121.552, -1628.153, -85.314, 94.472, -1830.006],
    350: [-1128.112, 251.335, -1751.687, -1187.396, 110.711, -2116.02],
    500: [1996.257, 276.289, 763.657, 1568.096, 102.452, 563.664],
    600: [11.886, 487.259, 1832.092, -469.255, 35.868, 1792.316],
  }, 0.6, (i) => {
    put(player, { position: round(i, [0, 1700, 60], [-300, 1900, 95]) });
    if (i === 1) assert.equal(camera.rail(player, { frames: 0 }), true);
  });
  assert.equal(place.rails.length, 11);
});

test('zones choose the rail in map 3, walls push the eye out, and zshift takes the picture along', () => {
  const [player, place] = [someone(), makePlace(3)];
  const camera = new FightCamera({ place, fighters: [], cmn });
  follows(camera, {
    60: [50.863, 246.791, 975.161, 500.701, -2.466, 831.689],
    200: [-324.589, 255.87, -105.123, -491.858, 99.749, -701.144],
    350: [-89.966, 255.87, 383.957, -135.563, 99.749, -231.024],
    500: [-2.981, 260.994, 904.311, 402.839, -7.957, 782.752],
    600: [155.397, 324.726, 880.794, -698.93, -23.4, 942.735],
  }, 0.4, (i) => {
    put(player, { position: round(i, [-200, 800, 55], [100, 1000, 80]) });
    if (i === 1) camera.rail(player, { frames: 0, zshift: true });
    if (i === 400) camera.rail(player);
  });
  assert.deepEqual(place.railZone([311.7, 2, 812.2]), { rail: 1, time: 30 });
  assert.deepEqual(place.railZone([736.3, 2, -706]), { rail: 2, time: 30 });
  assert.deepEqual(place.railZone([-522.8, 2, 753.8]), { rail: 3, time: 30 });
  assert.equal(place.railZone([311.7, 2000, 812.2]), null);
});

test('the rail camera remembers only where its subject really is', () => {
  const place = makePlace(2);
  const viewAt = (position, player = put(someone(), { position })) => {
    const camera = new FightCamera({ place, fighters: [], cmn });
    camera.rail(player, { frames: 0 });
    camera.update(1);
    return [player, camera];
  };
  const spots = [[0, 2, 1900], [0, 2, 1900], [40, 2, 1900], [40, 30, 1900], [0, 2, 1900], [0, 2, 1880]];
  const [player, camera] = viewAt([...spots[0]]);
  for (const spot of spots) {
    spot.forEach((part, i) => { player.position[i] = part; }); // in the same list, as a body may do it
    camera.update(1);
    assert.deepEqual(camera.view, viewAt(spot)[1].view, spot.join());
  }
});

test('rails can be switched off, and a place without rails refuses them', () => {
  const player = put(someone(), { position: [300, 2, 500] });
  const camera = new FightCamera({ place: makePlace(3), fighters: [], cmn });
  camera.rail(player, { frames: 0 });
  camera.setRail(0, false);
  const before = camera.view;
  camera.update(1);
  assert.deepEqual(camera.view, before, 'no rail: it stands');
  camera.setRail(4, true);
  camera.update(1);
  const [x, y, z] = camera.view.eye;
  assert.ok(x > 750 && x < 756 && y > 161 && y < 312 && z > -930 && z < -925, 'the only one that is left');

  const other = new FightCamera({ place: makePlace(10), fighters: [], cmn });
  assert.equal(other.rail(player), false);
  assert.equal(other.setRail(1, true), false);
  assert.equal(other.subject, null);
  assert.equal(other.lcl(), false, 'nobody to follow');
});

test('the chase, with a target from step 221 to 500 and a new blend in between', () => {
  const [player, angel] = [someone(220), someone(220)];
  const camera = new FightCamera({ place: makePlace(10), fighters: [player, angel], cmn });
  follows(camera, {
    1: [25.356, 377, 1799.79, 12.857, 177, 1299.946],
    60: [194.499, 377, 1601.448, 594.569, 177, 1158.353],
    200: [544.16, 377, 353.003, 357.296, 177, -213.735],
    330: [-1069.197, 227.909, -1484.766, -884.792, 81.294, -1263.063],
    450: [-275.866, 346.474, -1462.293, -283.971, 77.364, -1011.527],
    600: [876.252, 376.999, 210.952, 741.221, 176.997, 794.668],
  }, 0.02, (i) => {
    put(player, { position: round(i, [0, 900, 70], [0, 1300, 110], 23), yaw: i / 40 });
    put(angel, { position: [600 * Math.cos(i / 50), 23 + 200 * Math.sin(i / 30) ** 2, 500] });
    camera.lockTarget = i > 220 && i <= 500 ? angel : null;
    if (i === 1) camera.follow(player, { frames: 0 });
    if (i === 400) camera.follow(player);
  });
});

test('the last fight: farther away while somebody flies, and no steeper than it can look', () => {
  const [player, angel, flyer] = [someone(220), someone(220), { position: [0, 0, 0], flyer: true, hoverHeight: 0 }];
  const camera = new FightCamera({ place: makePlace(12), fighters: [player, flyer], cmn });
  camera.stand({ eye: [-1, 398.781, 469.992], target: [-1, 198.782, -30] });
  follows(camera, {
    1: [-0.981, 398.763, 470.923, -0.981, 198.764, -29.069],
    60: [312.921, 382.704, 616.51, 720.962, 182.705, 656.007],
    250: [-622.404, 377, -513.05, -1074.206, 177, -978.556],
    400: [487.789, 377, -648.241, 1080.174, 177, -393.091],
    600: [-891.927, 45.4, 1423.954, -732.012, 296.004, 1050.158],
  }, 0.02, (i) => {
    put(player, { position: round(i, [0, 1100, 50], [0, 1100, 90], 23), yaw: -i / 40 });
    put(angel, { position: [-400, 700, -300 + i] });
    flyer.hoverHeight = i > 200 ? 650 : 0;
    camera.lockTarget = i > 450 ? angel : null;
    if (i === 1) camera.follow(player, { final: true });
  });
});

test('in the LCL it swims behind him, on the line to Rei or with his turning', () => {
  const [player, rei] = [someone(160), { ...someone(160), n: 4 }];
  const camera = new FightCamera({ place: makePlace(7), fighters: [player, rei], cmn });
  follows(camera, {
    60: [-136.541, 165.972, -62.101, 311.966, 124.02, 141.886],
    200: [134.001, 162.768, 67.407, -305.747, 137.296, -153.8],
    340: [119.755, 200, -90.325, -310.641, -0.002, 251.264],
    470: [110.238, 215.369, 101.724, -252.46, -53.431, -232.962],
    600: [-80.946, 237.75, -126.284, 184.812, -139.613, 288.326],
  }, 0.1, (i) => {
    put(player, { position: [0, 0, 0], yaw: 1.5 * Math.sin(i / 60) });
    const seen = i <= 250 || i > 400;
    if (seen) put(rei, { position: [350 * Math.sin(i / 45), 150 * Math.sin(i / 25), 350 * Math.cos(i / 45)] });
    camera.lockTarget = seen ? rei : null;
    if (i > 1) return;
    camera.subject = player;
    assert.equal(camera.lcl(), true);
  });
});

test('bowling: the aim', () => {
  const player = someone(220);
  const camera = new FightCamera({ place: makePlace(2), fighters: [player], cmn });
  camera.stand({ eye: [-2349.575, 355.824, -430.161], target: [-2175.422, 132.773, -791.09] });
  follows(camera, {
    30: [-1760.87, 207.912, 575.1, -1728.04, 96.386, 368.997],
    200: [-1271.981, 60, 1345.89, -1152.177, 60, 1339.03],
    400: [-1418.958, 60, 1686.709, -1529.112, 60, 1734.313],
    600: [-964.498, 60, 1316.856, -859.053, 60, 1259.572],
  }, 0.02, (i) => {
    put(player, { position: round(i, [-1200, 200, 40], [1500, 150, 60]), yaw: 2 * Math.sin(i / 50) });
    camera.subject = player;
    if (i === 1) camera.aim();
  });
});

test('bowling: behind the ball, before walls, and standing once it comes to the pins', () => {
  const THROWS = [
    { begin: 1, from: [-1500, 40, 1500], velocity: [12, 0, -26], frames: 0 },
    { begin: 150, from: [1200, 60, -1500], velocity: [-9, 3, 14] },
    { begin: 300, from: [-900, 90, -900], velocity: [-14, 1, -9] },
    { begin: 450, from: [1500, 40, 1500], velocity: [-12, 0, -18], frames: 0 },
  ];
  const [ball, pin] = [{ ...someone(), n: 303 }, { ...someone(), n: 303 }];
  const camera = new FightCamera({ place: makePlace(2), fighters: [pin, ball], cmn });
  follows(camera, {
    40: [-1032.399, 126.305, 486.865, -906.283, 30, 213.612],
    140: [84.188, 190, -1932.408, 293.717, 30, -2386.388],
    200: [716.535, 226.215, -883.665, 578.886, 30, -677.324],
    330: [-759.407, 284.898, -335.874, -968.046, 30, -302.929],
    440: [-2692.067, 380, -2052.043, -3111.899, 30, -2321.935],
    500: [1010.94, 190, 766.41, 733.59, 30, 350.385],
    600: [26.94, 190, -709.59, -250.41, 30, -1125.615],
  }, 0.02, (i) => {
    const { begin, from, velocity, frames } = THROWS.findLast((one) => i >= one.begin);
    put(ball, { position: from.map((part, k) => part + velocity[k] * (i - begin)), velocity });
    pin.position = i > 450 ? [-300, 2, -1200] : [9000, 2, 9000];
    if (i === begin) camera.ball(ball, { frames });
  });
});

test('the scene of fight 13: level along z, back and up, and then the rail again', () => {
  const player = put(someone(160), { position: [198, 2, -716] });
  const camera = new FightCamera({ place: makePlace(6), fighters: [player], cmn });
  camera.duel();
  camera.update(1);
  assert.deepEqual([camera.eye, camera.axes.ahead], [[214, 10, -818], [0, 0, 1]]);
  for (let i = 0; i < 77; i += 1) {
    camera.duelBack();
    camera.update(1);
  }
  assert.ok(far(camera.eye, [214, 98.55, -1002.8]) < 0.01);
  assert.equal(camera.rail(player, { frames: 0 }), true);
  camera.update(1);
  assert.equal(camera.subject, player);
  assert.ok(far(camera.eye, [214, 98.55, -1002.8]) > 1);
});

test('who is gone is let go, and the camera stands', () => {
  const [player, angel] = [someone(220), someone(220)];
  const camera = new FightCamera({ place: makePlace(10), fighters: [player, angel], cmn });
  camera.lockTarget = angel;
  camera.follow(player, { frames: 0 });
  camera.update(1);
  const before = camera.view;
  player.gone = true;
  angel.gone = true;
  camera.update(1);
  assert.deepEqual([camera.subject, camera.lockTarget, camera.view], [null, null, before]);
});

test('rays in a place take the first shape of the file, and miss what the original misses', () => {
  const place = makePlace(2);
  const cast = (from, way) => pierce(place.hits, from, way, HIT.wall, place.frames);
  const nearest = (from, way) => castRay(place.hits, from, way, HIT.wall, place.frames);
  const about = (hit, near, end) => assert.ok(Math.abs(hit.near - near) < 0.1 && Math.abs(hit.far - end) < 0.1, `${hit.near}, ${hit.far}`);

  about(cast([3067.2, 587.5, -1533.4], [-0.827444, 0, -0.561549]), 347.41, 394.55);
  about(cast([-1002.3, 24.9, 2070.4], [0.739206, 0.644053, -0.196901]), 0, 167.3); // begins inside

  const second = [[-1380.7, 380.1, 3238.3], [0.989529, 0, -0.144332]];
  about(cast(...second), 2650.44, 2704.54);
  assert.ok(nearest(...second) < 1384, 'another one is nearer');

  const missed = [[-1168.1, 474.6, -2983.4], [0.345678, 0, -0.938353]];
  assert.equal(cast(...missed), null);
  assert.ok(nearest(...missed) < 415, 'though there is a wall');
});

test('the door of fight 3 runs to its frame and stands there one step later', () => {
  const place = makePlace(3);
  assert.equal(place.playPart('no such door'), false);
  assert.equal(place.playPart('door-R01', { to: 50 }), true);
  const seen = [];
  for (let i = 1; i <= 52; i += 1) {
    place.update(1);
    seen.push([place.partTime('door-R01'), place.partStands('door-R01')]);
  }
  assert.deepEqual([seen[0], seen[1], seen[49], seen[50], seen[51]], [[1, false], [2, false], [50, false], [50, true], [50, true]]);

  place.playPart('door-R01', { to: 100, loops: -1 });
  for (let i = 1; i <= 121; i += 1) place.update(1);
  assert.equal(place.partTime('door-R01'), 21);
  place.haltPart('door-R01');
  place.update(1);
  assert.deepEqual([place.partTime('door-R01'), place.partStands('door-R01')], [21, true]);
});

test('feet are in the water of map 10 up to its level', () => {
  const eva = { wades: true, inWater: false, position: [125.7, 23.02, 869.8], nodePosition: () => false };
  const place = makePlace(10, [eva]);
  const wetAt = (y) => {
    eva.position = [eva.position[0], y, eva.position[2]];
    place.update(1);
    return eva.inWater;
  };
  assert.deepEqual([wetAt(400), wetAt(0), wetAt(400)], [false, true, false]);
  assert.deepEqual([makePlace(7).air.density, place.air.density], [1000, 1.2]);
  assert.deepEqual([makePlace(7).floor, place.floor], [-1000000, 0]);
});

test('a point in the picture of 640 x 480', () => {
  const camera = new FightCamera({ place: null, fighters: [], cmn });
  camera.stand({ eye: [0, 100, 0], target: [0, 100, 500] });
  camera.update(1);
  assert.equal(camera.yaw, 0);
  assert.deepEqual(camera.project([0, 100, 300]), { x: 320, y: 240, depth: 300 });
  const wide = Math.atan((camera.fov * Math.PI) / 180);
  const { x, y } = camera.project([-300 * wide, 100 - 150 * wide, 300]);
  assert.ok(Math.abs(x - 640) < 1e-9 && Math.abs(y - 400) < 1e-9, 'along +z, -x is on the right');
  assert.ok(camera.project([0, 100, -1]).depth < 0);
  assert.equal(camera.far, 30000);
});

test('a blow shakes the controller by its points, guarded or not', () => {
  const shake = (raw, result = 1) => rumbleOf({ result, raw }, (at) => Math.round(cmn(at) * 10) / 10);
  assert.deepEqual(shake(2), { large: 0.8, small: 0, frames: 5 });
  assert.deepEqual(shake(5, 3), { large: 0.8, small: 1, frames: 6 });
  assert.deepEqual(shake(10), { large: 1, small: 1, frames: 7 });
  assert.deepEqual([shake(0), shake(5, 2), shake(5, 4)], [null, null, null]);
});

test('behind a ball that lies still or falls straight down no wall is asked for without a direction', () => {
  for (const velocity of [[0, 0, 0], [0, -3, 0]]) {
    const asked = [];
    const camera = new BowlingBall({ cmn, wallOn: (...line) => { asked.push(...line.flat()); return null; } });
    const { eye, target } = camera.step({ eye: [0, 0, 500], target: [0, 0, 0] }, { subject: { position: [0, 3, 0], velocity } });
    assert.ok([...asked, ...eye, ...target].every(Number.isFinite), `${velocity}`);
  }
});
