// node test/fight-trace.mjs FIGHT FRAMES [INPUTFILE] [--script] [--effects] [--seed=1] [--shared=N] [--log] > mine.jsonl
// Runs one fight of the rewrite and writes one JSON object per step, with the same options, the same `t` and the
// same fields as the tool that runs the original's own code. So the two can be compared line by line.
//
// t = 0 is the first step in the phase "fight"; with --script it is the first step of start.txt. The input of an
// input file (see `parseInput` in engine/battle/pad.mjs) begins at t = 1. --shared is the start of the random
// numbers that are only for the eye (0x48a07c).

import { readFileSync, writeSync } from 'node:fs';

import { READY } from '../engine/battle/fight.mjs';
import { degreesOf } from '../engine/matrix.mjs';
import { Stage } from '../engine/stage.mjs';
import { Story } from '../engine/story.mjs';
import { readExtras } from '../extras.mjs';
import { createAssets } from './assets.mjs';
import { Clock } from './clock.mjs';
import { picture, readScript } from './files.mjs';

const RADIAN = Math.PI / 180;
const FIGHTER = 4;
const OBJECT = 3;
const EVA01 = 101;
const FEELER = 301; // the arms of 213, effects with a body
const LONGEST_START = 20000; // steps for start.txt
const USAGE = 'node test/fight-trace.mjs FIGHT FRAMES [INPUTFILE] [--script] [--effects] [--seed=N] [--shared=N] [--log]';

const round = (x) => Math.round(x * 1e5) / 1e5;
const vector = (numbers) => (numbers ? [...numbers].map(round) : null);
const numberOf = (one) => one?.n;

function describe(one) {
  const out = {
    number: one.n, type: one.type, set: one.set, side: one.side ?? 0,
    pos: vector(one.position), yaw: round(degreesOf(one.turn).y * RADIAN),
  };
  if (one.type < OBJECT && one.n !== FEELER) return out;
  Object.assign(out, { hp: one.hp, vel: one.body && vector(one.velocity), holder: numberOf(one.holder) });
  if (one.type < FIGHTER) return out;
  Object.assign(out, {
    air: one.air, state: one.state, slot: one.slot,
    next: [one.nextState, one.nextSlot], then: [one.thenState, one.thenSlot],
    stance: one.stance, technique: one.technique,
    clip: one.clip ? { frame: round(one.clip.frame), speed: round(one.clip.speed) } : undefined,
    held: numberOf(one.held), dying: one.death ? true : undefined, mindOff: one.mindOff || undefined,
  });
  if (one.n === EVA01) out.sync = [round(one.sync), round(one.syncTarget)];
  return out;
}

function describeCamera(camera) {
  if (!camera) return null;
  const { eye, target } = camera.view ?? camera; // where it stands now, not what is drawn
  return {
    eye: vector(eye), target: vector(target), roll: round(camera.roll ?? 0), fov: round(camera.fov),
    follow: numberOf(camera.subject) ?? null, lock: numberOf(camera.lockTarget) ?? null,
  };
}

/** One line of the trace. The arms of 213 follow it, as they do there. */
export function record(story, { effects = false } = {}) {
  const { battle, world } = story;
  if (!battle) return { phase: null, player: null, chars: [], camera: null };
  const kinds = [(one) => one.type >= FIGHTER, (one) => one.type === OBJECT];
  if (effects) kinds.push((one) => one.type === 2 && one.n !== FEELER, (one) => one.type === 1);
  return {
    phase: battle.phase === 'end' ? 'fight' : battle.phase, // the original has no word for the end
    player: numberOf(world.player) ?? null,
    chars: kinds.flatMap((fits) => world.characters.filter(fits)).flatMap((one) => [one, ...(one.arms ?? [])]).map(describe),
    camera: describeCamera(world.camera),
  };
}

/** A story that stands before the first step of a fight. */
export function startFight(id, { seed = 1, shared, log } = {}) {
  READY.add(id);
  const audio = new Clock();
  const story = new Story({
    script: (path) => (path === 'adv/trace' ? `<battle ${id}>` : readScript(path)),
    stage: new Stage(picture),
    audio,
    assets: createAssets(),
    lines: readExtras().lines,
    random: shared === undefined ? () => 0.3 : () => shared / 2 ** 32,
    seed,
    listen: (event, detail) => { if (log && event !== 'command') log(event, detail); },
  });
  story.start({ name: 'trace' });
  while (!story.inCutscene) story.update();
  return story;
}

export function step(story) {
  story.update();
  story.audio.now += 1;
}

async function main(words) {
  const options = Object.fromEntries(words.filter((word) => word.startsWith('--')).map((word) => {
    const [name, value = true] = word.slice(2).split('=');
    return [name, value];
  }));
  const [fight, frames, inputFile] = words.filter((word) => !word.startsWith('--'));
  if (!(Number(fight) > 0) || !(Number(frames) >= 0)) {
    console.error(USAGE);
    process.exit(2);
  }
  const { parseInput, padAt } = inputFile ? await import('../engine/battle/pad.mjs') : {};
  const rules = inputFile ? parseInput(readFileSync(inputFile, 'utf8')) : null;
  const story = startFight(Number(fight), {
    seed: Number(options.seed ?? 1),
    shared: options.shared === undefined ? undefined : Number(options.shared) >>> 0,
    log: options.log ? (event, detail) => console.error(event, JSON.stringify(detail)) : null,
  });
  const started = performance.now();
  let steps = 0;
  if (options.script) step(story);
  else {
    while (story.battle?.phase === 'script') {
      step(story);
      steps += 1;
      if (steps > LONGEST_START) throw new Error(`start.txt does not end, at ${story.location}`);
    }
  }
  const write = (t) => writeSync(1, `${JSON.stringify({ t, ...record(story, { effects: Boolean(options.effects) }) })}\n`);
  write(0);
  for (let t = 1; t <= Number(frames); t += 1) {
    if (rules) story.battle?.arena.pad.set(padAt(rules, t));
    step(story);
    write(t);
  }
  const seconds = (performance.now() - started) / 1000;
  console.error(`${Number(frames) + steps} steps, ${seconds.toFixed(1)} s, ${process.memoryUsage().rss >> 20} MB`);
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) await main(process.argv.slice(2));
