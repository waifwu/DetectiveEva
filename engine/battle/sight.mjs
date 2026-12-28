// Rays at the bodies of others and at the walls, for the minds that look where they can go. Addresses are the
// original's, SLPM_665.74.

import { gatherBalls, HIT, pierceEdges } from '../../formats/hits.mjs';

const flat = ([x, , z]) => Math.hypot(x, z);

/**
 * How far it is over the ground to where a ray comes into `one`, or Infinity (0x330740). `way` has the length 1. The
 * balls around its groups are made anew for each look (0x295730). A level ray at the foot of a thing that stands on
 * the same ground often gets 0, however far away that is: see `pierceEdges`.
 */
export function distanceToBody(one, from, way) {
  const hits = one.files.hits?.data;
  if (!hits) return Infinity;
  gatherBalls(hits.roots, one.frames);
  return over(pierceEdges(hits, from, way, HIT.wall, one.frames), way);
}

/** The same for the walls of the place. */
export const distanceToWall = (place, from, way) => over(place?.wallOn(from, way), way);

const over = (hit, way) => (hit ? hit.near * flat(way) : Infinity);
