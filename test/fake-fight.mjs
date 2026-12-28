// A fight without fighters, for looking at the windows and for tests of the page: it has what they read, and nothing
// moves by itself. See `class Fight` in engine/battle/fight.mjs for the real one.

import { FightTalk } from '../engine/battle/talk.mjs';

/** What the Talk window reads of cmnparam, by byte offset. */
const PARAMETERS = {
  0xf0: 5, 0xf4: 0.1, 0xf8: 0.5, 0xfc: 0.05, 0x100: 90, 0x104: 5.5, 0x108: 220, 0x10c: 20, 0x230: 60,
};

const fighter = (n, more = {}) => ({
  n, id: 0, type: 5, side: 1, position: [0, 0, 0], yaw: 0, hp: 400, hpMax: 400, height: 40, held: null, thinks: true, sync: 0.431,
  syncShown() { return this.sync; },
  ...more,
});

/** `kinds`: what `<make ...>` has made, or whole entries of `fight.hud`. */
export function fakeFight({ id = 1, kinds = ['Gauge', 'Talk'], player = 101, help = [], ...more } = {}) {
  const eva = fighter(player);
  const angel = fighter(214, { type: 6, side: 2, position: [30, 0, -120], height: 60 });
  const pad = { state: {}, set(state) { this.state = state; }, step() {}, held: (name) => Boolean(pad.state[name]) };
  const arena = {
    player: eva, fighters: [eva, angel], objects: [], effects: [], pad, speed: 1,
    characters: [], place: null, fog: null, focus: null, blur: null, // what is drawn: nothing
    camera: { eye: [0, 40, 120], target: [0, 20, 0], roll: 0, fov: 36, lockTarget: null, subject: eva },
    cmn: (offset) => PARAMETERS[offset] ?? 0,
    find: (n) => arena.fighters.find((one) => one.n === n) ?? null,
  };
  const fight = {
    id, arena, help, result: 0, phase: 'fight', paused: false, frozen: false, music: null, bowling: null, tutorial: null, talk: null,
    hud: kinds.map((kind) => (typeof kind === 'string' ? { kind, bacillus: false, closing: false } : kind)),
    get canPause() { return !fight.paused && !fight.frozen; },
    pause() { if (fight.canPause) fight.paused = true; },
    resume() { fight.paused = false; },
    giveUp() { fight.result = 1; },
    /** What goes on by itself: only who is on the radio. */
    update() {
      if (!fight.paused) fight.talk?.update(1);
    },
    ...more,
  };
  arena.fight = fight;
  if (fight.hud.some(({ kind }) => kind === 'Talk')) fight.talk = new FightTalk(fight);
  return fight;
}
