// Catching and holding: what is near enough to be caught, and where the hands are. `Fighter` and `FightObject` say
// what becomes of the one who is caught. Addresses are the original's, SLPM_665.74.

import { HIT as SHAPE } from '../../formats/hits.mjs';
import { createMatrix } from '../matrix.mjs';
import { HOLD } from './states.mjs';
import { turned } from './turns.mjs';

const REACH = 50; // cm
const BODY = 0x10; // the shapes by which one is caught
const HANDS = [700, 701];

/**
 * What `me` would get hold of a short way ahead, one of `HOLD`. It only chooses the clip: whom the hands really get is
 * for the hit pass (0x2fae60).
 */
export function whatToGrab(me) {
  const { world, position } = me;
  const others = [...world.fighters, ...world.objects].filter((one) => one !== me && one.shapes && one.rec.caught !== 0);
  const ahead = turned(me.turn, [0, 0, -REACH]);
  me.skeleton.position = position.map((part, i) => part + ahead[i]);
  me.placeShapes();
  const found = others.find((other) => {
    other.placeShapes();
    return world.overlap(me, SHAPE.wall, other, BODY);
  });
  me.skeleton.position = position;
  me.placeShapes();
  return found?.rec.caught ?? HOLD.lifted;
}

/** The middle between the hands (0x2de850). */
export function middleOfHands(one) {
  const hands = HANDS.map((node) => one.nodeMatrix(createMatrix(), node)).filter(Boolean);
  return [12, 13, 14].map((i) => hands.reduce((sum, matrix) => sum + matrix[i], 0) / (hands.length || 1));
}
