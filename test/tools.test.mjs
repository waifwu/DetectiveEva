// How the tools for the copy of the site and for the sound behave on the command line.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';

import { HERE } from '../site.mjs';

function makeFolder(t) {
  const folder = mkdtempSync(join(tmpdir(), 'detective-test-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

const run = (args, env = {}) => spawnSync(process.execPath, args, { env: { ...process.env, ...env }, encoding: 'utf8' });

test('the copy for Pages is also made when the way to the program is a link', (t) => {
  const link = join(makeFolder(t), 'game');
  symlinkSync(HERE, link, 'junction');
  for (const place of [HERE, link]) {
    const { status, stderr } = run([join(place, 'tools', 'cloudflare.mjs'), '--nonsense']);
    assert.deepEqual([status, stderr], [1, 'Use it alone, or with --check and the address of a site.\n'], place);
  }
});

test('the sound tells once how far it is', { skip: process.platform === 'win32' }, (t) => {
  const game = makeFolder(t);
  for (const folder of ['bin', 'audio/music', 'audio/voice']) mkdirSync(join(game, folder), { recursive: true });
  for (let i = 0; i < 500; i += 1) writeFileSync(join(game, 'audio', 'voice', `${i}.flac`), '');
  writeFileSync(join(game, 'bin', 'ffmpeg'), '#!/bin/sh\nfor file; do :; done\n: > "$file"\n', { mode: 0o755 });
  const { stdout } = run([join(HERE, 'tools', 'opus.mjs')], { GAME_DIR: game, PATH: `${join(game, 'bin')}${delimiter}${process.env.PATH}` });
  assert.equal(stdout, '500 files to convert\n500 of 500\ndone\n');
});
