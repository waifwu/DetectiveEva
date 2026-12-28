// The swing behind `quake` and `camquake`: a push, and a spring that pulls back.

const REST = 0.0125; // slower than this in speed and pull, it has come to rest

/** One push. `offset` is how far it moves the picture now: x, y, z in the units of `power`. */
class Spring {
  constructor({ x, y, z, power, elasticity, attenuation }) {
    const length = Math.hypot(x, y, z) || 1;
    this.offset = [0, 0, 0];
    this.speed = [x, y, z].map((part) => (part / length) * power);
    this.elasticity = elasticity;
    this.attenuation = attenuation;
    this.time = 0;
    this.over = false;
  }

  /** Slow motion adds up parts of a step until there is a whole one (0x26ba80). */
  update(dt) {
    for (this.time += dt; this.time >= 1; this.time -= 1) this.#step();
  }

  /** 1/60 second. */
  #step() {
    const { offset, speed, elasticity, attenuation } = this;
    const pull = offset.map((at, i) => -at * elasticity - speed[i] * attenuation);
    for (let i = 0; i < 3; i += 1) {
      speed[i] += pull[i];
      offset[i] += speed[i];
    }
    this.over = !(Math.hypot(...speed) > REST || Math.hypot(...pull) > REST); // also once it has burst into NaN
  }
}

/** Any number of pushes at once. Their offsets add up in `offset`. */
export class Shake {
  constructor() {
    this.stop();
  }

  /** All values are needed: `quake` and `camquake` have different defaults. */
  push(values) {
    this.springs.push(new Spring(values));
  }

  stop() {
    this.springs = [];
    this.offset = [0, 0, 0];
  }

  update(dt = 1) {
    if (!this.springs.length) return;
    for (const spring of this.springs) spring.update(dt);
    this.springs = this.springs.filter(({ over }) => !over);
    this.offset = [0, 1, 2].map((i) => this.springs.reduce((sum, { offset }) => sum + offset[i], 0));
  }
}
