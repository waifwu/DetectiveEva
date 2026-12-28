// Which class a character of a fight has, by its number and the words of `<chrmake>` (the factory 0x2f6ed0). The
// first line that fits wins. Whatever has no line of its own is a plain fighter, thing or effect.

import { Character, typeOf } from '../figure.mjs';
import { Bacillus } from './cast/bacillus.mjs';
import { Piano, ScorersDesk } from './cast/breaking.mjs';
import { Cellist } from './cast/cellist.mjs';
import { Eva01 } from './cast/eva01.mjs';
import { Eva01WithBacillus } from './cast/eva01-bacillus.mjs';
import { Eva01InBowling } from './cast/eva01-bowling.mjs';
import { Eva01WithFork, Fork } from './cast/eva01-fork.mjs';
import { Eva01InTutorial } from './cast/eva01-tutorial.mjs';
import { Eva02 } from './cast/eva02.mjs';
import { Feeler } from './cast/feelers.mjs';
import { Hammer } from './cast/hammer.mjs';
import { Katsuragi } from './cast/katsuragi.mjs';
import { Kaworu } from './cast/kaworu.mjs';
import { MusicAngel } from './cast/music-angel.mjs';
import { FinalOtsu } from './cast/otsu-final.mjs';
import { Otsu } from './cast/otsu.mjs';
import { Penpen } from './cast/penpen.mjs';
import { PenpenCatcher } from './cast/penpen-catcher.mjs';
import { Pin, PinRay } from './cast/pin.mjs';
import { Rei } from './cast/rei.mjs';
import { Schoolgirl } from './cast/schoolgirl.mjs';
import { Shinji } from './cast/shinji.mjs';
import { Sign } from './cast/sign.mjs';
import { SoundAngel } from './cast/sound-angel.mjs';
import { StripedAngel } from './cast/striped-angel.mjs';
import { Swimmer } from './cast/swimmer.mjs';
import { Unmovable } from './cast/unmovable.mjs';
import { Fighter } from './fighter.mjs';
import { FightEffect, FightObject, SoftObject } from './object.mjs';

const SHINJI = 1;
const REI = 2;
const KAWORU = 4;
const SWIMMER = 5; // Shinji without clothes
const CELLIST = 6; // Shinji again
const EVA01 = 101;
const EVA02 = 105;
const EVA03 = 103;
const OTSU = 106;
const FINAL_OTSU = 107;
const STRIPED_ANGEL = 201;
const PIANOS = [202, 207]; // from and to: stages of the same thing
const SCORERS_DESKS = [208, 212];
const SCHOOLGIRL = 213;
const SOUND_ANGEL = 214;
const BACILLUS = 217;
const KATSURAGI = 218;
const PENPEN = 219;
const FEELER = 301;
const HAMMER = 302;
const PIN = 303;
const FORK = 402;
const PIN_RAY = 407;
const SIGNS = new Set([311, 312, 313, 315]);
const WITH_RECORD = 3; // the types from here up have a line in the table of characters

const isOf = ([first, last], n) => first <= n && n <= last;

/** `[test({ n, words, arena, rec }), class]` */
const CLASSES = [
  [({ n, words }) => n === EVA01 && words.has('fork'), Eva01WithFork],
  [({ n, words }) => n === EVA01 && words.has('tutorial'), Eva01InTutorial],
  [({ n, words }) => n === EVA01 && words.has('bacillus'), Eva01WithBacillus],
  [({ n, arena }) => n === EVA01 && arena.fight?.bowling, Eva01InBowling],
  [({ n }) => n === EVA01, Eva01],
  [({ n }) => n === EVA02, Eva02],
  [({ n, words }) => n === EVA03 && words.has('weightmax'), Unmovable],
  [({ n, words }) => n === SHINJI && words.has('penpen'), PenpenCatcher],
  [({ n }) => n === SHINJI, Shinji],
  [({ n }) => n === REI, Rei],
  [({ n }) => n === KAWORU, Kaworu],
  [({ n }) => n === SWIMMER, Swimmer],
  [({ n }) => n === CELLIST, Cellist],
  [({ n }) => n === OTSU, Otsu],
  [({ n }) => n === FINAL_OTSU, FinalOtsu],
  [({ n }) => n === STRIPED_ANGEL, StripedAngel],
  [({ n }) => isOf(PIANOS, n), Piano],
  [({ n }) => isOf(SCORERS_DESKS, n), ScorersDesk],
  [({ n }) => n === SCHOOLGIRL, Schoolgirl],
  [({ n, arena }) => n === SOUND_ANGEL && arena.fight?.music, MusicAngel],
  [({ n }) => n === SOUND_ANGEL, SoundAngel],
  [({ n }) => n === BACILLUS, Bacillus],
  [({ n }) => n === KATSURAGI, Katsuragi],
  [({ n }) => n === PENPEN, Penpen],
  [({ n }) => n === FEELER, Feeler],
  [({ n }) => n === HAMMER, Hammer],
  [({ n }) => n === PIN, Pin],
  [({ n }) => n === PIN_RAY, PinRay],
  [({ n }) => n === FORK, Fork],
  [({ n }) => SIGNS.has(n), Sign],
  [({ n, rec }) => typeOf(n) === 3 && rec?.springK > 0, SoftObject],
];

const PLAIN = [null, Character, FightEffect, FightObject, Fighter, Fighter, Fighter]; // by type

/** `words`: those of `<chrmake>`, a Set. */
export function classOf({ n, words = new Set(), arena }) {
  const rec = arena.assets.traits().data?.get(n);
  if (typeOf(n) >= WITH_RECORD && !rec) return Character; // no fight without the numbers for it
  return CLASSES.find(([fits]) => fits({ n, words, arena, rec }))?.[1] ?? PLAIN[typeOf(n)];
}
