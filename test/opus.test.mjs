// tools/opus.mjs, with a program in the place of ffmpeg that does what the test wants.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';

import { HERE } from '../site.mjs';

test('sound that ffmpeg hasn\'t finished is made anew the next time', { skip: process.platform === 'win32' }, (t) => {
  const game = mkdtempSync(join(tmpdir(), 'detective-test-'));
  t.after(() => rmSync(game, { recursive: true, force: true }));
  const voices = join(game, 'audio', 'voice');
  for (const folder of [voices, join(game, 'audio', 'music'), join(game, 'bin')]) mkdirSync(folder, { recursive: true });
  writeFileSync(join(voices, 'a.flac'), 'flac');
  /** It writes `sound` into its last argument, the file to make, and then ends in its own way. */
  const convert = (sound, end) => {
    writeFileSync(join(game, 'bin', 'ffmpeg'), `#!/bin/sh\nfor file; do :; done\nprintf ${sound} > "$file"\n${end}\n`, { mode: 0o755 });
    const env = { ...process.env, GAME_DIR: game, PATH: `${join(game, 'bin')}${delimiter}${process.env.PATH}` };
    return spawnSync(process.execPath, [join(HERE, 'tools', 'opus.mjs')], { env, encoding: 'utf8' });
  };
  for (const end of ['exit 1', 'kill -KILL $$', 'kill -HUP $$']) {
    const { status, stderr } = convert('half', end);
    assert.notEqual(status, 0, end);
    assert.match(stderr, /ffmpeg couldn't convert .*a\.flac/, end);
    assert.deepEqual(readdirSync(voices), ['a.flac'], end);
  }
  assert.equal(convert('whole', 'exit 0').status, 0);
  assert.deepEqual(readdirSync(voices), ['a.flac', 'a.opus']);
  assert.equal(readFileSync(join(voices, 'a.opus'), 'utf8'), 'whole');
});
