// The apps for the Mac, for Windows and for Android: what can be tried without building them.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { SWAP, isNewer, makeStage, readRelease } from '../desktop/mac-update.mjs';
import { serve } from '../desktop/serve.mjs';
import { TEXTS, Words, pick } from '../desktop/texts.mjs';
import { HERE, TYPES } from '../site.mjs';
import { LANGUAGES } from '../web/language.mjs';

const read = (...path) => readFileSync(join(HERE, ...path), 'utf8');
const JAVA = ['android', 'app', 'src', 'main', 'java', 'date', 'ayanami', 'detective'];

function makeFolder(t, files) {
  const folder = mkdtempSync(join(tmpdir(), 'detective-test-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(folder, name, '..'), { recursive: true });
    writeFileSync(join(folder, name), text);
  }
  return folder;
}

test('the desktop app gives out the files of the site as a server does', async (t) => {
  const folder = makeFolder(t, { 'site/play.html': '<p>', 'site/a b#1~2.opus': '0123456789', 'site/3d/x.rp2': 'model', 'secret.txt': 'no' });
  const ask = async (path, options) => {
    const answer = await serve(new Request(`detective://app${path}`, options), join(folder, 'site'));
    return { status: answer.status, text: await answer.text(), of: (name) => answer.headers.get(name) };
  };
  const page = await ask('/play?es');
  assert.deepEqual([page.status, page.text, page.of('content-type'), page.of('x-size')], [200, '<p>', 'text/html; charset=utf-8', '3']);
  const name = `/${encodeURIComponent('a b#1~2.opus')}`;
  assert.deepEqual([(await ask(name)).text, (await ask(name)).of('content-type')], ['0123456789', 'audio/ogg']);
  assert.equal((await ask('/3d/x.rp2')).text, 'model'); // a kind of the game's own
  for (const [range, status, text, part] of [
    ['bytes=2-4', 206, '234', 'bytes 2-4/10'], ['bytes=7-', 206, '789', 'bytes 7-9/10'], ['bytes=-2', 206, '89', 'bytes 8-9/10'],
    ['bytes=5-99', 206, '56789', 'bytes 5-9/10'], ['bytes=10-', 416, '', 'bytes */10'], ['bytes=-', 416, '', 'bytes */10'],
  ]) {
    const answer = await ask(name, { headers: { range } });
    assert.deepEqual([answer.status, answer.text, answer.of('content-range')], [status, text, part], range);
  }
  const head = await ask(name, { method: 'HEAD' });
  assert.deepEqual([head.status, head.text, head.of('content-length')], [200, '', '10']);
  for (const path of ['/', '/none.png', '/3d', '/../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt', '/..%5csecret.txt', '/play%00']) assert.equal((await ask(path)).status, 404, path);
  assert.equal((await ask('/play', { method: 'POST' })).status, 405);
});

test('both apps open the game itself, and leave the front page out', () => {
  assert.match(read('desktop', 'main.mjs'), /loadURL\(`\$\{ORIGIN\}\/play`\)/);
  assert.match(read(...JAVA, 'Site.java'), /GAME = "https:\/\/" \+ HOST \+ "\/play"/);
  assert.match(read(...JAVA, 'MainActivity.java'), /loadUrl\(Site\.GAME\)/);
  for (const name of ['index.html', 'front.css', 'front.mjs']) {
    assert.match(read('desktop', 'electron-builder.yml'), new RegExp(`"!(web/)?${name}"`));
    assert.ok(read('android', 'app', 'build.gradle').includes(`:!${name}`));
  }
});

test('the Android app stores pictures and sound as they are, for it can only give out parts of such files', () => {
  const [, stored] = /^ +noCompress (.*)$/m.exec(read('android', 'app', 'build.gradle'));
  const media = Object.entries(TYPES).filter(([, type]) => /^(audio|image)\//.test(type)).map(([kind]) => `'${kind.slice(1)}'`);
  assert.deepEqual(stored.split(', ').toSorted(), media.toSorted());
});

test('the package of the desktop app has all files of its program', () => {
  const packed = [...read('desktop', 'electron-builder.yml').matchAll(/^ {2}- ([\w-]+\.\w+)$/gm)].map(([, name]) => name);
  const own = readdirSync(join(HERE, 'desktop')).filter((name) => /\.mjs$|^preload|^package\.json$/.test(name));
  assert.deepEqual(packed.toSorted(), own.toSorted());
});

test('the words of the apps are there in every language, with the same places to fill', () => {
  const shape = (words) => Object.fromEntries(Object.entries(words).map(([name, text]) => [name, [...text.matchAll(/\{\d\}|%\d\$[sd]/g)].map(String).toSorted()]));
  assert.deepEqual(Object.keys(TEXTS).toSorted(), [...LANGUAGES].toSorted());
  for (const language of LANGUAGES) assert.deepEqual(shape(TEXTS[language]), shape(TEXTS.en), language);
  const android = (folder) => shape(Object.fromEntries([...read('android', 'app', 'src', 'main', 'res', folder, 'strings.xml').matchAll(/<string name="(\w+)">(.*?)<\/string>/g)].map(([, name, text]) => [name, text])));
  const english = android('values');
  for (const folder of ['values-es', 'values-ja']) assert.deepEqual(android(folder), english, folder);
  const used = new Set([...read(...JAVA, 'Updater.java'), ...read(...JAVA, 'MainActivity.java')].join('').matchAll(/R\.string\.(\w+)/g).map(([, name]) => name));
  assert.deepEqual([...used].toSorted(), Object.keys(english).toSorted());

  assert.deepEqual([['es-MX', 'en'], ['ja'], ['fr', 'es-ES'], ['de'], []].map(pick), ['es', 'ja', 'es', 'en', 'en']);
  const words = new Words();
  words.language = 'es';
  assert.equal(words.say('loading', '1.2.0', 40), 'Descargando la versión 1.2.0 (40 %)');
});

test('a version is newer only if it comes later', () => {
  for (const [a, b] of [['1.0.1', '1.0.0'], ['1.0.10', '1.0.9'], ['2.0.0', '1.9.9'], ['1.1', '1.0.9']]) {
    assert.deepEqual([isNewer(a, b), isNewer(b, a)], [true, false], a);
  }
  for (const [a, b] of [['1.0.0', '1.0.0'], ['1.0', '1.0.0'], ['', '1.0.0'], ['2.0.0-beta', '1.0.0']]) assert.equal(isNewer(a, b), false, a);
  for (const bad of ['2..0', '2.0.0.1', '2.0.1-beta.1', '2.0.+1', '2.1.invalid', '2.1.0+build']) {
    assert.equal(isNewer(bad, '1.0.0'), false, bad);
    assert.equal(isNewer('3.0.0', bad), false, bad);
  }
});

test('the Mac app reads which disk image is the newest', () => {
  const text = "version: 1.0.1\nfiles:\n  - url: DetectiveEvangelion.zip\n    sha512: no==\n    size: 1\n  - url: DetectiveEvangelion.dmg\n    sha512: ZJOw+/8==\n    size: 535628049\npath: DetectiveEvangelion.dmg\nsha512: other==\nreleaseDate: '2026-12-29T12:46:12.558Z'\n";
  assert.deepEqual(readRelease(text), { version: '1.0.1', name: 'DetectiveEvangelion.dmg', sha512: 'ZJOw+/8==', size: 535628049 });
  assert.equal(readRelease(text.replace('1.0.1', '"1.2.3"').replaceAll('\n', '\r\n')).version, '1.2.3');
  for (const bad of ['2.0.0-beta.1', "'1.1.0-beta'", '2.1.invalid', '2.0.0.1', '2.0.0 extra', '2.0.0+build']) {
    assert.throws(() => readRelease(text.replace('1.0.1', bad)), /stable release version/, bad);
  }
  assert.throws(() => readRelease('version: 1.0.1\nfiles: []\n'), /names no disk image/);
});

test('the Mac updater uses its own directory and leaves unrelated siblings untouched', async (t) => {
  const ended = spawnSync('true').pid; // a process that is no more
  const folder = makeFolder(t, { 'The app.app/which': 'old', '.The app.new': 'mine', '.The app.old/file': 'also mine' });
  const original = readdirSync(folder);
  const app = join(folder, 'The app.app');
  const swap = (stage) => {
    const result = spawnSync('/bin/sh', ['-c', SWAP, 'swap', String(ended), app, stage, '']);
    assert.equal(result.status, 0, result.stderr.toString());
    return readFileSync(join(app, 'which'), 'utf8');
  };
  const stage = await makeStage(app);
  const empty = await makeStage(app);
  assert.notEqual(stage, empty);
  assert.equal(swap(empty), 'old'); // no new app
  mkdirSync(join(stage, 'new.app'));
  writeFileSync(join(stage, 'new.app', 'which'), 'new');
  assert.equal(swap(stage), 'new');
  assert.deepEqual(readdirSync(folder), original);
  assert.equal(readFileSync(join(folder, '.The app.new'), 'utf8'), 'mine');
  assert.equal(readFileSync(join(folder, '.The app.old/file'), 'utf8'), 'also mine');
});

test('all updaters ask the same releases for the files that the builds are called', () => {
  const { releases, version } = JSON.parse(read('desktop', 'package.json'));
  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.equal(JSON.parse(read('desktop', 'package-lock.json')).version, version);
  const settings = read('desktop', 'electron-builder.yml');
  const [, owner, repo] = /owner: (\S+)\n {2}repo: (\S+)/.exec(settings);
  assert.equal(releases, `https://github.com/${owner}/${repo}/releases`);
  assert.deepEqual([...settings.matchAll(/artifactName: (\S+)/g)].map(([, name]) => name), ['DetectiveEvangelion.${ext}', 'DetectiveEvangelion-Setup.${ext}']);
  const [, apk] = /FILE = "(.*)"/.exec(read(...JAVA, 'Updater.java'));
  assert.ok(read('android', 'app', 'build.gradle').includes(`'${apk}'`));
});

test('nothing that the builds leave behind, and no key, gets into the repository', { skip: !existsSync(join(HERE, '.git')) }, () => {
  const names = ['desktop/node_modules/x', 'desktop/release/x', 'android/release.keystore', 'android/keystore.properties', 'android/local.properties', 'android/app/build/x', 'android/build/x', 'android/.gradle/x', 'dist/x'];
  const { stdout } = spawnSync('git', ['check-ignore', ...names], { cwd: HERE, encoding: 'utf8' });
  assert.deepEqual(stdout.trim().split('\n'), names);
});

// What the page does for them. `DetectiveApp` is there before the page.

let turn = 0;
async function openPage(t, app) {
  if (app) globalThis.DetectiveApp = app;
  globalThis.document = new EventTarget();
  t.after(() => { delete globalThis.DetectiveApp; delete globalThis.document; });
  turn += 1;
  return import(`../web/app.mjs?${turn}`);
}

test('the page tells the app its language, and hands it what a phone has no downloads for', async (t) => {
  const calls = [];
  const page = await openPage(t, { speak: (language) => calls.push(language), save: (...file) => calls.push(file) });
  page.tellApp('es');
  const save = () => page.saveInApp({ name: 'a.json', text: '{}' }, () => calls.push('saved'));
  assert.equal(save(), true);
  save(); // the picker already has a file to write
  assert.deepEqual(calls, ['es', ['a.json', '{}']]);
  for (const detail of ['cancelled', 'failed']) {
    document.dispatchEvent(new CustomEvent('appsave', { detail }));
    assert.ok(!calls.includes('saved'));
    save();
  }
  document.dispatchEvent(new CustomEvent('appsave', { detail: 'saved' }));
  document.dispatchEvent(new CustomEvent('appsave', { detail: 'saved' }));
  assert.deepEqual(calls, ['es', ['a.json', '{}'], ['a.json', '{}'], ['a.json', '{}'], 'saved']);
});

test('a browser and the desktop app save the file themselves', async (t) => {
  const page = await openPage(t, null);
  page.tellApp('es');
  page.followBack(() => assert.fail());
  assert.equal(page.saveInApp({ name: 'a.json', text: '{}' }), false);
  assert.equal(document.dispatchEvent(new Event('appback', { cancelable: true })), true);
  assert.equal((await openPage(t, { speak() {} })).saveInApp({ name: 'a.json', text: '{}' }), false);
});

test('Back leads out of the app only where the page has no use for it', async (t) => {
  const page = await openPage(t, { speak() {} });
  let isUsed = true;
  page.followBack(() => isUsed);
  const leads = () => document.dispatchEvent(new Event('appback', { cancelable: true }));
  assert.equal(leads(), false);
  isUsed = false;
  assert.equal(leads(), true);
});
