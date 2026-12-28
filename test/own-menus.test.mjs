// The menus that the player opens: when they may, and how one takes the place of another.
import assert from 'node:assert/strict';
import test from 'node:test';
import { OwnMenus } from '../web/own-menus.mjs';
import { SOUNDS } from '../web/windows/choice.mjs';
import { FilePage } from '../web/windows/files.mjs';
import { Frame } from '../web/windows/frame.mjs';
import { HelpScreen } from '../web/windows/help.mjs';
import { HintScreen } from '../web/windows/hint.mjs';
import { DisplayPage, VolumePage } from '../web/windows/options.mjs';
import { PauseMenu } from '../web/windows/pause.mjs';
import { LogScreen } from '../web/windows/log.mjs';
import { ListScreen, Question } from '../web/windows/prompts.mjs';
import { makeDesk } from './bare-desk.mjs';

globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.document = { // the log listens to the wheel and to fingers
  getElementById: () => Object.assign(new EventTarget(), {
    style: {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 480 }),
  }),
};

/** A story that waits at a line, or the title with `story: null`. */
async function makeGame({ story, canSave = true, bad = false } = {}) {
  const page = await makeDesk();
  page.rest = 20;
  const { desk } = page;
  const left = [];
  const game = {
    desk, canSave, fullScreen: { isPossible: false, isOn: false }, settings: { textSpeed: 2, autoPause: 2, skip: 2, storyVoice: 9, storyMusic: 5, storyEffects: 5 }, roll: null, problem: null,
    story: story === undefined ? { request: null, log: [], window: { waiting: true, open: true }, variables: { flag: () => bad } } : story,
    toTitle: () => left.push('title'),
    skipScene: () => left.push('skip'),
    canQuickSave: true, hasQuickSave: true, hasHint: true, title: { ready: true }, quickLoad: () => left.push('quick load'),
    notify: (text) => left.push(text), findHint: async () => ['移動 → 屋上'], extras: { chapters: [] },
    chart: { isEmpty: true, chapter: null, chapters: [], stepsOf: () => [] },
    plain: { openFiles: (at) => left.push(['plain', at]) },
  };
  const menus = new OwnMenus(game);
  game.menus = menus;
  /** Does something to the menus. Gives the class of the screen or page that has the keys then. */
  const after = (act) => {
    act(menus);
    page.run(40);
    return desk.active?.constructor ?? null;
  };
  return Object.assign(page, { game, menus, after, left });
}

test('each menu takes the place of the one before, and the same key closes it again', async () => {
  const { after, desk } = await makeGame();
  assert.equal(after((menus) => menus.openHelp()), HelpScreen);
  assert.equal(after((menus) => menus.openPause()), PauseMenu);
  assert.equal(desk.find(HelpScreen), null);
  assert.equal(after((menus) => menus.openPause()), null);
  assert.equal(after((menus) => menus.openHelp()), HelpScreen);
  assert.equal(after((menus) => menus.openHelp()), null);
  after((menus) => menus.openFiles());
  assert.ok(desk.find(FilePage));
  after((menus) => menus.openFiles());
  assert.equal(desk.active, null);
});

test('what is picked in the pause menu has the picture for itself, and leads back to it', async () => {
  const { after, desk, game, click, tap, run } = await makeGame();
  after((menus) => menus.openPause());
  const menu = desk.active;
  click('ロード');
  run(40);
  assert.equal(desk.active.constructor, FilePage);
  assert.ok(menu.windows.every(({ hidden }) => hidden));
  after((menus) => menus.openFiles('options'));
  assert.equal(desk.active.constructor, VolumePage, 'one takes the place of the other');
  tap('cancel'); // to the tabs
  tap('cancel');
  assert.ok(desk.active === menu && menu.windows.every(({ hidden }) => !hidden));

  game.sound = { stopVoice() {} };
  click('読み返しモード');
  run(40);
  assert.equal(desk.active.constructor, LogScreen);
  tap('cancel');
  click('ボタン確認');
  run(40);
  assert.equal(desk.active.constructor, HelpScreen);
  assert.equal(after((menus) => menus.openPause()), PauseMenu, 'the key for the pause leads back, too');
  assert.ok(desk.active === menu);
  tap('cancel');
  assert.equal(desk.active, null);
});

test('the buttons lead into the page, and the key to the tabs', async () => {
  const { after, menus, takeSounds } = await makeGame();
  assert.equal(after(() => menus.openFiles('save')), FilePage);
  assert.equal(after(() => menus.openFiles('options')), VolumePage, 'from one page to the other');
  assert.deepEqual(takeSounds(), [SOUNDS.files, SOUNDS.files]);
});

test('from the title the options begin on the tabs, so that one step back leaves them', async () => {
  const { after, menus, desk, tap, run } = await makeGame({ story: null, canSave: false });
  after(() => menus.openFiles('options'));
  assert.equal(desk.active.constructor, VolumePage);
  desk.clear();
  after(() => menus.openFiles('options', { inside: false }));
  assert.ok(desk.active instanceof Frame);
  assert.ok(desk.find(VolumePage), 'on the page of the options all the same');
  tap('cancel');
  run(60);
  assert.equal(desk.active, null);
});

test('after an error the plain dialogs open, for the windows stand still', async () => {
  const { game, after, menus, left, desk } = await makeGame();
  game.problem = 'x';
  after(() => menus.openFiles('load'));
  after(() => menus.openFiles());
  assert.deepEqual([left, desk.active], [[['plain', 'load']], null]);
});

test('a hint and the flowchart open over the story, and the quick save is loaded after a question', async () => {
  const { after, menus, left, desk, game, tap, run } = await makeGame();
  assert.equal(after(() => menus.openHint()), HintScreen);
  await null;
  run();
  const lines = () => desk.active.windows[0].areas.get(300).lines.map(({ text }) => text);
  assert.deepEqual(lines(), ['ヒント', '移動 → 屋上']);
  tap('confirm');
  assert.equal(desk.active, null);

  menus.openChart();
  assert.equal(desk.active, null); // there is nothing in it yet

  assert.equal(after(() => menus.askToQuickLoad()), Question);
  after(() => menus.askToQuickLoad());
  tap('confirm');
  assert.deepEqual([left, desk.active], [['quick load'], null]); // it was asked once
  game.hasQuickSave = false;
  after(() => menus.askToQuickLoad());
  assert.deepEqual([left[1], desk.active], ['クイックセーブがありません', null]);
  game.hasHint = false;
  assert.equal(after(() => menus.openHint()), null);
});

test('in a cutscene the pause menu has the line for skipping it, and nothing for the text', async () => {
  const story = {
    inCutscene: 101, canSkipCutscene: true, request: null, window: { waiting: false, open: false }, variables: { flag: () => false },
  };
  const { after, menus, left, desk, shown, click, tap } = await makeGame({ story, canSave: false });
  assert.equal(after(() => menus.openPause()), PauseMenu);
  assert.deepEqual(shown(), [
    'ゲームに戻る', 'イベントをスキップ', 'ロード', 'オプション', 'ボタン確認', 'タイトルに戻る', 'クイックロード', 'ヒント', 'フローチャート',
  ]);
  assert.equal(menus.canLog, false);
  click('イベントをスキップ');
  assert.deepEqual([left, desk.active], [['skip'], null], 'the game asks');
  story.canSkipCutscene = false;
  after(() => menus.openPause());
  tap('down');
  tap('confirm');
  assert.deepEqual([left, desk.active.constructor], [['skip'], PauseMenu], 'not at every moment');
});

test('without a story there are only the pages that make sense', async () => {
  const { after, menus, desk, shown, takeSounds } = await makeGame({ story: null, canSave: false });
  assert.equal(after(() => menus.openFiles()), null, 'the key does nothing on the title');
  assert.equal(after(() => menus.openFiles('load')), FilePage);
  assert.ok(!shown().includes('セーブ'));
  assert.equal(after(() => menus.openFiles('options')), VolumePage);
  assert.equal(desk.find(DisplayPage), null, 'it is the other tab');
  assert.deepEqual(takeSounds(), []);
  assert.deepEqual([menus.canPause, menus.canHelp], [false, true]);
});

test('on the way to a bad end the options are left, though nothing can be saved', async () => {
  const usual = await makeGame({ canSave: false });
  assert.equal(usual.after((menus) => menus.openFiles()), null);
  const { after, desk } = await makeGame({ canSave: false, bad: true });
  after((menus) => menus.openFiles());
  assert.ok(desk.find(VolumePage));
});

test('where the story needs an answer first, nothing else opens', async () => {
  for (const type of ['save', 'skip', 'fight', 'continue', 'look', 'items']) {
    const { game, menus } = await makeGame();
    game.story.request = { type };
    const isPicture = ['look', 'items'].includes(type); // there the pause menu is the only way to the rest
    assert.deepEqual([menus.canPause, menus.canLog, menus.offersPause], [isPicture, false, false], type);
  }
  const { game, menus, desk, after } = await makeGame();
  game.story.request = { type: 'choice' };
  const list = desk.open(new ListScreen({ lines: ['a'], pick() {} }));
  assert.equal(after(() => menus.openPause()), PauseMenu, 'but over a list they do');
  assert.equal(list.isOpen, true);
});

test('leaving is asked over what is open, and nothing opens over the question', async () => {
  const { after, menus, desk, click, left, tap } = await makeGame();
  after(() => menus.openPause());
  after(() => menus.askToLeave());
  assert.equal(menus.mustAnswer, true);
  const { active } = desk;
  after(() => menus.openHelp());
  assert.ok(desk.active === active);
  tap('cancel');
  assert.deepEqual([desk.active.constructor, left], [PauseMenu, []]);
  after(() => menus.askToLeave());
  click('はい');
  assert.deepEqual(left, ['title']);
});

test('the windows of the story can be hidden while one is open', async () => {
  const { menus, desk, game, after } = await makeGame();
  menus.toggleWindows();
  assert.equal(desk.hidden, true);
  menus.toggleWindows();
  assert.equal(desk.hidden, false);
  after(() => menus.openPause());
  menus.toggleWindows();
  assert.equal(desk.hidden, false, 'not under the pause menu');
  after(() => menus.openPause());
  game.story.window.open = false;
  menus.toggleWindows();
  assert.equal(desk.hidden, false);
});
