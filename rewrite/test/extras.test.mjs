// The title, previews, ending, staff roll, gallery tables and what outlives a playthrough.
// Run with: node --test rewrite/test/
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { StaffRoll } from '../engine/roll.mjs';
import { Stage } from '../engine/stage.mjs';
import { Silence, Story } from '../engine/story.mjs';
import { TitleScreen } from '../engine/title.mjs';
import { readExtras } from '../extras.mjs';
import { createAssets } from './assets.mjs';
import { audioFile, blankPicture, picture, pictureFile, readScript } from './files.mjs';

const extras = readExtras();
const art = (n) => pictureFile(`cg/${String(n).padStart(3, '0')}`);

/** Remembers what was played, as `[frame, kind, number]`. */
class Notes extends Silence {
  constructor() {
    super();
    this.log = [];
    this.frame = 0;
  }

  music(n, volume, frames, loop = true) { this.log.push([this.frame, loop ? 'music' : 'music once', n]); }
  sound(slot, n) { this.log.push([this.frame, 'sound', n]); }
  voice(name) { this.log.push([this.frame, 'voice', name]); }
  jingle(n) { this.log.push([this.frame, 'jingle', n]); }
  stopLoops() { this.log.push([this.frame, 'loops end', 0]); }
}

function makeStory(text) {
  const audio = new Notes();
  const files = [];
  const story = new Story({
    script: (path) => (path === 'adv/t' ? text : readScript(path)),
    stage: new Stage(picture),
    audio,
    listen: (event, detail) => event === 'file' && files.push(detail.name),
  });
  return { story, audio, files };
}

/** Runs until the story is over, pressing on at every line. Returns the frames it took. */
function run({ story, audio }, look = () => {}, frames = 60 * 60 * 3) {
  for (let i = 1; i <= frames; i += 1) {
    audio.frame = i;
    if (story.window.waiting) story.press();
    story.update();
    look(story.stage);
    if (story.over) return i;
  }
  return Infinity;
}

test('the title shows three logos, then its picture, and can be cut short at any time', () => {
  const title = new TitleScreen(new Stage(blankPicture));
  const shown = [];
  let frames = 0;
  for (; !title.ready; frames += 1) {
    if (shown.at(-1) !== title.stage.pictureId) shown.push(title.stage.pictureId);
    title.update();
    assert.ok(frames < 1000);
  }
  assert.deepEqual(shown, [1999, 1998, 1996, 1997]);
  assert.ok(Math.abs(frames - 660) < 12, `${frames} frames`); // 0x35bb40: menu at 600, clear of black 60 later

  for (let cut = 0; cut < frames; cut += 7) {
    const other = new TitleScreen(new Stage(blankPicture));
    for (let i = 0; i < cut; i += 1) other.update();
    other.skip();
    assert.equal(other.ready, true);
    assert.equal(other.stage.pictureId, 1997);
    assert.equal(other.stage.picture.alpha.value, 1, `cut at ${cut}`);
    assert.equal(other.stage.cover.level.value, 0);
  }
});

test('each preview has a version for the first time round and one for later', () => {
  const voices = new Set();
  for (const number of [1, 2, 3, 4, 5, 6]) {
    for (const finished of [1, 2]) {
      const played = makeStory(`<include 00/yokoku00${number}>\n<title>`);
      played.story.start({ name: 't', lasting: { finished, seen: [] } });
      const loose = new Set();
      const frames = run(played, ({ sprites }) => {
        for (const { kind, id, layer } of sprites) {
          if (kind === 'obj') loose.add(id);
          assert.ok(!layer.image?.missing, `picture ${id} of preview ${number}`);
        }
      });
      assert.ok(frames > 600 && frames < 60 * 45, `preview ${number} took ${frames} frames`);
      assert.ok(loose.size > 4, `preview ${number} showed ${loose.size} pictures`);
      const spoken = played.audio.log.filter(([, kind]) => kind === 'voice').map(([, , name]) => name);
      assert.ok(spoken.length > 0);
      for (const name of spoken) assert.ok(existsSync(audioFile.voice(name)), `voice ${name}`);
      voices.add(`${number}: ${spoken.join()}`);
      assert.ok(played.audio.log.some(([, kind, n]) => kind === 'music' && n === 10));
    }
  }
  assert.equal(voices.size, 11, 'only preview 3 says the same both times');
});

test('the last script counts the playthrough and goes to the ending', () => {
  const played = makeStory();
  played.story.start({ name: '17/05', lasting: { finished: 0, seen: [] } });
  assert.ok(run(played) < Infinity);
  assert.equal(played.story.over, 'ending');
  assert.equal(played.story.variables.lasting.finished, 1);
  assert.ok(played.story.variables.flag(19405) && played.story.variables.flag(19406));
});

test('the staff roll keeps the original\'s times', () => {
  const audio = new Notes();
  const roll = new StaffRoll({ script: extras.roll, picture, audio });
  const pages = [];
  const pictures = [];
  let staff;
  let last;
  let onPage = false;
  for (let frame = 1; !roll.over; frame += 1) {
    audio.frame = frame;
    roll.update();
    if (!roll.scrolling && roll.lines.length && !onPage) pages.push(frame);
    onPage = !roll.scrolling && roll.lines.length > 0;
    for (const { image } of roll.pictures) {
      assert.ok(!image.missing);
      if (!pictures.includes(image)) pictures.push(image);
    }
    if (roll.scrolling && roll.lines.length) staff ??= frame;
    if (roll.lastLine) last ??= frame;
    assert.ok(frame < 12000);
  }
  // Worked out from 0x2b8100; fades there may take a frame longer, so allow a few.
  const near = (is, wanted) => assert.ok(Math.abs(is - wanted) <= 8, `${is}, wanted ${wanted}`);
  assert.equal(pages.length, 7);
  [78, 400, 722, 1039, 1351, 1668, 1995].forEach((wanted, i) => near(pages[i], wanted));
  assert.equal(pictures.length, 18);
  near(staff, 2399);
  near(last, 11085);
  near(audio.frame, 11568);
  assert.deepEqual(audio.log.filter(([, , n]) => n).map(([, ...what]) => what), [['music once', 27], ['music once', 4], ['sound', 109]]);
});

test('the 3D behind the cast pages goes with them', () => {
  const roll = new StaffRoll({ script: extras.roll, picture, audio: new Silence(), assets: createAssets() });
  for (let frame = 0; frame < 300; frame += 1) roll.update();
  const { world } = roll;
  const [figure] = world.characters;
  assert.equal(world.place.n, 7);
  assert.deepEqual([figure.n, figure.set, ...figure.position], [4, 99, -60, 30, -280]);
  assert.ok(figure.pose('RootBox'));
  assert.deepEqual([...world.camera.eye], [0, 200, -600]);
  assert.equal(roll.shade, 0.6);
  while (!roll.scrolling) roll.update();
  assert.deepEqual([world.place, world.characters.length, roll.shade], [null, 0, 0]);
});

test('every gallery picture, thumbnail and tune is on the disc', () => {
  assert.equal(extras.gallery.length, 99);
  assert.equal(extras.music.length, 22);
  assert.equal(extras.chapters.length, 8);
  for (const { thumb, chapter, pictures } of extras.gallery) {
    assert.ok(existsSync(pictureFile(`tcg/${String(thumb).padStart(3, '0')}`)));
    assert.ok(extras.chapters[chapter]);
    for (const n of pictures) assert.ok(existsSync(art(n)), `art ${n}`);
  }
  for (const { tune, name } of extras.music) {
    assert.ok(existsSync(audioFile.music(tune)));
    assert.match(name, /\S/);
  }
  assert.equal(extras.music.at(-1).name, '湖面に映る青い月');
});

test('the chapter list starts each chapter at its first script', () => {
  const first = ['01/01', '05/01', '06/01', '07/01', '13/01', '17/01'];
  first.forEach((script, i) => {
    const { story, files } = makeStory();
    story.start({ chapter: i + 1 });
    for (let frame = 0; frame < 600; frame += 1) story.update();
    assert.deepEqual(files.slice(0, 2), ['adv/start', `adv/${script}`]);
  });
});

test('pictures seen and stories finished outlive a new game and an older save', () => {
  const { story } = makeStory('<cg n=2>\n「あ」\n「い」');
  story.start({ name: 't' });
  for (let i = 0; i < 400; i += 1) story.update();
  assert.equal(story.canSave, true);
  const old = JSON.parse(JSON.stringify(story.save()));
  assert.ok(story.variables.lasting.seen.includes(19002));

  story.start({ name: 't', lasting: { finished: 2, seen: [19002, 19050, 20007] } });
  story.variables.setNumber(5, 9);
  story.load(old);
  assert.deepEqual(story.variables.lasting, { finished: 2, seen: [19002, 19050, 20007] });
  assert.equal(story.variables.number(5), 0);
});

test('Skip can stop at a line that hasn\'t been read, and skipping one isn\'t reading it', () => {
  const text = 'ア：<m 1>「あ」\nア：<m 2>「い」\nア：<m 3>「う」\n<end>';
  const skim = (onlyRead) => {
    const { story } = makeStory(text);
    story.start({ name: 't', lasting: { finished: 0, seen: [20001] } });
    story.skipOnlyRead = onlyRead;
    story.setMode('skip');
    for (let i = 0; i < 300; i += 1) story.update();
    return story;
  };
  const careful = skim(true);
  assert.equal(careful.mode, 'normal');
  assert.equal(careful.window.lines.join(''), 'い');
  const hasty = skim(false);
  assert.equal(hasty.variables.flag(20003), 0);
  assert.equal(hasty.window.lines.join(''), 'う');
});

test('Skip cannot be started on a new line when only read ones may be skipped', () => {
  const { story } = makeStory('ア：<m 1>「あいうえおかきくけこ」\nア：<m 2>「い」');
  story.start({ name: 't' });
  story.skipOnlyRead = true;
  for (let i = 0; i < 20; i += 1) story.update();
  story.setMode('skip');
  assert.equal(story.mode, 'normal');
  assert.equal(story.canSkip, false);
  story.skipOnlyRead = false;
  story.setMode('skip');
  assert.equal(story.mode, 'skip');
});

test('Auto carries on after a menu, and Skip stops there', () => {
  for (const [mode, after] of [['auto', 'auto'], ['skip', 'normal']]) {
    const { story } = makeStory('ア：<m 1>「あ」\n<sel はい いいえ>\nア：<m 2>「い」\nア：<m 3>「う」');
    story.start({ name: 't' });
    story.setMode(mode);
    for (let i = 0; i < 600 && !story.request; i += 1) story.update();
    assert.equal(story.request.type, 'choice');
    story.answer(0);
    for (let i = 0; i < 40; i += 1) story.update();
    assert.equal(story.mode, after);
  }
});

test('Auto waits before a text that came at once moves up, takes a press, and counts its lines as read', () => {
  const { story } = makeStory(`ア：<m 1>「あ」\nア：<m 2>「${'い'.repeat(50)}」\nア：<m 3>「う」\nア：<m 4>「え」`);
  story.start({ name: 't' });
  story.variables.setNumber(21, 5); // text at once
  story.variables.setNumber(22, 2); // 30 steps
  story.setMode('auto');
  const shown = () => `${story.window.key.split('#')[1]}: ${story.window.lines.length}`;
  const next = () => {
    const before = shown();
    let steps = 0;
    for (; shown() === before && steps < 999; steps += 1) story.update();
    return [shown(), steps];
  };
  while (!story.window.waiting) story.update();
  assert.equal(shown(), '1: 1');
  assert.deepEqual(next(), ['2: 3', 31]); // two rows, and the third is to come
  assert.deepEqual(next(), ['2: 2', 31]);
  assert.deepEqual(next(), ['3: 1', 31]);
  story.press();
  assert.deepEqual(next(), ['4: 1', 1]);
  assert.deepEqual([1, 2, 3, 4].map((id) => story.variables.flag(20000 + id)), [1, 1, 1, 0]);
  assert.equal(story.mode, 'auto');
});

test('skipping a scene ends at its next question', () => {
  const { story, audio } = makeStory('<battle 501>');
  story.start({ name: 't' });
  while (!story.inCutscene) story.update();
  for (let i = 0; i < 20; i += 1) story.update();
  story.skipCutscene();
  while (!story.request) story.update();
  assert.equal(story.rushingScene, false);
  story.answer(2);
  while (!story.request) story.update();
  audio.log.length = 0;
  story.answer(1);
  let frames = 0;
  for (; story.inCutscene && !story.request && frames < 5000; frames += 1) story.update();
  assert.ok(frames > 100, `${frames} frames`);
});

test('skipping the scene before a bad ending leaves its narration and jingle', () => {
  const { story, audio } = makeStory('f[7046]=1\n<battle 407>');
  story.start({ name: 't' });
  while (!story.inCutscene) story.update();
  for (let i = 0; i < 200; i += 1) story.update();
  story.skipCutscene();
  audio.log.length = 0;
  let frames = 0;
  for (; !story.over && frames < 10000; frames += 1) story.update();
  assert.equal(story.over, 'gameover');
  assert.ok(frames > 300, `${frames} frames`);
  assert.equal(audio.log.filter(([, kind]) => kind === 'voice').length, 2);
  assert.deepEqual(audio.log.filter(([, kind]) => kind === 'jingle').map(([, , n]) => n), [26]);
});

test('the line Skip stops at has its voice, and counts as read once it is read', () => {
  const played = makeStory('ア：<m 1><v a1>「あ」\nア：<m 2><v a2>「い」\nア：<m 3><v a3>「う」\n<end>');
  const { story, audio } = played;
  const wait = (frames) => { for (let i = 0; i < frames; i += 1) story.update(); };
  story.start({ name: 't', lasting: { finished: 0, seen: [20001] } });
  story.skipOnlyRead = true;
  story.setMode('skip');
  wait(100);
  assert.deepEqual(audio.log.filter(([, kind]) => kind === 'voice').map(([, , name]) => name), ['a2']);
  assert.equal(story.variables.flag(20002), 0);
  story.press();
  wait(100);
  assert.equal(story.variables.flag(20002), 1);
});

test('a click ends Skip, and the line it stops at can then be read', () => {
  const { story } = makeStory(Array.from({ length: 30 }, (_, i) => `ア：<m ${i + 1}>「あ」`).join('\n'));
  const wait = (frames) => { for (let i = 0; i < frames; i += 1) story.update(); };
  story.start({ name: 't' });
  story.setMode('skip');
  wait(10);
  story.press();
  wait(60);
  assert.equal(story.mode, 'normal');
  assert.equal(story.window.waiting, true);
  const [, id] = story.window.key.split('#');
  assert.ok(Number(id) < 12);
  assert.equal(story.variables.flag(20000 + Number(id)), 0);
  story.press();
  wait(5);
  assert.equal(story.variables.flag(20000 + Number(id)), 1);
});

test('a preview reached under Skip keeps its pace and its voices', () => {
  const played = makeStory('ア：<m 1>「あ」\n<move>\n<include 00/yokoku002>\n<title>');
  played.story.start({ name: 't', lasting: { finished: 1, seen: [] } });
  played.story.setMode('skip');
  const frames = run(played, () => played.story.notice && played.story.setMode('skip'));
  assert.ok(frames > 600 && frames < Infinity);
  assert.ok(played.audio.log.filter(([, kind]) => kind === 'voice').length > 0);
});

test('Auto and Skip come back after a notice scene', () => {
  const { story } = makeStory('ア：<m 1>「あ」\n<msg notice=on>\nア：<m 2>「い」\n<msg notice=off>\nア：<m 3>「う」\nア：<m 4>「え」');
  story.start({ name: 't' });
  story.setMode('auto');
  const modes = new Map();
  for (let i = 0; i < 2000 && !story.over; i += 1) {
    story.update();
    if (story.window.open) modes.set(story.window.key.split('#')[1], story.mode);
  }
  assert.deepEqual([...modes], [['1', 'auto'], ['2', 'normal'], ['3', 'auto'], ['4', 'auto']]);
});

test('looping effects end with the scene they belong to', () => {
  const played = makeStory('<se id=2 n=037 nowait loop>\n<battle 102>');
  played.story.start({ name: 't' });
  for (let i = 0; i < 10; i += 1) played.story.update();
  assert.equal(played.story.inCutscene, 102);
  const ends = () => played.audio.log.filter(([, kind]) => kind === 'loops end').length;
  assert.equal(ends(), 1);
  while (played.story.inCutscene) {
    played.story.skipCutscene();
    if (played.story.request) played.story.answer();
    played.story.update();
  }
  assert.ok(ends() >= 2);
});

test('a route that can only end badly can\'t be saved', () => {
  const { story } = makeStory('「あ」');
  story.start({ name: 't' });
  for (let i = 0; i < 300; i += 1) story.update();
  assert.equal(story.canSave, true);
  story.variables.setFlag(998, 1);
  assert.equal(story.canSave, false);
});
