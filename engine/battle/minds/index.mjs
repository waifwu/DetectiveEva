// Which number is which mind (the factory 0x300640). The minds of single fights each add their line. Whoever plays
// has 1 to 10: 1 is the common one, the others are its subclasses, one for each game with controls of its own.

import { Pad } from '../pad.mjs';
import { AngelHunterMind } from './angel-hunter.mjs';
import { BacillusMind } from './bacillus.mjs';
import { BowlerMind } from './bowler.mjs';
import { BystanderMind } from './bystander.mjs';
import { CellistMind } from './cellist.mjs';
import { ComradeMind } from './comrade.mjs';
import { DuelMind } from './duel.mjs';
import { EscortMind } from './escort.mjs';
import { Eva02Mind } from './eva02.mjs';
import { KatsuragiMind } from './katsuragi.mjs';
import { KaworuMind } from './kaworu.mjs';
import { MusicAngelMind } from './music-angel.mjs';
import { MusicReiMind } from './music-rei.mjs';
import { FinalOtsuMind } from './otsu-final.mjs';
import { FirstOtsuMind } from './otsu-first.mjs';
import { PenpenMind } from './penpen.mjs';
import { PenpenCatcherMind } from './penpen-catcher.mjs';
import { PianistMind } from './pianist.mjs';
import { PinMind } from './pin.mjs';
import { PlayerMind } from './player.mjs';
import { QueueMind } from './queue.mjs';
import { ReiMind } from './rei.mjs';
import { SchoolgirlMind } from './schoolgirl.mjs';
import { SoundAngelMind } from './sound-angel.mjs';
import { SquadMind } from './squad.mjs';
import { StamperMind } from './stamper.mjs';
import { StripedAngelMind } from './striped-angel.mjs';
import { SwimmerMind } from './swimmer.mjs';
import { SwordMind } from './sword.mjs';
import { TutorialMind } from './tutorial.mjs';
import { WingmanMind } from './wingman.mjs';

const MINDS = new Map([
  [1, (owner) => new PlayerMind(owner)],
  [2, (owner) => new PlayerMind(owner, { pad: new Pad() })], // a second player. No script has him, and nobody his controller
  [3, (owner) => new PianistMind(owner)],
  [4, (owner) => new CellistMind(owner)],
  [5, (owner) => new BowlerMind(owner)],
  [6, (owner) => new SwimmerMind(owner)],
  [7, (owner) => new TutorialMind(owner)],
  [8, (owner) => new StamperMind(owner)],
  [9, (owner) => new PenpenCatcherMind(owner)],
  [10, (owner) => new SwordMind(owner)],
  [101, (owner) => new DuelMind(owner)],
  [102, (owner) => new ReiMind(owner)],
  [103, (owner) => new SchoolgirlMind(owner)],
  [104, (owner) => new MusicReiMind(owner)],
  [105, (owner) => new AngelHunterMind(owner)],
  [106, (owner) => new MusicAngelMind(owner)],
  [107, (owner) => new SoundAngelMind(owner)],
  [108, (owner) => new PinMind(owner)],
  [109, (owner) => new KaworuMind(owner)],
  [110, (owner) => new StripedAngelMind(owner)],
  [111, (owner) => new WingmanMind(owner)],
  [112, (owner) => new BacillusMind(owner)],
  [113, (owner) => new PenpenMind(owner)],
  [117, (owner) => new FirstOtsuMind(owner)],
  [119, (owner) => new BystanderMind(owner)],
  [114, (owner) => new Eva02Mind(owner)],
  [115, (owner) => new SquadMind(owner)],
  [116, (owner) => new KatsuragiMind(owner)],
  [118, (owner) => new EscortMind(owner)],
  [120, (owner) => new ComradeMind(owner)],
  [121, (owner) => new FinalOtsuMind(owner)],
  [200, (owner) => new QueueMind(owner)],
]);

/** The mind with that number for `<chrmani>`, or null. It begins to think once `Fighter.setMind` has it. */
export function makeMind(id, owner) {
  return MINDS.get(id)?.(owner) ?? null;
}
