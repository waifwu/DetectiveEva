import assert from 'node:assert/strict';
import test from 'node:test';
import { Talk } from '../engine/cutscene-commands.mjs';
import { Stage } from '../engine/stage.mjs';
import { Story } from '../engine/story.mjs';
import { Screen } from '../web/windows/screen.mjs';
import { MessageScreen } from '../web/windows/message.mjs';
import { makeDesk } from './bare-desk.mjs';
import { blankPicture } from './files.mjs';

const [TEXT, MARKER, BAND] = [300, 101, 500];
const TWO = '<chr n=1 L p=1>\n<chr n=2 R p=1>\n';

/** A story of our own with its windows, as `Game` runs them. */
async function play(script, { isCalm = false } = {}) {
  const page = await makeDesk({ isCalm });
  const { desk } = page;
  const story = new Story({ script: (path) => (path === 'adv/x' ? script : null), stage: new Stage(blankPicture) });
  story.start({ name: 'x' });
  story.pace = isCalm ? { open: 0, scroll: 0 } : { open: 30, scroll: 7 };
  story.variables.setNumber(21, 2);
  const game = { story, desk, press: () => story.press() };
  const screen = desk.open(new MessageScreen({ game }));
  const [message] = screen.windows;
  Object.assign(page, { story, screen, message });
  const find = (n) => screen.windows.filter((window) => window.n === n);
  [page.place] = find(38);
  [page.radio] = find(8);
  [page.subtitle] = find(null);
  [page.auto, page.skip] = find(45);
  page.before = () => story.update();
  /** Goes on until something is true. Gives the number of steps. */
  page.until = (done) => {
    for (let i = 0; i < 2000; i += 1) {
      if (done()) return i;
      page.run();
    }
    return assert.fail(`never: ${done}`);
  };
  page.read = (window) => window.areas.get(TEXT).lines.map(({ text }) => text);
  page.next = () => {
    page.until(() => story.window.waiting);
    page.run(2);
    story.press();
    page.run(2);
  };
  /** The names that can be seen, with their side, those on their way out in brackets. */
  page.names = () => find(11).filter(({ gone, clip }) => !gone && clip.slot !== null).map((plate) => {
    const [side, id] = plate.hiddenNodes.has(100) ? ['L', 301] : ['R', 300];
    const name = `${side}${plate.areas.get(id).lines[0].text}`;
    return plate.isOpen ? name : `(${name})`;
  }).sort();
  page.hasMarker = () => !message.hiddenNodes.has(MARKER);
  return page;
}

test('the window opens before the first letter, and closes with its plate', async () => {
  const page = await play(`${TWO}シンジ：「やあ」\n<msg hide>\n<wait 60>\n「また」`);
  const { message, story } = page;
  page.until(() => story.window.open);
  assert.deepEqual([message.isOpen, message.settled, page.read(message)], [true, false, []]);
  assert.equal(page.until(() => page.read(message)[0]), 32, 'the clip has 31 frames');
  assert.deepEqual([message.settled, page.names()], [true, ['Lシンジ']]);
  page.next();
  page.until(() => !message.isOpen);
  assert.deepEqual([page.names(), page.hasMarker(), page.read(message)], [['(Lシンジ)'], false, ['やあ']], 'the words fade with it');
  page.run(55);
  assert.ok(message.gone);
  page.until(() => page.read(message)[0] === 'ま');
  assert.deepEqual([message.isOpen, page.names()], [true, []], 'nobody speaks');
});

test('one plate goes while the next one comes', async () => {
  const page = await play(`${TWO}シンジ：「一」\nシンジ：「二」\n<chr n=2 show>\nレイ：「三」\nシンジ：「四」\n「五」`);
  page.next();
  assert.deepEqual(page.names(), ['Lシンジ']);
  page.until(() => page.read(page.message)[0] === '二');
  assert.deepEqual(page.names(), ['Lシンジ'], 'it stays for the next line');
  page.next();
  page.until(() => page.read(page.message)[0] === '三');
  const [, side] = page.names();
  assert.deepEqual(page.names(), ['(Lシンジ)', side]);
  assert.match(side, /^[LR]レイ$/);
  page.run(40);
  assert.deepEqual(page.names(), [side]);
  page.next();
  page.until(() => page.read(page.message)[0] === '四');
  assert.deepEqual(page.names(), [`(${side})`, 'Lシンジ']);
  page.next();
  page.until(() => page.read(page.message)[0] === '五');
  page.run(40);
  assert.deepEqual([page.names(), page.message.isOpen], [[], true]);
});

test('the text moves up by 4 pixels a step, without its first line', async () => {
  const lines = ['あ', 'い', 'う'].map((letter) => letter.repeat(20));
  const page = await play(`${TWO}シンジ：「${lines.join('')}え」`);
  const { message, story } = page;
  const area = () => message.areas.get(TEXT);
  page.until(() => story.window.scroll > 0);
  const seen = [];
  while (story.window.scroll > 0) {
    seen.push(Math.round(area().y));
    assert.deepEqual(page.read(message), [lines[1], '']);
    page.run();
  }
  assert.deepEqual(seen, [21, 17, 13, 9, 5, 1, 0]);
  assert.deepEqual([page.read(message)[0], area().y], [lines[1], 0]);
});

test('the marker starts dark after an opening, and later joins its running clip', async () => {
  const page = await play(`${TWO}シンジ：「一二三」\n「四」`);
  const { message, story } = page;
  page.until(() => page.hasMarker());
  assert.deepEqual([story.window.waiting, message.clip], [true, { slot: 2, frame: 0 }]);
  page.run(20);
  assert.ok(message.node(MARKER).alpha > 0.5);
  story.press();
  page.until(() => !page.hasMarker());
  page.until(() => page.hasMarker());
  assert.ok(message.clip.frame > 0);
});

test('a mark for Auto and Skip takes the place of the marker', async () => {
  const page = await play(`${TWO}シンジ：「一」\n<wait 200>\nシンジ：「二」\n<msg hide>\n<wait 90>\n「三」\n<mc>`);
  const { story, auto, skip, message } = page;
  page.until(() => page.hasMarker());
  story.setMode('auto');
  page.run(2);
  assert.deepEqual([auto.isOpen, auto.hidden, skip.isOpen, page.hasMarker()], [true, false, false, false]);
  story.setMode('normal');
  page.run();
  assert.deepEqual([auto.isOpen, auto.gone, page.hasMarker()], [false, false, true]);
  page.run(45);
  assert.ok(auto.gone);
  story.setMode('auto');
  page.until(() => !message.isOpen);
  assert.deepEqual([auto.isOpen, auto.hidden], [true, true], 'it is only seen with the window');
  page.until(() => message.isOpen);
  assert.equal(auto.hidden, false);
  story.setMode('skip');
  page.run(2);
  assert.deepEqual([auto.isOpen, skip.isOpen, message.settled], [false, true, true], 'there is no time for the opening');
  page.until(() => story.request);
  page.run();
  assert.deepEqual([skip.isOpen, message.isOpen], [false, false]);
});

test('the place keeps its plate when its name changes, and stays when the windows are hidden', async () => {
  const page = await play(`<place 学校>\n<wait 80>\n<place 公園>\n${TWO}シンジ：「一」\n<msg hide>\n<place off>\n<st 二>\n<wait 9>\n「三」`);
  const { place, subtitle, message, desk } = page;
  page.until(() => place.settled);
  assert.deepEqual(page.read(place), ['学校']);
  assert.equal(page.told, '学校');
  page.until(() => page.read(place)[0] === '公園');
  assert.equal(page.told, '公園');
  assert.ok(place.settled);
  page.until(() => page.hasMarker());
  desk.hidden = true;
  page.run();
  assert.deepEqual([message.hidden, place.hidden, subtitle.hidden, page.shown()], [true, false, false, []]);
  desk.hidden = false;
  page.next();
  page.until(() => page.read(subtitle)[0]);
  assert.deepEqual([place.isOpen, page.read(subtitle), page.told], [false, ['二'], '二']);
  page.until(() => message.isOpen);
  assert.deepEqual(page.read(subtitle), [], 'the next line takes it away');
});

test('the radio picture folds and unfolds, with its band or without', async () => {
  const page = await play('<wait 2000>');
  const { story, radio } = page;
  const run = (steps) => {
    for (let i = 0; i < steps; i += 1) {
      story.talk?.update(1);
      page.run();
    }
  };
  story.talk = new Talk();
  Object.assign(story.talk, { x: 750, y: 50, portrait: 1 });
  run(5);
  assert.equal(radio.isOpen, false, 'nothing is shown yet');
  story.talk.show(false);
  run(36);
  assert.deepEqual([radio.shift, radio.portrait, radio.hiddenNodes.has(BAND)], [{ x: -430, y: 190 }, 1, true]);
  assert.ok(radio.node(100).alpha > 0.9);
  story.talk.hide();
  story.talk.show(false);
  run(10);
  assert.equal(radio.clip.slot, 5);
  story.talk.portrait = 2;
  run(14);
  assert.deepEqual([radio.clip.slot, radio.portrait], [4, 2]);
  story.talk = new Talk();
  story.talk.show(true);
  story.talk.text = '了解';
  run(3);
  assert.deepEqual([radio.clip.slot, radio.hiddenNodes.has(BAND), page.read(radio)], [1, false, ['了解']]);
  story.talk.hide();
  run(30);
  assert.deepEqual([radio.clip.slot, radio.hiddenNodes.has(BAND)], [3, false]);
  story.talk = null;
  run(1);
  assert.ok(radio.gone);
});

test('the marker is a button that stays from line to line, but not behind a menu', async () => {
  const page = await play(`${TWO}シンジ：「一二三四五」\n「六」\n<msg notice=on>\n「七」\n<wait 9>\n<msg notice=off>\n「八」`);
  const { story, desk } = page;
  page.until(() => page.read(page.message)[0]);
  const { box } = page.spots().get('Next line');
  assert.deepEqual(box.map(Math.round), [585, 413, 617, 445]);
  page.click('Next line');
  page.run(3);
  assert.deepEqual(page.read(page.message), ['一二三四五'], 'as a click on the picture');
  page.click('Next line');
  page.until(() => page.read(page.message)[0] === '六');
  assert.deepEqual(page.shown(), ['次へ']);
  assert.equal(desk.active, null, 'the keys belong to the story');
  const menu = desk.open(new Screen());
  page.run();
  assert.deepEqual(page.shown(), []);
  menu.close();
  page.run();
  assert.deepEqual(page.shown(), ['次へ']);
  page.next();
  page.until(() => story.notice && page.read(page.message)[0] === '七');
  assert.deepEqual([page.shown(), page.hasMarker()], [[], false], 'these lines go on by themselves');
});

test('everything is at once with less motion, and closes when the story ends', async () => {
  const page = await play(`<place 学校>\n${TWO}シンジ：「一」\n<gameover>`, { isCalm: true });
  const { story, message, place } = page;
  page.until(() => story.window.open);
  assert.deepEqual([message.settled, place.settled, page.names(), page.read(message)], [true, true, ['Lシンジ'], ['一']]);
  page.next();
  page.until(() => story.over);
  page.run();
  assert.deepEqual([message.isOpen, place.isOpen, page.names(), page.shown()], [false, false, [], []]);
  page.desk.clear();
  assert.equal(page.screen.isOpen, false);
});
