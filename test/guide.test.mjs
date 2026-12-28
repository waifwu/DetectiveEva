// The hints. Who does nothing but what they say gets through every chapter.
import assert from 'node:assert/strict';
import test from 'node:test';

import { Guide } from '../engine/guide.mjs';
import { placeOf } from '../engine/lookahead.mjs';
import { Stage } from '../engine/stage.mjs';
import { Silence, Story } from '../engine/story.mjs';
import { linesOf, placeInPicture } from '../web/hint-words.mjs';
import { CHAPTERS, endOf } from './chapters.mjs';
import { picture, readScript } from './files.mjs';
import routes from './story-route.json' with { type: 'json' };

const ALONE = new Set(['save', 'detail', 'fight']); // one way on

/** The story at the beginning of a chapter, come there on the known way, and where the chapter ends. */
function beginAt(chapter) {
  const end = endOf(chapter);
  const seen = new Set();
  const story = new Story({
    script: readScript, stage: new Stage(picture), audio: new Silence(), random: () => 0.3,
    listen: (event, { name }) => { if (event === 'file') seen.add(name); },
  });
  Object.assign(story, { playsFights: false, instant: true });
  story.start({ name: CHAPTERS[0].start });
  for (const { answer } of CHAPTERS.slice(0, chapter - 1).flatMap((_, i) => routes[i + 1])) {
    while (!story.request || story.request.type === 'save') {
      if (story.request) story.answer();
      story.update();
    }
    story.answer(answer ?? undefined);
  }
  seen.clear();
  const isOver = () => Boolean(story.over) || seen.has(end);
  /** On to the next thing to choose. */
  const go = () => {
    while (!isOver()) {
      const { type, options, cancel } = story.request ?? {};
      if (type === 'choice' && options.length === 1 && !cancel) story.answer(options[0].index); // the hints don't name it
      else if (ALONE.has(type)) story.answer();
      else if (type) return;
      story.update();
    }
  };
  go();
  return { story, go, isOver };
}

for (const chapter of [1, 2, 3, 4, 5]) {
  test(`the hints lead through chapter ${chapter}`, async () => {
    const { story, go, isOver } = beginAt(chapter);
    const guide = new Guide({ script: readScript, rest: async () => {} });
    let picks = 0;
    while (!isOver()) {
      const found = await guide.find(placeOf(story));
      assert.ok(found?.picks.length, `nothing at ${story.location}`);
      for (const { at, answer } of found.picks) {
        assert.equal(`${story.location} ${story.request.type}`, at);
        story.answer(answer);
        picks += 1;
        go();
        if (isOver()) break;
      }
      assert.ok(picks < 250, `in circles at ${story.location}`);
    }
    assert.notEqual(story.over, 'gameover');
  });
}

test('a hint leaves the story as it is, and stops when nobody wants it any more', async () => {
  const { story } = beginAt(1);
  const before = JSON.stringify(story.save());
  let rests = 0;
  let now = 0;
  const guide = new Guide({ script: readScript, now: () => { now += 1; return now; }, rest: () => { rests += 1; return rests < 4 ? null : new Promise(() => {}); } });
  let isDone = false;
  guide.find(placeOf(story)).then(() => { isDone = true; });
  for (let i = 0; i < 20; i += 1) await null;
  assert.deepEqual([rests, isDone, JSON.stringify(story.save())], [4, false, before]);
});

const command = (answer) => ({ request: { type: 'command' }, answer });

test('a hint has a line for each command, and says where something is in a picture', () => {
  const places = { type: 'choice', options: [{ index: 3, label: '屋上' }] };
  const look = { type: 'look', areas: [{ id: 7, points: [[10, 20], [90, 20], [90, 60]] }] };
  const items = { type: 'items' };
  assert.deepEqual(linesOf([
    command(0), { request: places, answer: 3 }, command(2), { request: look, answer: { id: 7 } }, { request: look, answer: { id: -1 } },
    command(3), { request: items, answer: 12 }, { request: { type: 'question' }, answer: 1 },
  ], (item) => `item ${item}`), ['移動 → 屋上', '調べる → 左上 → 戻る', 'ファイル → item 12 → 証言2']);
  assert.deepEqual(linesOf([{ request: places, answer: -1 }], String), ['戻る']);
  const long = Array.from({ length: 9 }, () => command(1));
  assert.deepEqual(linesOf(long, String), ['話す', '話す', '話す', '話す', '……']);
});

test('the places in a picture go by thirds', () => {
  const at = (x, y) => placeInPicture([[x - 5, y - 5], [x + 5, y + 5]]);
  assert.deepEqual([at(100, 100), at(320, 240), at(600, 240), at(320, 450), at(700, -20)], ['左上', '中央', '右', '下', '右上']);
});
