// Makes the voices and the music small: every FLAC of theirs gets a file with Opus sound beside it, which is what the
// game plays.
// Run with: node tools/opus.mjs   (needs ffmpeg). It goes on where it stopped, and leaves the FLACs alone.
//
// The effects stay as they are. They are small, and some go round and round: Opus changes the ends a little, and one
// would hear where they meet.
//
// The music is in WebM files. It streams, and of an .opus file that streams Safari only guesses the length, up to 51
// seconds wrong. (Of an MP4 file Chrome leaves out the first 6.5 ms.) The voices are loaded whole, and then all is well.

import { spawn } from 'node:child_process';
import { existsSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';

import { GAME } from '../test/files.mjs';

const KINDS = {
  music: { rate: '160k', ending: '.webm', container: ['-f', 'webm'] },
  voice: { rate: '64k', ending: '.opus', container: ['-f', 'ogg'] },
};
const MOST_AT_ONCE = 6;

const jobs = Object.entries(KINDS).flatMap(([folder, { rate, ending, container }]) => {
  const path = join(GAME, 'audio', folder);
  return readdirSync(path)
    .filter((name) => name.endsWith('.flac'))
    .map((name) => ({ from: join(path, name), to: join(path, name.replace(/\.flac$/, ending)), rate, container }))
    .filter(({ to }) => !existsSync(to));
});

/** Under another name until it is whole. */
const convert = ({ from, to, rate, container }) => new Promise((resolve, reject) => {
  const part = `${to}.part`;
  const ffmpeg = spawn('ffmpeg', [
    '-nostdin', '-v', 'error', '-y', '-i', from, '-map_metadata', '-1',
    '-c:a', 'libopus', '-b:a', rate, '-vbr', 'on', '-compression_level', '10', ...container, part,
  ], { stdio: ['ignore', 'ignore', 'inherit'] });
  ffmpeg.on('error', reject);
  ffmpeg.on('close', (code) => {
    if (code !== 0) { // null if something has killed it
      rmSync(part, { force: true });
      reject(new Error(`ffmpeg couldn't convert ${from}`));
      return;
    }
    renameSync(part, to);
    resolve();
  });
});

const total = jobs.length;
let done = 0;
console.log(`${total} files to convert`);
await Promise.all(Array.from({ length: Math.min(MOST_AT_ONCE, availableParallelism()) }, async () => {
  while (jobs.length) {
    await convert(jobs.shift());
    done += 1;
    if (done % 500 === 0) console.log(`${done} of ${total}`);
  }
}));
console.log('done');
