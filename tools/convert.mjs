// Converts the disc's 3D models to .glb files. Run with --help to see how.

import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { ROOT_BONE, readAnimations } from '../formats/animation.mjs';
import { readCurves } from '../formats/curves.mjs';
import { readModel } from '../formats/model.mjs';
import { readInks, readPaints } from '../formats/toon.mjs';
import { clipsOfPlace, toGlb } from './glb.mjs';

const HERE = fileURLToPath(import.meta.url);
const PROJECT = join(dirname(HERE), '..', '..');
const MOST_WORKERS = 4;

const HELP = `Converts the game's 3D models to .glb files, which Blender and most 3D viewers open.

  node tools/convert.mjs [WHAT ...] [--out FOLDER] [--game FOLDER] [--list]

WHAT            What to convert. Leave it out to convert everything.
                  chr         all characters, props and effects
                  map         all places
                  win         all windows and menus
                  chr/001     one model
--out FOLDER    Where to put the files. Default: "converted", next to this project.
--game FOLDER   The extracted game. Default: the one that GAME_DIR names, or
                "Meitantei Evangelion", next to this project.
--list          Only show which models there are.
--help          Show this text.

One file holds one model with its textures and all of its clips. A clip called
a01_004 is number 4 of the animation set a01. Places have a clip called "loop".
What .glb files have no place for, such as outlines and glow, is noted in "extras"
("Custom Properties" in Blender). The game folder is only read, never changed.
`;

/** Where the three kinds of models are, from the folder `d` of the disc. */
const KINDS = {
  chr: { title: 'characters, props and effects', file: (n) => join('chr', n, 'mod', `${n}.rp2`) },
  map: { title: 'places', file: (n) => join('map', n, `${n}.rp2`) },
  win: { title: 'windows', file: (n) => join('win', n, 'mod', `${n}.rp2`) },
};

/** A mistake in how the program was called. Shown without a stack. */
class UsageError extends Error {}

/** The folder with the 3D files inside the extracted game. */
export function dataFolder(game) {
  const data = join(game, 'data', 'DATA01', 'd');
  if (!existsSync(join(data, 'chr'))) {
    throw new UsageError(`There is no extracted game in ${game}. Name its folder with --game.`);
  }
  return data;
}

/** All models as `chr/001`. */
export function listModels(data) {
  return Object.entries(KINDS).flatMap(([kind, { file }]) => {
    const folder = join(data, kind);
    if (!existsSync(folder)) return [];
    return readdirSync(folder).sort()
      .filter((n) => /^\d{3}$/.test(n) && existsSync(join(data, file(n))))
      .map((n) => `${kind}/${n}`);
  });
}

function pickModels(all, wanted) {
  if (!wanted.length) return all;
  const picked = new Set(wanted.flatMap((what) => {
    const found = all.filter((name) => name === what || name.startsWith(`${what}/`));
    if (!found.length) throw new UsageError(`There is no model "${what}". Try --list.`);
    return found;
  }));
  return all.filter((name) => picked.has(name));
}

const readIfThere = (file, reader) => (existsSync(file) ? reader(readFileSync(file)) : undefined);

/**
 * The clips beside a character or window: `a01/001_004.rp2` is `a01_004`. Files with another
 * character's number keep it (`a54_007_003`), and those outside the sets have only their own name.
 */
function readClips(folder, n) {
  const sets = readdirSync(folder).filter((name) => /^a\d\d$/.test(name)).sort();
  return ['', ...sets].flatMap((set) => readdirSync(join(folder, set))
    .filter((file) => file.endsWith('.rp2')).sort()
    .map((file) => {
      const stem = basename(file, '.rp2');
      const slot = stem.startsWith(`${n}_`) ? stem.slice(n.length + 1) : stem;
      return {
        name: set ? `${set}_${slot}` : stem,
        animations: readAnimations(readFileSync(join(folder, set, file))),
        curves: readIfThere(join(folder, set, `${stem}.han`), readCurves),
      };
    })
    .filter(({ animations }) => animations.length));
}

/**
 * The bone that carries the whole figure has size 1 in the game, even where the files say 2.54:
 * its place is taken out in every step, and its matrix made anew without a size (0x2889e0, 0x29cea0).
 */
function dropRootSize({ clumps }, clips) {
  const isRoot = ({ name }) => name.toLowerCase() === 'rootbox';
  const { frames = [], bones = [] } = clumps.find(isRoot) ?? {};
  const root = bones.findIndex(({ id }) => id === ROOT_BONE);
  if (root < 0) return;
  const { matrix } = frames.find(({ bone }) => bone === ROOT_BONE);
  for (const row of [0, 3, 6]) {
    const size = Math.hypot(...matrix.slice(row, row + 3));
    for (let i = row; i < row + 3; i += 1) matrix[i] /= size;
  }
  for (const { tracks } of clips.flatMap(({ animations }) => animations).filter(isRoot)) if (tracks[root]) tracks[root].scales = null;
}

/** Pictures of one pixel in a window stand for a file in `win/tex` with their name (0x349d00). */
const windowPicture = (data) => (name, texture) => (/^\d{3}$/.test(name) && !(texture?.width > 1)
  ? readIfThere(join(data, 'win', 'tex', `${name}.png`), (png) => png)
  : null);

/** Converts one model, such as `chr/001`. Gives what `toGlb` gives. */
export function convertModel(data, name) {
  const [kind, n] = name.split('/');
  const file = join(data, KINDS[kind].file(n));
  const bytes = readFileSync(file);
  const model = readModel(bytes);
  const beside = (ending, reader) => readIfThere(file.replace(/\.rp2$/, ending), reader);
  if (kind === 'map') {
    return toGlb({ name, model, clips: clipsOfPlace(model, readAnimations(bytes), beside('.han', readCurves)) });
  }
  const clips = readClips(join(data, kind, n), n);
  dropRootSize(model, clips);
  if (kind === 'win') return toGlb({ name, model, clips, twoSided: true, picture: windowPicture(data) });
  return toGlb({ name, model, clips, inks: beside('.ink', readInks), paints: beside('.pnt', readPaints) });
}

/** The real place of a path, following links in the part of it that exists. */
function realPlace(path) {
  if (existsSync(path)) return realpathSync.native(path);
  const parent = dirname(path);
  return parent === path ? path : join(realPlace(parent), basename(path));
}

const isInside = (path, folder) => {
  const way = relative(realPlace(folder), realPlace(path));
  return way === '' || !(way === '..' || way.startsWith(`..${sep}`) || resolve(way) === way);
};

/** Written under another name first, so that a stopped run leaves no half models behind. If the disk is full, that one goes, too. */
function writeModel(out, name, bytes) {
  const file = join(out, `${name}.glb`);
  mkdirSync(dirname(file), { recursive: true });
  try {
    writeFileSync(`${file}.part`, bytes);
    renameSync(`${file}.part`, file);
  } catch (error) {
    rmSync(`${file}.part`, { force: true });
    throw error;
  }
}

function work({ data, out }) {
  parentPort.on('message', (name) => {
    try {
      const { bytes, counts, leftOut } = convertModel(data, name);
      writeModel(out, name, bytes);
      parentPort.postMessage({ name, size: bytes.length, counts, leftOut });
    } catch (error) {
      parentPort.postMessage({ name, error: error.message });
    }
  });
}

const count = (n, one, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
const inUnits = (size) => (size < 1e6 ? `${Math.ceil(size / 1e3)} kB` : `${(size / 1e6).toFixed(1)} MB`);

function report({ name, error, size, counts }) {
  if (error) console.log(`${name}  failed: ${error}`);
  else console.log(`${name}  ${count(counts.animations, 'clip')}, ${count(counts.textures, 'texture')}, ${inUnits(size)}`);
}

/** One model in one worker. A worker that stops gives an error, and is of no use afterwards. */
function ask(worker, name) {
  return new Promise((done) => {
    const answer = (result) => {
      worker.off('message', answer).off('error', stopped);
      done(result);
    };
    const stopped = (error) => answer({ name, error: error.message, stopped: true });
    worker.on('message', answer).on('error', stopped);
    worker.postMessage(name);
  });
}

/** Shares the models out to the workers. Gives one result for each. */
async function convertAll(names, options) {
  const waiting = [...names];
  const results = [];
  const run = async () => {
    let worker = null;
    while (waiting.length) {
      worker ??= new Worker(HERE, { workerData: options });
      const result = await ask(worker, waiting.shift());
      results.push(result);
      report(result);
      if (result.stopped) worker = null;
    }
    await worker?.terminate();
  };
  await Promise.all(Array.from({ length: Math.min(MOST_WORKERS, availableParallelism(), names.length) }, run));
  return results;
}

function summarize(results, out, seconds) {
  const done = results.filter(({ error }) => !error);
  const failed = results.filter(({ error }) => error);
  const total = (what) => done.reduce((sum, { counts }) => sum + counts[what], 0);
  const leftOut = done.flatMap(({ name, leftOut: clips }) => clips.map((clip) => `${name} ${clip}`)).sort();
  const size = done.reduce((sum, one) => sum + one.size, 0);
  const parts = [
    count(done.length, 'model'), count(total('animations'), 'clip'), count(total('textures'), 'texture'), inUnits(size),
  ];
  console.log(`\n${parts.join(', ')} in ${seconds.toFixed(1)} seconds`);
  console.log(`The files are in ${out}`);
  if (leftOut.length) {
    console.log(`Left out: ${count(leftOut.length, 'clip')} made for another skeleton, which the game can't show either:`);
    for (const clip of leftOut) console.log(`  ${clip}`);
  }
  if (failed.length) console.log(`Failed: ${failed.map(({ name }) => name).join(', ')}`);
}

function showList(names) {
  for (const [kind, { title }] of Object.entries(KINDS)) {
    const own = names.filter((name) => name.startsWith(`${kind}/`));
    if (!own.length) continue;
    console.log(`${kind}: ${own.length} ${title}`);
    for (let i = 0; i < own.length; i += 8) console.log(`  ${own.slice(i, i + 8).join('  ')}`);
  }
}

function readArguments(args) {
  try {
    return parseArgs({
      args,
      allowPositionals: true,
      options: {
        out: { type: 'string' },
        game: { type: 'string' },
        list: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (error) {
    throw new UsageError(`${error.message}\nTry --help.`);
  }
}

/** Gives the program's exit code. */
async function main(args) {
  const { values, positionals } = readArguments(args);
  if (values.help) {
    console.log(HELP);
    return 0;
  }
  const game = resolve(values.game ?? process.env.GAME_DIR ?? join(PROJECT, 'Meitantei Evangelion'));
  const data = dataFolder(game);
  const names = pickModels(listModels(data), positionals.map((what) => what.replace(/\/+$/, '')));
  if (values.list) {
    showList(names);
    return 0;
  }
  const out = resolve(values.out ?? join(PROJECT, 'converted'));
  if ([out, ...Object.keys(KINDS).map((kind) => join(out, kind))].some((folder) => isInside(folder, game))) {
    throw new UsageError('The files must not go into the game folder. Name another one with --out.');
  }
  const start = performance.now();
  const results = await convertAll(names, { data, out });
  summarize(results, out, (performance.now() - start) / 1000);
  return results.some(({ error }) => error) ? 1 : 0;
}

if (!isMainThread && workerData?.out) {
  work(workerData);
} else if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(HERE)) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    console.error(error.message);
    process.exitCode = 1;
  }
}
