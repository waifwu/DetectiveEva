// What `<btlstate>` takes along from one fight to the next (0x30a890 to 0x30aab0): in fights 5 and 6 with the
// sound angel, and through the three parts of the bowling, 10, 21 and 11. The cutscenes between don't touch it.

const EVA01 = 101;
const EVA00 = 104;

const stateOf = ({ hp, sync, syncTarget, position }) => ({ hp, sync, syncTarget, position: [...position] });

export class Carry {
  #mode = null;
  #held = null;

  /** The story says which fights are coming: 'sound' or 'bowling'. */
  prepare(mode) {
    this.#mode = mode;
  }

  /** What was given to `prepare`, or null. */
  get mode() {
    return this.#mode;
  }

  drop() {
    this.#mode = null;
    this.#held = null;
  }

  /** A fight that the player gave up hands nothing on, so the next one starts afresh. */
  capture({ arena, bowling, givenUp }) {
    if (!this.#mode) return;
    this.#held = null;
    const eva = arena.find(EVA01, -1);
    if (!eva || givenUp) return;
    this.#held = { eva: stateOf(eva) };
    if (this.#mode === 'bowling') {
      this.#held.way = bowling?.way ?? 0;
      return;
    }
    const friend = arena.find(EVA00, -1);
    if (friend) this.#held.friend = stateOf(friend);
  }

  /** Works once. */
  restore({ arena, bowling }) {
    if (!this.#held) return;
    const { eva, friend, way } = this.#held;
    this.#held = null;
    this.#give(arena.find(EVA01, -1), eva);
    if (way !== undefined) bowling?.setWay(way);
    else this.#give(arena.find(EVA00, -1), friend);
  }

  #give(fighter, state) {
    if (!fighter || !state) return;
    fighter.hp = state.hp;
    fighter.hpFraction = 0;
    if (fighter.n === EVA01) Object.assign(fighter, { sync: state.sync, syncTarget: state.syncTarget });
    if (this.#mode === 'sound') fighter.move({ x: state.position[0], y: state.position[1], z: state.position[2] });
  }
}
