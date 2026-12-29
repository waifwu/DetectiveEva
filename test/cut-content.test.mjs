// What was cut from the game: each piece plays alone, to its own end and no further, and the page of EXTRA that has them.
// Run with: node --test test/
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { readCutScript } from '../cut-scripts.mjs';
import { CUT_FIGHTS } from '../engine/battle/fight.mjs';
import { SLOT } from '../engine/battle/states.mjs';
import { describeItem } from '../engine/items.mjs';
import { textWidth } from '../engine/letters.mjs';
import { LookAhead, placeOf } from '../engine/lookahead.mjs';
import { Script } from '../engine/source.mjs';
import { Stage } from '../engine/stage.mjs';
import { Story } from '../engine/story.mjs';
import { TITLE_MUSIC } from '../engine/title.mjs';
import { t, useTexts } from '../engine/translation.mjs';
import { Variables } from '../engine/variables.mjs';
import { readExtras } from '../extras.mjs';
import { ITEMS, LANGUAGES, readTexts } from '../text/texts.mjs';
import { CUT_CONTENT, CUT_PAGES, CUT_PARTS, recordingsOf } from '../web/cut-content.mjs';
import { pathOf } from '../web/enlarged.mjs';
import { OwnMenus } from '../web/own-menus.mjs';
import { pauseWays } from '../web/pause-ways.mjs';
import { CutPage } from '../web/windows/cut.mjs';
import { DetailScreen } from '../web/windows/evidence.mjs';
import { PictureScreen } from '../web/windows/picture.mjs';
import { makeDesk } from './bare-desk.mjs';
import { GAME, blankPicture, listScripts, readScript } from './files.mjs';
import { SECOND, begin, step, tell, until } from './telling.mjs';

// The pieces themselves

/** Plays a piece alone to its end. Gives the lines that were read and what went wrong. */
function playAlone(alone, act = () => {}) {
  const game = tell();
  const { story } = game;
  let lines = 0;
  story.start({ alone });
  until(game, () => {
    if (story.window.waiting) {
      lines += 1;
      story.press();
    }
    act(game);
    return story.over;
  });
  return { over: story.over, lines, troubles: game.troubles(), fights: story.battle ? [story.battle.id] : [] };
}

const byId = (id) => CUT_CONTENT.find((entry) => entry.id === id);

test('every scene ends by itself, with all of its lines and nothing missing', () => {
  const lines = { sorry: 11, gun: 6, map: 5, tooth: 36, plug: 33, lines: 12, deputy: 24, ward: 8, miss: 6, demo: 13, camera: 0 };
  assert.deepEqual(CUT_CONTENT.filter(({ scene, cutscene, steps }) => (scene || cutscene) && !steps).map(({ id }) => id), Object.keys(lines));
  for (const [id, count] of Object.entries(lines)) {
    const { scene: name, cutscene: fight } = byId(id);
    assert.deepEqual(playAlone({ name, fight }), { over: 'title', lines: count, troubles: [], fights: [] }, id);
  }
});

test('the camera rehearsal can be seen: nothing lies over it', () => {
  const game = tell();
  game.story.start({ alone: { fight: byId('camera').cutscene } });
  for (let i = 0; i < 2 * SECOND; i += 1) step(game);
  assert.equal(game.story.stage.cover.closed, false);
});

test('a place comes again for each step of the story, and leaving the last one leads back', () => {
  const places = CUT_CONTENT.filter(({ steps }) => steps);
  assert.equal(places.length, 6);
  for (const { scene, steps } of places) {
    const game = tell();
    const { story } = game;
    const seen = [];
    story.start({ alone: { name: scene, steps } });
    until(game, () => {
      if (story.request?.type === 'command') seen.push(story.variables.number(12));
      if (story.request) story.answer(0); // "Move", and then the first place there is
      return story.over;
    });
    assert.deepEqual([story.over, seen, game.troubles()], ['title', steps, []], scene);
  }
});

test('what is said at the steps of a place is more than a note that it is missing', () => {
  for (const { scene, steps } of CUT_CONTENT) {
    for (const at of steps ?? []) {
      const game = tell();
      const { story } = game;
      const said = [];
      let ways = [1, 2]; // "Talk" and "Examine"
      story.start({ alone: { name: scene, steps: [at] } });
      until(game, () => {
        if (story.window.waiting) {
          said.push(story.window.lines.join(''));
          story.press();
        }
        if (story.request && ways.length) {
          story.answer(ways[0]);
          ways = ways.slice(1);
        }
        return story.request && !ways.length;
      });
      assert.ok(said.some((text) => text && !text.includes('セリフ追加待ち')), `${scene} ${at}`);
    }
  }
});

/** A script without its notes. */
const withoutNotes = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
const LIVE = [...listScripts('adv'), ...listScripts('btl')].map((path) => withoutNotes(readScript(path))).join('\n');

test('what was commented out comes back without the notes around it, and the game itself never says it', () => {
  for (const [id, count] of [['sorry', 10], ['gun', 6], ['map', 5], ['lines', 12]]) {
    const text = withoutNotes(readScript(`adv/${byId(id).scene}`));
    const voices = [...text.matchAll(/<v (\w+)>/g)].map(([, name]) => name);
    assert.equal(voices.filter((name) => !LIVE.includes(name)).length, count, id);
    assert.equal(text.match(/「/g).length, text.match(/」/g).length, id);
    assert.doesNotMatch(text, /-{5}|削除しました/, id);
  }
  assert.equal(readCutScript('adv/01/03', readScript), null);
});

test('each prototype is over when it is won and when it is lost, and leads no further', () => {
  assert.deepEqual(CUT_CONTENT.flatMap(({ fight }) => fight ?? []), CUT_FIGHTS);
  for (const fight of CUT_FIGHTS) {
    const inFight = (act) => ({ story }) => { if (story.battle?.phase === 'fight') act(story); };
    const won = playAlone({ fight }, inFight((story) => story.skipFight()));
    assert.deepEqual(won, { over: 'title', lines: 0, troubles: [], fights: [fight] });
    if (fight < 17) continue; // in 7 and 9 nobody can hurt the player, and they have no rule for it
    let isDead = false;
    const lost = playAlone({ fight }, inFight(({ battle }) => {
      if (!isDead) battle.arena.player.die();
      isDead = true;
    }));
    assert.equal(lost.over, 'title', `fight ${fight}, lost`);
  }
});

test('the story itself still goes on after its fights and scenes', () => {
  const game = tell({ scripts: { 'adv/t': '<adv 00/gameshow>' } });
  game.story.start({ alone: { name: '07/08' } });
  assert.ok(game.story.alone);
  game.story.start({ name: 't' });
  assert.equal(game.story.alone, null);
});

test('nothing is loaded ahead that lies behind the piece', async () => {
  const needsOf = async (options) => {
    const story = new Story({ script: readScript, stage: new Stage(blankPicture) });
    story.start(options);
    while (!story.window.waiting) story.update();
    return (await new LookAhead({ script: readScript }).run(placeOf(story))).needs.map(({ kind }) => kind);
  };
  assert.ok((await needsOf({ name: '07/08' })).includes('fight'));
  assert.ok(!(await needsOf({ alone: { name: '07/08' } })).includes('fight'));
});

// What the texts say of the fights

test('fight 7: Shinji has no motion for the throw', () => {
  const { player } = begin(7).arena;
  assert.deepEqual([player.n, player.hasClip(SLOT.throwIt)], [1, false]);
});

test('fight 9: Unit-02 runs after the player, and fights what comes near', () => {
  const game = begin(9);
  const { arena } = game;
  const [two, one] = [arena.find(102, -1), arena.player];
  const apart = () => Math.hypot(two.position[0] - one.position[0], two.position[2] - one.position[2]);
  const pin = arena.characters.find(({ n }) => n === 303);

  two.setPosition([one.position[0], two.position[1], one.position[2] + 900]);
  until(game, () => two.mind.state === 'follow' && apart() < 320, 20 * SECOND);
  assert.equal(two.mind.target, null);

  pin.setPosition([two.position[0], pin.position[1], two.position[2] + 250]);
  until(game, () => two.mind.state !== 'follow', 2 * SECOND);
  assert.equal(two.mind.target, pin);
});

test('fights 17 and 18: the enemies are copies of Unit-01, with the health of the player', () => {
  for (const [fight, enemies] of [[17, 1], [18, 2]]) {
    const { characters, player } = begin(fight).arena;
    const others = characters.filter((one) => one !== player && one.n === player.n);
    assert.deepEqual([player.n, others.length], [101, enemies]);
    others[0].hp -= 50;
    assert.equal(others[0].hp, player.hp);
  }
});

// The page

for (const language of ['ja', ...LANGUAGES]) test(`${language}: the cut content has labels and descriptions that fit`, (context) => {
  const book = language === 'ja' ? null : readTexts(language);
  useTexts(book);
  context.after(() => useTexts(null));
  const hasText = (key) => assert.ok(book ? book.words[key] : key, key);
  for (const { head } of CUT_PARTS) hasText(head);
  for (const { label, about, codes } of CUT_CONTENT) {
    hasText(label);
    hasText(about);
    const rows = t(about).split('\n');
    assert.ok(rows.length <= (codes === undefined ? 3 : 2), t(about));
    assert.ok(rows.every((row) => textWidth(row, 18) <= 535), t(about)); // a little more than the room: that is pressed together
  }
});

test('the pictures are in neither the gallery nor in use twice', () => {
  const shown = new Set(readExtras().gallery.flatMap(({ pictures }) => pictures));
  const cut = CUT_CONTENT.flatMap(({ pictures = [] }) => pictures);
  assert.equal(new Set(cut).size, cut.length);
  assert.equal(cut.length, 60);
  assert.ok(cut.every((picture) => !shown.has(picture)));
  for (const picture of cut) assert.ok(existsSync(join(GAME, 'data/DATA01/d/tex', `${pathOf(picture)}.png`)), String(picture));
  const used = (kind, n) => new RegExp(`<${kind} n=0*${Number(n)}\\b`).test(LIVE);
  assert.deepEqual(cut.filter((picture) => (typeof picture === 'number' ? used('cg', picture) : picture.startsWith('bg/') && used('bg', picture.slice(3)))), []);
});

test('the recordings are those that no script and no fight plays, and each belongs to one piece', () => {
  const { unheard, lines } = readExtras();
  assert.equal(unheard.length, 1303);
  assert.deepEqual(unheard.filter((name) => LIVE.includes(`<v ${name}>`) || lines.includes(name)), []);
  assert.ok(!unheard.includes('snj0150092'), 'said in the fight with Kaworu');
  const pieces = CUT_CONTENT.filter(({ codes }) => codes !== undefined).map((entry) => recordingsOf(entry, unheard));
  assert.ok(pieces.every((names) => names.length));
  assert.deepEqual(pieces.flat().sort(), unheard);
});

/** EXTRA, opened as the title does, or on the way back from a piece. */
async function openExtra(options, { isCalm = true } = {}) {
  const page = await makeDesk({ isCalm });
  const { desk } = page;
  const [played, voices, tunes] = [[], [], []];
  const sizes = { cg: [640, 348], std: [263, 346], tcg: [147, 110] };
  const pictures = { get: (path) => {
    const [width, height] = sizes[path.split('/')[0]] ?? [128, 96];
    return { path, ready: true, missing: false, width, height };
  } };
  const items = new Script(ITEMS, readScript(ITEMS));
  const game = {
    desk, extras: readExtras(), seen: null, pictures, story: null, title: { ready: true },
    playTune: (n) => tunes.push(n), playVoice: (name) => voices.push(name), playCut: ({ id }) => played.push(id),
    describe: (id) => describeItem(items, id, new Variables()),
  };
  game.menus = new OwnMenus(game);
  game.menus.openExtra(options);
  page.rest = 20;
  page.run(40);
  const words = (id) => [...desk.find(CutPage).windows].find(({ n }) => n === null).areas.get(id).lines.map(({ text }) => text).join('\n');
  page.about = () => words('about');
  page.heard = () => words('heard');
  page.heads = () => [words('head 0'), words('head 1')];
  return Object.assign(page, { game, played, voices, tunes });
}

test('the third tab of EXTRA lists the pieces, says what each one is, and plays them', async () => {
  const page = await openExtra();
  assert.equal(page.desk.find(CutPage), null);
  page.click('没コンテンツ');
  if (!(page.desk.active instanceof CutPage)) page.tap('confirm');
  assert.ok(page.desk.active instanceof CutPage);
  for (const parts of CUT_PAGES) {
    assert.deepEqual(page.heads(), [parts[0].head, parts[1]?.head ?? '']);
    const shown = page.shown();
    for (const { label } of parts.flatMap(({ entries }) => entries)) assert.ok(shown.includes(label), label);
    assert.equal(page.about(), parts[0].entries[0].about);
    page.desk.active.turn(1);
    page.run(20);
  }
  assert.equal(page.about(), CUT_CONTENT[0].about, 'after the last page comes the first');

  page.tap('right');
  assert.equal(page.about(), CUT_CONTENT[1].about);
  page.tap('down');
  page.tap('confirm');
  page.click('街の地図');
  assert.deepEqual(page.played, ['tooth', 'map']);
});

test('on the page of the fights the evidence stands beside them, and opens with its text', async () => {
  const page = await openExtra({ cut: 'fight 7' });
  page.tap('right');
  assert.equal(page.about(), byId('item 150').about);
  page.tap('confirm');
  assert.ok(page.desk.active instanceof DetailScreen);
  assert.equal(page.desk.active.windows[0].areas.get(301).lines[0].text, 'キール');
  const front = Math.max(...page.desk.active.windows.map(({ z }) => z));
  assert.ok(front < Math.min(...page.desk.find(CutPage).windows.map(({ z }) => z)), 'in front of the page');
  page.tap('confirm');
  assert.ok(page.desk.active instanceof CutPage);
  page.tap('left');
  page.tap('confirm');
  assert.deepEqual(page.played, ['fight 7']);
});

test('the cursor goes by where the pieces stand, though the evidence beside the fights ends before them', async () => {
  const page = await openExtra({ cut: 'fight 7' });
  const walk = (...keys) => keys.map((key) => {
    page.tap(key);
    return CUT_CONTENT.find(({ gloss }) => gloss === page.caption).id;
  });
  assert.deepEqual(walk('down', 'down', 'down', 'down', 'up'), ['fight 9', 'fight 17', 'fight 18', 'fight 7', 'fight 18']);
  assert.deepEqual(walk('right', 'up', 'right'), ['fight 18', 'fight 17', 'fight 17'], 'nothing stands beside them');
  assert.deepEqual(walk('up', 'right', 'down', 'down'), ['fight 9', 'item 151', 'fight 17', 'fight 18']);
  const pages = CUT_PAGES.map((parts) => parts[0].entries[0].id);
  const at = pages.indexOf('fight 7');
  assert.deepEqual(walk('left'), [pages[at - 1]], 'off the side it turns the page');
});

test('recordings play one after the other, without the music, which comes back', async () => {
  const page = await openExtra({ cut: 'mst' });
  const names = recordingsOf(byId('mst'), page.game.extras.unheard);
  assert.equal(page.heard(), `0 / ${names.length}`);
  page.tap('confirm');
  page.tap('confirm');
  assert.deepEqual([page.voices, page.tunes], [names.slice(0, 2), [0]]);
  assert.equal(page.heard(), `2 / ${names.length}   ${names[1]}`);
  page.tap('cancel');
  assert.ok(page.desk.active instanceof CutPage, 'the first press only stops it');
  assert.deepEqual([page.voices.at(-1), page.tunes.at(-1)], [null, TITLE_MUSIC]);
  page.tap('confirm');
  assert.equal(page.voices.at(-1), names[2]);
  page.desk.active.turn(1);
  assert.deepEqual([page.voices.at(-1), page.tunes.at(-1)], [null, TITLE_MUSIC]);
});

test('its pictures open on the whole screen, one version after the other', async () => {
  const page = await openExtra({ cut: 'monitor' });
  page.tap('confirm');
  assert.ok(page.desk.active instanceof PictureScreen);
  assert.match(page.caption, /version 1 of 3/);
  page.run(40);
  const [shown] = [...page.desk.active.windows].find(({ n }) => n === null).pictures.slice(-1);
  assert.deepEqual([shown.height, shown.y], [348, 240], 'as high as it is, in the middle');
  page.tap('confirm');
  assert.match(page.caption, /version 2 of 3/);
  page.tap('cancel');
  assert.ok(page.desk.active instanceof CutPage);
  assert.deepEqual(page.played, []);
});

test('what is smaller than the screen lies on black, thumbnails twice as big, and the one before it goes', async () => {
  const page = await openExtra({ cut: 'faces' }, { isCalm: false });
  page.run(60);
  page.tap('confirm');
  page.run(60);
  const [layer, ground] = page.desk.active.windows;
  assert.deepEqual([ground.pictures[0].image, ground.pictures[0].width, ground.pictures[0].height, ground.pictures[0].alpha], [undefined, 640, 480, 1]);
  assert.ok(layer.z < ground.z);
  page.desk.press('confirm');
  page.run(3);
  const [before, after] = layer.pictures;
  assert.ok(after.alpha > 0 && Math.abs(before.alpha + after.alpha - 1) < 1e-6);
  assert.equal(ground.pictures[0].alpha, 1);

  const small = await openExtra({ cut: 'episodes' });
  small.tap('confirm');
  small.run(40);
  const [card] = small.desk.active.windows[0].pictures;
  assert.deepEqual([card.width, card.height, card.y], [294, 220, 240]);
});

test('after a piece the cursor is on it again', async () => {
  for (const { id, gloss } of CUT_CONTENT) {
    const page = await openExtra({ cut: id });
    assert.ok(page.desk.active instanceof CutPage);
    assert.equal(page.caption, gloss);
  }
});

test('the pause of a piece leads back to EXTRA, not to the title', () => {
  const leave = (cut) => pauseWays({
    cut, story: { battle: { result: -1 } }, roll: null, menus: {}, canSave: false, desk: { working: true }, pad: null,
  }).at(-1);
  assert.deepEqual([leave(CUT_CONTENT[0]).label, leave(CUT_CONTENT[0]).gloss], ['ＥＸＴＲＡに戻る', 'Back to EXTRA']);
  assert.equal(leave(null).label, 'タイトルに戻る');
});
