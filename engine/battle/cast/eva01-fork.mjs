// Eva 01 with the tuning fork, in fights 5 and 6 (0x310c10). She strikes it against a building or on her knee, and the
// wave that comes from it finds the sound angel. Addresses are the original's, SLPM_665.74.

import { HIT, Solids } from '../../../formats/hits.mjs';
import { createMatrix, turnOf } from '../../matrix.mjs';
import { FightEffect } from '../object.mjs';
import { effectFiles } from './effect-files.mjs';
import { Eva01 } from './eva01.mjs';

const FORK = 402;
const WAVE = 403;
const HAND = 701;
const STRUCK = { building: 1, knee: 2 }; // the values of her clips 501 and 502, and the clips of the wave

const hand = createMatrix();

/** An effect by its number, but drawn like a figure, with an outline (0x2f4050). */
export class Fork extends FightEffect {
  constructor(world, options) {
    super(world, options);
    Object.assign(this.files, { inks: world.assets.inks(this.n), paints: world.assets.paints(this.n) });
  }
}

export class Eva01WithFork extends Eva01 {
  #fork = this.world.create({ n: FORK });
  #files = effectFiles(this.world.assets, WAVE, [STRUCK.building, STRUCK.knee]); // so that they are here in time

  /** 0x310d50. */
  get loading() { return super.loading || this.#fork.loading || this.#files.some(({ ready }) => !ready); }

  catchUp() {
    this.#fork.catchUp();
    super.catchUp();
  }

  /** It hangs on her hand (0x310dc0), and comes into the world with her. */
  placeShapes() {
    super.placeShapes();
    this.#carry();
    const { characters } = this.world;
    if (!characters.includes(this.#fork) && characters.includes(this)) characters.push(this.#fork);
  }

  #carry() {
    if (!this.nodeMatrix(hand, HAND)) return;
    this.#fork.turnLike(turnOf([0, 0, 0, 1], hand));
    this.#fork.move({ x: hand[12], y: hand[13], z: hand[14] });
    this.#fork.placeShapes();
  }

  /** 0x310ee0. */
  onEvent(event) {
    if (event.type !== 'value') {
      super.onEvent(event);
      return;
    }
    this.#carry();
    if (event.value === STRUCK.knee || (event.value === STRUCK.building && this.#touchesBuilding())) this.#ring(event.value);
  }

  #touchesBuilding() {
    const { place } = this.world;
    if (!place?.hits) return false;
    const buildings = new Solids(place.hits, HIT.building);
    buildings.place(place.frames);
    return this.#fork.shapes.touch(buildings) !== null;
  }

  #ring(slot) {
    const [x, y, z] = this.#fork.position;
    const wave = this.world.makeEffect(WAVE, { once: true, owner: this });
    wave.enqueue({ slot });
    wave.move({ x, y, z });
  }
}
