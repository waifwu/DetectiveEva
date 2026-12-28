// Examining a picture (`<looksel>`): the point the player looks at, and the areas of the story under it (0x2c6740).
// The loupe of web/windows/loupe.mjs and the plain mode share these rules.

/** How far a held arrow key moves the point in one step, in pixels. */
export const LOOK_SPEED = 6;

const REACH = 10; // from how far beside it an area is still found

/** True if a point is inside the polygon (0x2c62d0). */
function covers(points, x, y) {
  let turns = 0;
  points.forEach(([ax, ay], i) => {
    const [bx, by] = points[(i + 1) % points.length];
    if (x < ax === x < bx) return;
    turns += (x - ax) * (by - ay) < (y - ay) * (bx - ax) ? 1 : -1;
  });
  return turns !== 0;
}

/** True if a point is close to an edge of the polygon (0x2c6380). */
function borders(points, x, y) {
  return points.some(([ax, ay], i) => {
    const [bx, by] = points[(i + 1) % points.length];
    const [dx, dy] = [bx - ax, by - ay];
    const along = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1);
    const part = Math.min(1, Math.max(0, along));
    return Math.hypot(x - ax - dx * part, y - ay - dy * part) <= REACH;
  });
}

/** A picture taller than the screen slides against the glass by this part of its way, so all of it can be reached. */
function slideOf({ stage }) {
  const { height } = stage.picture.image ?? {};
  return height > 480 ? 480 / Math.floor(height / 2) : 0;
}

/**
 * The area under a point of the screen (640x480): its id, or 0. The story must be asking for one. All areas are tried
 * for what they cover before any is for what is close to it.
 */
export function areaAt(story, screenX, screenY) {
  const { areas } = story.request;
  const x = Math.round(320 - screenX);
  const y = Math.round(240 - screenY) * (1 + slideOf(story));
  const area = areas.find(({ points }) => covers(points, x, y)) ?? areas.find(({ points }) => borders(points, x, y));
  return area?.id ?? 0;
}

/** The player's look at the picture, from the request to its answer. `x` and `y` are the point on the screen. */
export class Look {
  #story;
  #start;
  #answer;
  /** Whether there is something to find at the point. */
  found = false;

  constructor({ story, request, answer }) {
    this.#story = story;
    this.#start = request.cursor;
    this.#answer = answer;
    this.pointAt(320 - request.cursor[0], 240 - request.cursor[1]);
  }

  pointAt(x, y) {
    this.x = Math.min(640, Math.max(0, x));
    this.y = Math.min(480, Math.max(0, y));
    this.found = areaAt(this.#story, this.x, this.y) > 0;
    const slide = slideOf(this.#story);
    if (slide) this.#story.stage.panY.set((this.y - 240) * slide);
  }

  /** A step with the keys, in pixels. A tall picture goes up and down at half the speed. */
  move(x, y) {
    this.pointAt(this.x + x, this.y + (slideOf(this.#story) ? y / 2 : y));
  }

  /** Answers with what is at the point. */
  examine() {
    this.#say(areaAt(this.#story, this.x, this.y));
  }

  /** Answers that the player has seen enough. Only on a tall picture the next look begins at this point (0x2c6984). */
  leave() {
    if (slideOf(this.#story)) this.#say(-1);
    else this.#answer({ id: -1, x: this.#start[0], y: this.#start[1] });
  }

  #say(id) {
    this.#answer({ id, x: Math.round(320 - this.x), y: Math.round(240 - this.y) });
  }
}
