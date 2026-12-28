// How a sound in a fight is heard from where the camera stands (0x2b0d40, 0x2607c8). No page in here, so it runs in tests.

const NEAR = 1000; // up to here it is as loud as it gets
const FAR = 5000; // and from here on nobody hears it

/** `camera`: `{ eye, target, roll }`. Gives `{ gain, pan }`, 0 to 1, and -1 on the left to 1 on the right. */
export function hearFrom({ eye, target, roll = 0 }, [x, y, z]) {
  const way = [x - eye[0], y - eye[1], z - eye[2]];
  const distance = Math.hypot(...way);
  const gain = Math.min(1, Math.max(0, (FAR - distance) / (FAR - NEAR)));
  if (distance === 0) return { gain, pan: 0 };
  const [ax, ay, az] = target.map((to, i) => to - eye[i]);
  const flat = Math.hypot(ax, az) || 1;
  const length = Math.hypot(ax, ay, az) || 1;
  const right = [-az / flat, 0, ax / flat];
  const up = [(-ax * ay) / (flat * length), flat / length, (-az * ay) / (flat * length)];
  const [cos, sin] = [Math.cos(roll), Math.sin(roll)];
  const axis = right.map((part, i) => part * cos - up[i] * sin); // as projectPoint turns the picture
  return { gain, pan: axis.reduce((sum, part, i) => sum + part * way[i], 0) / distance };
}
