import assert from 'node:assert/strict';
import test from 'node:test';
import { Assets } from '../engine/assets.mjs';
import { ASKED, FIRST_WINDOWS, OTHER_WINDOWS } from '../web/screens.mjs';
import { Arrows } from '../web/windows/arrows.mjs';
import { SOUNDS } from '../web/windows/choice.mjs';
import { ChoiceScreen, CommandScreen, SkipQuestion } from '../web/windows/commands.mjs';
import { Screen } from '../web/windows/screen.mjs';
import { Frame, Page } from '../web/windows/frame.mjs';
import { ListScreen, Notice, Question } from '../web/windows/prompts.mjs';
import { readData } from './assets.mjs';
import { makeDesk } from './bare-desk.mjs';

/** A story that asks when a test says so. */
function makeGame(desk) {
  const game = { desk, steps: 0, lastCommand: 0, story: { request: null } };
  game.ask = (request) => {
    const answers = [];
    game.story.request = request;
    const answer = (value) => {
      answers.push(value);
      game.story.request = null;
    };
    ASKED[request.type].ask({ game, request, answer });
    return answers;
  };
  return game;
}

/** Without the whole tree of windows in the message. */
const same = (screen, wanted) => assert.ok(screen === wanted, `${screen?.constructor.name} instead of ${wanted?.constructor.name}`);

const quietly = async (t, action) => {
  const warn = t.mock.method(console, 'warn', () => {});
  await action();
  return warn.mock.calls.map(({ arguments: [message] }) => message);
};

const PLACES = ['発令所', '休憩室', '学校'];

test('a list is moved with the keys, and gives its result after it has closed', async () => {
  const page = await makeDesk();
  const { desk } = page;
  const results = [];
  const list = new ListScreen({
    lines: PLACES.map((label, i) => ({ label, gloss: `Place ${i}` })),
    pick: (i) => results.push([i, list.isOpen]),
    cancel: () => results.push('left'),
  });
  desk.open(list);
  same(desk.active, list);
  assert.deepEqual([list.active, desk.holds], [true, false]);

  // A press for the line before must not pick anything.
  page.tap('confirm');
  page.run(5);
  page.tap('confirm');
  assert.deepEqual([results, page.takeSounds(), page.shown()], [[], [], []]);
  page.run(15);
  assert.deepEqual(page.shown(), [...PLACES, '戻る']);
  assert.deepEqual([page.caption, page.groups[0].focused], ['Place 0', 1]);

  page.tap('down');
  assert.deepEqual([list.choice.index, page.caption, page.takeSounds()], [1, 'Place 1', [SOUNDS.move]]);
  assert.deepEqual(page.groups[0].items.map(({ current }) => current), [false, true, false]);
  page.tap('up');
  page.tap('up');
  assert.equal(list.choice.index, 2, 'it goes round');
  assert.equal(page.tap('left'), true, 'a key without a meaning goes no further');
  page.takeSounds();
  page.tap('confirm');
  assert.deepEqual([results, page.takeSounds()], [[[2, false]], [SOUNDS.confirm]]);
  same(desk.active, null);
  assert.deepEqual([page.shown(), page.caption], [[], '']);
  assert.equal(page.tap('confirm'), false, 'now the story has the keys');
});

test('a list is left with cancel, or not at all', async () => {
  const page = await makeDesk();
  const results = [];
  const open = (options) => {
    page.desk.open(new ListScreen({ lines: PLACES, pick: () => {}, ...options }));
    page.run(20);
  };
  open({ cancel: () => results.push('left') });
  page.tap('cancel');
  open({ cancel: () => results.push('clicked') });
  page.click('戻る');
  assert.deepEqual([results, page.takeSounds()], [['left', 'clicked'], [SOUNDS.cancel, SOUNDS.cancel]]);
  open();
  assert.deepEqual(page.shown(), PLACES);
  assert.equal(page.tap('cancel'), false, 'then Escape may open the pause menu');
  assert.ok(page.desk.active);
});

test('a held key goes on moving, but not in what opens next', async () => {
  const page = await makeDesk();
  const { desk } = page;
  const lines = Array.from({ length: 10 }, (_, i) => `${i}`);
  const first = desk.open(new ListScreen({ lines, pick: () => {} }));
  page.run(20);
  desk.press('down');
  page.run(71);
  assert.equal(first.choice.index, 3, 'at once, after 60 steps, after 70');
  const second = desk.open(new ListScreen({ lines, pick: () => {} }));
  page.run(200);
  assert.deepEqual([first.choice.index, second.choice.index], [3, 0]);
  desk.release('down');
  second.close();
  page.run(100);
  assert.equal(first.choice.index, 3, 'and it was let go there, too');
});

test('a press while the windows come in only makes them faster', async () => {
  const page = await makeDesk({ isCalm: false });
  const results = [];
  const list = page.desk.open(new ListScreen({ lines: PLACES, pick: (i) => results.push(i) }));
  page.run(2);
  assert.equal(list.settled, false);
  assert.equal(page.tap('confirm'), true);
  assert.deepEqual([list.settled, results], [true, []]);
  page.run(20);
  page.tap('confirm');
  assert.deepEqual(results, [0]);
});

test('mouse and touch: pointing moves the cursor, a click picks', async () => {
  const page = await makeDesk();
  const results = [];
  const items = PLACES.map((label, i) => ({ label, gloss: `Place ${i}`, disabled: i === 2, box: () => [0, i * 30, 99, i * 30 + 20] }));
  class Plain extends Screen {
    open() {
      this.choose({ items, pick: (i) => results.push(i), cancel: () => results.push('back') });
    }
  }
  const screen = page.desk.open(new Plain());
  page.run(20);
  const [spots, back] = page.groups;
  spots.on.onpoint(1);
  page.run(1);
  assert.deepEqual([screen.choice.index, page.caption, page.takeSounds()], [1, 'Place 1', [SOUNDS.move]]);
  back.on.onpoint('back');
  page.run(1);
  assert.deepEqual([screen.choice.index, page.caption, page.takeSounds()], [1, 'Back', []]);
  back.on.onleave('back');
  spots.on.onpoint(2);
  page.run(1);
  page.tap('confirm');
  assert.deepEqual([results, page.takeSounds()], [[], [SOUNDS.move]], 'it can be reached, but not picked');
  page.click('発令所');
  assert.deepEqual([results, page.takeSounds()], [[0], [SOUNDS.confirm]], 'without the sound of moving');
});

test('a grid is walked in both directions, and left at its sides and ends', async () => {
  const page = await makeDesk();
  const out = [];
  const items = Array.from({ length: 7 }, (_, i) => ({ label: `${i}`, box: () => [i, 0, i + 1, 1] }));
  class Grid extends Screen {
    open() {
      this.choose({
        items, columns: 3, wrap: false, pick: () => {}, turn: (step) => out.push(['side', step]), edge: (step) => out.push(['end', step]),
      });
    }
  }
  const { choice } = page.desk.open(new Grid());
  page.run(20);
  const walk = (...keys) => keys.map((key) => {
    page.tap(key);
    return choice.index;
  });
  assert.deepEqual(walk('right', 'down', 'right', 'down', 'up'), [1, 4, 5, 6, 3]);
  assert.deepEqual(walk('left', 'down', 'down', 'right'), [3, 6, 6, 6]);
  assert.deepEqual(out, [['side', -1], ['end', 1]]);
});

test('a question starts where it is told to, and leaving it means no', async () => {
  const page = await makeDesk();
  const ask = (options) => {
    const answers = [];
    page.desk.open(new Question({ text: 'セーブしますか？', about: 'Save?', answer: (yes) => answers.push(yes), ...options }));
    page.run(20);
    return answers;
  };
  let answers = ask({ start: 'yes' });
  assert.deepEqual([page.caption, page.shown(), page.desk.holds], ['Save? Yes', ['はい', 'いいえ'], false]);
  page.tap('confirm');
  assert.deepEqual(answers, [true]);
  answers = ask({ start: 'no', holds: true, window: 60 });
  assert.deepEqual([page.caption, page.desk.holds], ['Save? No', true]);
  page.tap('cancel');
  assert.deepEqual([answers, page.desk.holds], [[false], false]);
  assert.deepEqual(page.takeSounds(), [SOUNDS.confirm, SOUNDS.cancel]);
});

test('a notice is said, keeps the keys, and goes when it may', async () => {
  const page = await makeDesk();
  let done = 0;
  const notice = page.desk.open(new Notice({ text: 'セーブ中', about: 'Saving' }));
  page.run(20);
  assert.deepEqual([page.told, page.caption, page.tap('confirm'), notice.isOpen], ['Saving', 'Saving', true, true]);
  notice.close();
  page.desk.open(new Notice({ text: 'セーブしました', about: 'Saved', done: () => { done += 1; } }));
  page.run(20);
  assert.equal(page.desk.click(3, 3), true);
  same(page.desk.active, null);
  assert.equal(done, 1);
});

test('the commands stay open below the list of places, with a dead cursor', async () => {
  const page = await makeDesk();
  const { desk } = page;
  const game = makeGame(desk);
  const goOn = () => {
    game.steps += 1;
    page.run(1);
  };
  const [commands, places] = [{ type: 'command' }, { type: 'choice', style: 'move', cancel: true, options: [{ index: 0, label: '公園' }, { index: 4, label: '学校' }] }];
  let answers = game.ask(commands);
  page.run(20);
  assert.equal(page.tap('cancel'), false, 'there is nowhere to go back to');
  page.tap('right');
  page.tap('left');
  assert.equal(page.caption, 'Move');
  page.tap('confirm');
  assert.deepEqual(answers, [0]);
  page.run(50);
  const first = desk.find(CommandScreen);
  assert.ok(first?.isOpen, 'until the story has gone on');
  same(desk.active, null);
  answers = game.ask(places);
  goOn();
  page.run(20);
  same(desk.find(CommandScreen), first);
  assert.deepEqual(page.shown(), ['公園', '学校', '戻る']);
  page.tap('cancel');
  assert.deepEqual(answers, [-1]);
  answers = game.ask(commands);
  goOn();
  page.run(20);
  same(desk.active, first);
  assert.deepEqual(page.shown(), ['移動', '話す', '調べる', 'ファイル']);
  page.tap('confirm');
  answers = game.ask(places);
  goOn();
  page.run(20);
  page.click('学校');
  assert.deepEqual([answers, first.isOpen], [[4], true]);
  goOn();
  assert.equal(first.isOpen, false);

  // The script can ask for a place without the commands.
  game.ask(places);
  page.run(20);
  assert.ok(desk.find(CommandScreen).isOpen);
  assert.ok(desk.active instanceof ChoiceScreen);
  desk.clear();
  const skip = game.ask({ type: 'skip' });
  page.run(20);
  assert.deepEqual([desk.active instanceof SkipQuestion, desk.holds, page.caption], [true, true, 'Skip this scene? No']);
  page.tap('left');
  page.tap('confirm');
  assert.deepEqual(skip, [true]);
});

/** A page that only opens its window, and one with something to pick. */
class Empty extends Page {
  static tab = { window: 22, label: '音量調節', gloss: 'Volume' };

  opened = 0;

  open() {
    this.opened += 1;
    this.openWindow(26, { z: 500 });
  }
}

class Full extends Page {
  static tab = { window: 23, label: '振動/表示', gloss: 'Display' };

  open() {
    this.openWindow(28, { z: 500 });
    this.choose({
      items: ['a', 'b'].map((label) => ({ label, gloss: `Line ${label}`, box: () => [0, 0, 9, 9] })),
      light: (index) => { this.lit = index; },
      pick: (index) => { this.picked = index; },
      cancel: () => this.back(),
    });
  }
}

test('the commands start on the one chosen last, until another script is loaded', async () => {
  const page = await makeDesk();
  const game = makeGame(page.desk);
  const askAgain = () => {
    page.desk.clear();
    const answers = game.ask({ type: 'command' });
    page.run(20);
    return answers;
  };
  assert.deepEqual([askAgain(), page.caption], [[], 'Move']);
  page.click('調べる');
  const answers = askAgain();
  assert.equal(page.caption, 'Examine');
  page.tap('left');
  page.tap('confirm');
  assert.deepEqual([answers, game.lastCommand], [[1], 1]);
  game.lastCommand = 0;
  askAgain();
  assert.equal(page.caption, 'Move');
});

test('a frame turns its pages with the tabs, and goes into them and out again', async () => {
  const page = await makeDesk({ isCalm: false });
  const { desk } = page;
  const [empty, full] = [new Empty(), new Full()];
  let closed = 0;
  const frame = desk.open(new Frame({ name: 'Options', pages: [empty, full], closed: () => { closed += 1; } }));
  page.run(60);
  same(desk.active, frame);
  same(frame.page, empty);
  assert.deepEqual([desk.holds, page.caption], [true, 'Volume']);
  assert.deepEqual(page.shown(), ['音量調節', '振動/表示', '戻る']);

  page.tap('right');
  same(frame.page, full);
  assert.deepEqual([empty.isOpen, full.isOpen, frame.settled], [false, false, false], 'the old one goes first');
  page.run(90);
  assert.deepEqual([full.isOpen, frame.settled, full.lit, page.caption], [true, true, -1, 'Display']);
  assert.deepEqual(page.shown(), ['音量調節', '振動/表示', '戻る', 'a', 'b'], 'the mouse reaches both');

  page.takeSounds();
  page.tap('confirm');
  page.run(1);
  same(desk.active, full);
  assert.deepEqual([full.lit, page.caption, page.takeSounds()], [0, 'Line a', [SOUNDS.confirm]]);
  page.tap('down');
  page.tap('cancel');
  page.run(1);
  same(desk.active, frame);
  assert.deepEqual([frame.isInside, full.lit], [false, -1]);
  assert.deepEqual(page.takeSounds(), [SOUNDS.move, SOUNDS.cancel]);

  page.click('b');
  same(desk.active, full);
  assert.equal(full.picked, 1, 'a click on the page goes into it');
  page.click('音量調節');
  page.run(90);
  same(desk.active, empty);
  assert.equal(empty.opened, 2, 'a click on a tab goes into its page, too');
  page.tap('cancel');
  same(desk.active, frame); // a page with nothing to pick has a way out
  page.tap('cancel');
  assert.deepEqual([closed, frame.isOpen, empty.isOpen, desk.holds, page.shown()], [1, false, false, false, []]);
});

test('a frame that goes at once takes the page before along, also while the windows of that still close', async () => {
  const page = await makeDesk({ isCalm: false });
  const [first, second] = [new Full(), new Empty()];
  const frame = page.desk.open(new Frame({ pages: [first, second] }));
  page.run(60);
  const [old] = first.windows;
  page.tap('right');
  assert.deepEqual([first.isOpen, old.gone], [false, false]);
  frame.close({ atOnce: true });
  assert.equal(old.gone, true);
});

test('a frame with one page has no tabs to go to', async () => {
  const page = await makeDesk();
  let closed = 0;
  const only = new Full();
  page.desk.open(new Frame({ pages: [only], closed: () => { closed += 1; } }));
  page.run(20);
  same(page.desk.active, only);
  page.tap('cancel');
  assert.equal(closed, 1);
});

test('a tab and a question with a word of ours have it, and only that, though their files come later', async () => {
  const waiting = [];
  const files = new Assets((path) => new Promise((resolve) => { waiting.push(() => resolve(readData(path))); }));
  const { desk, run } = await makeDesk({ files });
  class Ours extends Empty {
    static tab = { window: 23, label: '没コンテンツ', gloss: 'Cut Content', isOurs: true };
  }
  const frame = desk.open(new Frame({ pages: [new Empty(), new Ours()] }));
  const look = { window: 25, panel: 1, title: '読み込み', text: 'a', about: 'b' };
  const question = desk.open(new Question({ ...look, start: 'no', answer() {} }));
  const notice = desk.open(new Notice(look));
  run();
  assert.equal(notice.windows[0].ready, false);
  for (const arrive of waiting.splice(0)) arrive();
  await Promise.all(files.coming);
  run();
  const words = ({ labels }, node) => labels.filter((label) => label.node === node).map(({ word }) => word);
  assert.deepEqual(words(frame.windows[2], 100), ['没コンテンツ']);
  for (const { windows: [window] } of [question, notice]) assert.deepEqual(words(window, 101), ['読み込み']);
});

test('the windows of the story can be hidden, and any key brings them back', async () => {
  const page = await makeDesk();
  const { desk } = page;
  const results = [];
  const list = desk.open(new ListScreen({ lines: PLACES, pick: (i) => results.push(i) }));
  page.run(20);
  desk.hidden = true;
  page.run(1);
  assert.deepEqual([list.windows[0].hidden, page.shown(), page.caption], [true, [], '']);
  const before = page.groups[0].focused;
  assert.equal(page.tap('confirm'), true);
  assert.deepEqual([list.windows[0].hidden, results, page.shown()], [false, [], PLACES]);
  assert.equal(page.groups[0].focused, before + 1, 'the focus is back on the list');
  desk.hidden = true;
  assert.deepEqual([desk.click(1, 1), desk.hidden], [true, false]);
  desk.hidden = true;
  desk.open(new Question({ text: 'x', about: 'x', start: 'yes', answer: () => {} }));
  assert.equal(desk.hidden, false, 'what is asked has to be seen');
});

test('a plate that is hidden as out of reach is not seen on its way out', async () => {
  const page = await makeDesk({ isCalm: false });
  const { desk } = page;
  const windows = [];
  const add = desk.add.bind(desk);
  desk.add = (window, options) => {
    windows.push(window);
    add(window, options);
  };
  const list = desk.open(new ListScreen({ lines: PLACES, pick: () => {}, cancel: () => {} }));
  page.run(60);
  const plate = windows.find((window) => !list.windows.includes(window));
  assert.equal(plate.hidden, false);
  const question = desk.open(new Question({ text: 'x', about: 'x', start: 'yes', answer: () => {} }));
  page.run(60);
  assert.equal(plate.hidden, true, 'the question lies over it');
  question.close();
  list.close();
  desk.open(new ListScreen({ lines: PLACES, pick: () => {} }));
  for (let i = 0; i < 30; i += 1) {
    assert.ok(plate.hidden || plate.gone);
    page.run(1);
  }
});

test('without the windows the page is told once, whatever is open', async (t) => {
  const withList = async (options, spoil) => {
    const page = await makeDesk(options);
    const warnings = await quietly(t, async () => {
      page.desk.open(new ListScreen({ lines: PLACES, pick: () => {} }));
      page.run(20);
      spoil(page);
      page.run(5);
      for (let i = 0; i < 400; i += 1) {
        page.run();
        page.desk.draw();
      }
    });
    same(page.desk.active, null);
    assert.deepEqual([page.desk.working, page.shown(), page.takeSounds()], [false, [], ['plain']]);
    assert.equal(warnings.length, 1);
    return warnings[0];
  };
  assert.match(await withList({ draw: () => { throw new Error('no memory'); } }, () => {}), /no memory/);
  assert.match(await withList({}, ({ view }) => { view.lost = true; }), /graphics card/);
  assert.match(await withList({}, ({ desk }) => {
    class Broken extends Screen {
      update() { throw new Error('broken'); }
    }
    desk.open(new Broken());
  }), /broken/);
  assert.match(await withList({}, ({ desk }) => {
    class Unopened extends Screen {
      open() { throw new Error('not open'); }
    }
    desk.open(new Unopened());
  }), /not open/);
  assert.match(await withList({ files: new Assets(() => null) }, () => {}), /window 40/);
});

test('the graphics card has as long to come back on a screen that draws more often', async () => {
  const page = await makeDesk();
  page.view.lost = true;
  for (let i = 0; i < 280; i += 1) {
    page.run();
    for (let k = 0; k < 4; k += 1) page.desk.draw(); // 240 times a second
  }
  page.view.lost = false;
  page.run(300);
  page.desk.draw();
  assert.equal(page.desk.working, true);
});

test('plain from the start: asked for, not possible, or without its pictures', async (t) => {
  const asked = await makeDesk({ openView: null });
  assert.deepEqual([asked.desk.working, asked.takeSounds()], [false, []]);
  const warnings = await quietly(t, async () => {
    const without = await makeDesk({ openView: () => { throw new Error('no WebGL'); } });
    assert.deepEqual([without.desk.working, without.takeSounds()], [false, []]);
    const bare = await makeDesk({ missing: ['001', '016'] });
    assert.deepEqual([bare.desk.working, bare.takeSounds()], [false, ['plain']]);
  });
  assert.match(warnings.join('\n'), /no WebGL[^]*001, 016/);
});

test('all that is asked has its screen, and all files of the windows are loaded', () => {
  for (const Type of Object.values(ASKED)) assert.ok(Type.prototype instanceof Screen);
  for (const n of [11, 15, 20, 39, 40, 41, 60]) assert.ok([...FIRST_WINDOWS, ...OTHER_WINDOWS].includes(n), `window ${n}`);
});

test('an arrow lights up while its page comes, and is gone where there is none', async () => {
  const { desk, run, shown, click } = await makeDesk();
  let page = 0;
  class Pages extends Screen {
    open() {
      this.arrows = this.addButtons(new Arrows(this, { turn: (step) => this.turn(step), has: (step) => page + step >= 0, stay: 3 }));
      this.window = this.arrows.open(50, { z: 500, names: ['Page before', 'Page after'] });
    }

    turn(step) {
      page += step;
      this.arrows.light(step);
      this.arrows.change();
    }
  }
  const screen = desk.open(new Pages());
  run(60);
  assert.deepEqual(shown(), ['次へ']);
  assert.deepEqual([...screen.window.hiddenNodes], [100]);
  click('次へ');
  run(2);
  assert.deepEqual([...screen.window.lit], [101]);
  run(1);
  assert.deepEqual([shown(), [...screen.window.lit]], [['前へ', '次へ'], []]);
});
