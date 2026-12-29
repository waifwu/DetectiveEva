// The game in English and Spanish: that no text is missing or stands at the wrong place, that it fits, and that a story
// told in another language is the same story.
// Run with: node --test test/
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test, { after, beforeEach } from 'node:test';

import { CUT_SCRIPTS } from '../cut-scripts.mjs';
import { FightTalk } from '../engine/battle/talk.mjs';
import { Talk } from '../engine/cutscene-commands.mjs';
import { describeItem } from '../engine/items.mjs';
import { ADVANCES } from '../engine/latin.mjs';
import { textWidth, wrap } from '../engine/letters.mjs';
import { parse } from '../engine/roll.mjs';
import { Script } from '../engine/source.mjs';
import { Stage } from '../engine/stage.mjs';
import { LATIN, Story } from '../engine/story.mjs';
import { fill, isTranslated, language, pictureAddress, scriptOf, t, translatedPicture, useTexts } from '../engine/translation.mjs';
import { Variables } from '../engine/variables.mjs';
import { Window } from '../engine/windows.mjs';
import { readExtras } from '../extras.mjs';
import { ITEMS, LANGUAGES, picturesOf, readEntries, readScripts, readTexts, typeset } from '../text/texts.mjs';
import { readUnits } from '../text/units.mjs';
import { ModelKit } from '../web/three/model-kit.mjs';
import { DetailScreen } from '../web/windows/evidence.mjs';
import { FightPause } from '../web/windows/hud/pause.mjs';
import { LogView } from '../web/windows/log.mjs';
import { ListScreen } from '../web/windows/prompts.mjs';
import { createAssets } from './assets.mjs';
import { makeDesk } from './bare-desk.mjs';
import { GAME, blankPicture, listScripts, readScript } from './files.mjs';

const JAPANESE = /[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]/;
const isBlank = (text) => !text.trim();
const BY_PLACE = new Set(['m', 'st', 'talk']); // all other kinds go by their words
const STORY = [...listScripts('adv').filter((path) => path !== ITEMS), ...listScripts('btl'), ...CUT_SCRIPTS];

/** By language. */
const BOOKS = Object.fromEntries(LANGUAGES.map((name) => [name, readTexts(name)]));
const english = BOOKS.en;
const units = new Map(STORY.map((path) => [path, readUnits(readScript(path)).filter(({ ja }) => !isBlank(ja))]));
const all = STORY.flatMap((path) => units.get(path).map((unit) => ({ ...unit, path })));
const where = ({ path, line, ja }) => `${path}:${line} ${ja}`;

beforeEach(() => useTexts(english));
after(() => useTexts(null));

/** Runs a test for each language, with its texts. */
const inEach = (what, check) => LANGUAGES.forEach((name) => test(`${name}: ${what}`, () => {
  useTexts(BOOKS[name]);
  return check(BOOKS[name], name);
}));

// The files

inEach('every line, subtitle and radio line has its text at its place', ({ messages }) => {
  const without = all.filter(({ kind, path, pos }) => BY_PLACE.has(kind) && isBlank(messages[path]?.[pos] ?? ''));
  assert.deepEqual(without.map(where), []);
});

inEach('every name, place, choice and help text is there', ({ words }) => {
  const known = (text) => Object.hasOwn(words, text);
  assert.deepEqual(all.filter(({ kind, ja }) => !BY_PLACE.has(kind) && !known(ja)).map(where), []);
  assert.deepEqual(all.filter(({ speaker }) => speaker && !known(speaker)).map((unit) => `${unit.speaker}: ${where(unit)}`), []);
});

test('all languages have the same words, and none is empty', () => {
  for (const name of LANGUAGES) {
    assert.deepEqual(Object.keys(BOOKS[name].words).sort(), Object.keys(english.words).sort(), name);
    assert.deepEqual(Object.entries(BOOKS[name].words).filter(([, text]) => isBlank(text)), [], name);
  }
});

inEach('prompts preserve every slot for a file name', ({ words }) => {
  for (const [source, translated] of Object.entries(words)) {
    assert.equal(translated.split('＊').length, source.split('＊').length, translated);
  }
});

inEach('the Japanese beside a text is what the script has there', (_, name) => {
  const wrong = [];
  for (const [path, entries] of readScripts(name)) {
    const script = readScript(path);
    const places = new Map((units.get(path) ?? []).map(({ pos, ja, speaker = '' }) => [pos, { ja, speaker }]));
    for (const { pos, who, ja } of entries) {
      const isRight = path === ITEMS ? script.startsWith(ja, pos)
        : places.get(pos)?.ja.trimEnd() === ja && (who.startsWith('[') || who === places.get(pos).speaker);
      if (!isRight) wrong.push(`${path} @${pos} ${ja}`);
    }
  }
  assert.deepEqual(wrong, []);
});

inEach('nothing is Japanese or has no letter in the font', ({ messages, words }) => {
  const texts = [...Object.values(messages).flatMap(Object.values), ...Object.values(words)];
  assert.deepEqual(texts.filter((text) => JAPANESE.test(text.replace('＊', ''))), []);
  assert.deepEqual(texts.filter((text) => /["'\t]|\.\.|--|\s$|^\s|  /.test(text) && !isBlank(text)), [], 'typed plainly, or too many blanks');
  const drawn = Object.values(messages).flatMap(Object.values).filter((text) => [...text].some((letter) => letter !== '\n' && !ADVANCES.has(letter)));
  assert.deepEqual(drawn.filter((text) => !/[♪□△○×←→]/.test(text)), []);
});

test('a Spanish question or exclamation begins with its sign', () => {
  const count = (text, sign) => text.split(sign).length;
  const isRight = (text) => count(text, '¿') === count(text, '?') && count(text, '¡') === count(text, '!');
  assert.deepEqual(Object.values(BOOKS.es.messages).flatMap(Object.values).filter((text) => !isRight(text)), []);
});

inEach('two answers to choose from never read the same', () => {
  const alike = [];
  for (const [path, list] of units) {
    const menus = Map.groupBy(list.filter(({ kind }) => ['sel', 'movesel', 'talksel'].includes(kind)), ({ pos }) => pos);
    for (const options of menus.values()) {
      const texts = new Set(options.map(({ ja }) => ja));
      if (new Set([...texts].map(t)).size < texts.size) alike.push(`${path}: ${[...texts].join(' ')}`);
    }
  }
  assert.deepEqual(alike, []);
});

inEach('no word is wider than its row', ({ messages }) => {
  const texts = Object.values(messages).flatMap(Object.values);
  assert.deepEqual(texts.flatMap((text) => wrap(text, LATIN.room, LATIN.size)).filter((row) => textWidth(row, LATIN.size) > LATIN.room), []);
});

inEach('the evidence has the same pictures and as many texts', ({ items }) => {
  const [ours, theirs] = [items, readScript(ITEMS)].map((text) => new Script(ITEMS, text));
  const variables = new Variables({ random: () => 0 });
  const ids = [...theirs.text.matchAll(/^\[n(\d+)\]/gm)].map(([, id]) => Number(id));
  assert.ok(ids.length > 50);
  for (const id of ids) {
    const [here, there] = [ours, theirs].map((script) => describeItem(script, id, variables));
    assert.equal(here.picture, there.picture, `picture of ${id}`);
    assert.equal(isBlank(here.name), isBlank(there.name), `name of ${id}`);
    assert.equal(isBlank(here.lines.join('')), isBlank(there.lines.join('')), `text of ${id}`);
    assert.doesNotMatch(here.name + here.lines.join(''), JAPANESE, `item ${id}`);
  }
});

inEach('each discovery reveals the same evidence as in Japanese', ({ items }, language) => {
  const original = new Script(ITEMS, readScript(ITEMS));
  const translated = new Script(ITEMS, items);
  const entries = readScripts(language).get(ITEMS);
  for (const [, number] of original.text.matchAll(/^\[d(\d+)\]/gm)) {
    const id = Number(number);
    const start = original.find(`d${id}`);
    const end = original.text.indexOf('</>', start);
    // The original reader skips ASCII spaces between Japanese characters.
    const parts = entries.filter(({ pos }) => pos >= start && pos < end)
      .map(({ ja, text }) => ({ ja: ja.replaceAll(' ', ''), text: typeset(text, language) }));
    const flags = [...original.text.slice(start, end).matchAll(/f\[(\d+)\]/g)].map(([, flag]) => Number(flag));
    for (let mask = 0; mask < 2 ** flags.length; mask += 1) {
      const variables = new Variables();
      flags.forEach((flag, bit) => variables.setFlag(flag, mask & (1 << bit)));
      const source = describeItem(original, id, variables);
      const actual = describeItem(translated, id, variables);
      const visible = source.lines.join('/');
      const shown = parts.filter(({ ja }) => visible.includes(ja));
      const where = `item ${id}, flags ${mask}`;
      assert.equal(shown.map(({ ja }) => ja).join(''), visible, where);
      assert.equal(actual.picture, source.picture, where);
      assert.equal(actual.lines.join('/'), shown.map(({ text }) => text).join(''), where);
    }
  }
});

/** Where the rows of a text begin in the picture, and the size of its letters. */
function rowsIn(window, id = 300) {
  const { size, line, lines } = window.areas.get(id);
  const { y } = window.textPlace(id);
  return { size, line, tops: lines.map((_, i) => y + i * line) };
}

test('two rows are further apart in English, and their middle stays where it was', async () => {
  for (const n of [10, 30, 36]) {
    const [there, here] = await Promise.all([null, english].map(async (language) => {
      useTexts(language);
      const window = new Window(n, createAssets());
      window.instant = true;
      window.open().setText(300, 'gjpqy\nTHLbd');
      await new Promise((resolve) => { setImmediate(resolve); });
      window.update();
      return rowsIn(window);
    }));
    assert.equal(there.line, there.size, `window ${n}`);
    assert.ok(here.line >= here.size * 1.2, `window ${n}: ${here.line}`);
    const middle = ({ tops, size }) => (tops[0] + tops[1] + size) / 2;
    assert.ok(Math.abs(middle(here) - middle(there)) < 0.01, `window ${n}`);
  }
});

inEach('the text of every piece of evidence stays between its picture and the frame', async ({ items }) => {
  const script = new Script(ITEMS, items);
  const variables = new Variables({ random: () => 0 });
  variables.flags.fill(1); // include every line added during the investigation
  const { desk, run } = await makeDesk();
  const game = { describe: (id) => describeItem(script, id, variables), pictures: { get: blankPicture } };
  for (const [, id] of script.text.matchAll(/^\[n(\d+)\]/gm)) {
    const screen = desk.open(new DetailScreen({ game, request: { item: Number(id) }, answer: () => {} }));
    run(5);
    const { size, line, tops } = rowsIn(screen.windows[0]);
    assert.ok(line > size);
    assert.ok(tops[0] > 233 && tops.at(-1) + size < 425, `item ${id}: ${tops}`);
    screen.close({ atOnce: true });
    run(2);
  }
});

inEach('the log holds the longest line of the game with its name, and no more rows than fit', ({ messages }) => {
  const texts = Object.values(messages).flatMap(Object.values);
  const most = Math.max(...texts.map((text) => wrap(text, LATIN.room, LATIN.size).length));
  const entry = { speaker: 'Rei', lines: Array(most).fill('gjpqy') };
  const view = new LogView([entry, { speaker: 'Rei', lines: ['one'] }, { speaker: 'Rei', lines: ['two'] }]);
  assert.ok(view.end > view.first);
  assert.ok(most + 1 <= 14, `${most} rows`);
});

inEach('the pause of every fight shows its help text, and with room for each line', async ({ words }) => {
  const helps = all.filter(({ kind }) => kind === 'pausehelp');
  assert.equal(helps.length, 13);
  const { desk, run } = await makeDesk();
  for (const { path, ja } of helps) {
    const fight = { id: Number(path.split('/')[1]), help: ja.split('/'), resume() {} }; // as the command gives it
    const pause = desk.open(new FightPause({ fight, device: () => 'gamepad' })); // which has the buttons that they name
    run(2);
    const { lines, size, room } = pause.windows.find(({ n }) => n === 59).areas.get(300);
    assert.equal(lines.map(({ text }) => text).join('/'), words[ja], path);
    for (const { text } of lines) {
      assert.doesNotMatch(text, JAPANESE, path);
      assert.ok(textWidth(text, size) <= room, `${path}: ${text}`);
    }
    pause.close({ atOnce: true });
    run(2);
  }
});

inEach('the list of chapters stays in the picture', async () => {
  const { desk, run } = await makeDesk();
  const lines = ['はじめから', ...readExtras().chapters.slice(1, 7)];
  const [list] = desk.open(new ListScreen({ lines, pick() {} })).windows;
  run(2);
  assert.match(list.areas.get(300).lines[5].text, /^(Chapter|Capítulo) 5: /);
  const { room } = list.areas.get(300);
  const { x } = list.textPlace(300);
  lines.forEach((_, i) => {
    const [left, , right] = list.rowBox(i);
    assert.ok(left >= 0 && right <= 640, `${left} to ${right}`);
    assert.ok(x > left && x + room < right, `text from ${x} on`);
  });
});

inEach('a translated 2D picture is as large as the one it stands for', ({ pictures }, name) => {
  const size = (file) => readFileSync(file).subarray(16, 24).toString('hex');
  assert.ok(pictures[name].length >= 90);
  for (const path of pictures[name]) {
    if (path.startsWith('3d/')) continue; // checked against the model below
    const original = join(GAME, 'data', 'DATA01', 'd', path.startsWith('win/') ? path.replace('win/', 'win/tex/') : path);
    assert.ok(existsSync(`${original}.png`), path);
    assert.equal(size(join(picturesOf(name), `${path}.png`)), size(`${original}.png`), path);
  }
  assert.equal(pictureAddress('tex/cg/804'), `/${name}/tex/cg/804.png`);
  assert.equal(pictureAddress('tex/cg/001'), '/tex/cg/001.png');
});

test('what Spanish has no picture for is shown in English', () => {
  useTexts(BOOKS.es);
  assert.deepEqual([isTranslated(), language()], [true, 'es']);
  assert.deepEqual([...BOOKS.es.pictures.es, ...BOOKS.es.pictures.en].sort(), english.pictures.en);
  assert.deepEqual(['tex/cg/804', 'tex/cg/997', 'win/013'].map(pictureAddress), ['/es/tex/cg/804.png', '/en/tex/cg/997.png', '/en/win/013.png']);
});

test('the preview, story, gallery, background and window pictures switch with the language', () => {
  const groups = [
    ['tex/cg', '046 128 313 314 315 316 370 371 372 980 981 982 983 985 987', '/es/'],
    ['tex/tcg', '046 128 313 316', '/es/'],
    ['tex/cg', '036 142 407 988 997 999', '/en/'],
    ['tex/tcg', '142', '/en/'],
    ['tex/bg', '008 010 011 012 015 016 019 020 023 024 026 029 031 040 056 061 069 077 078 079 097 106 109 119 124 127', '/en/'],
    ['tex/std/016', '006 007', '/en/'],
    ['win', '013', '/en/'],
  ];
  for (const book of [english, BOOKS.es, null]) {
    useTexts(book);
    for (const [folder, numbers, spanishPrefix] of groups) {
      const prefix = book === BOOKS.es ? spanishPrefix : book === english ? '/en/' : '/';
      for (const n of numbers.split(' ')) {
        const path = `${folder}/${n}`;
        assert.equal(pictureAddress(path), `${prefix}${path}.png`);
      }
    }
  }
});

test('English signs fit the original texture sheets, including those shared between maps', async () => {
  const assets = createAssets();
  const names = new Set();
  for (const [id, count] of [[1, 8], [2, 7], [3, 3], [4, 2], [5, 2], [6, 1], [311, 1], [312, 1], [313, 1], [501, 1]]) {
    const model = id < 300 ? assets.place(id) : assets.model(id);
    const signs = model.data.textures.filter(({ name }) => translatedPicture(`3d/${name}`));
    assert.equal(signs.length, count, model.path);
    const images = new Map();
    for (const { name, width, height } of signs) {
      names.add(name);
      const png = readFileSync(join(picturesOf('en'), '3d', `${name}.png`));
      const image = { width: png.readUInt32BE(16), height: png.readUInt32BE(20), close() {} };
      assert.equal(image.width / width, image.height / height, name);
      images.set(`/en/3d/${name}.png`, image);
    }
    const kit = new ModelKit(model.data, { picture: async (path) => images.get(path) });
    assert.equal(kit.ready, false);
    await new Promise(setImmediate);
    assert.equal(kit.ready, true);
    for (const [path, image] of images) assert.ok(kit.textures.some((t) => t.image === image), path);
    kit.dispose();
  }
  assert.equal(names.size, 23);
  useTexts(null);
  const original = assets.model(311).data;
  const kit = new ModelKit(original);
  assert.equal(kit.ready, true);
  assert.equal(kit.textures[0].image.data, original.textures[0].rgba);
  kit.dispose();
});

// How it is typed

test('quotation marks, dots and dashes', () => {
  assert.equal(typeset('"I\'m here," said \'nobody\'...'), '“I’m here,” said ‘nobody’…');
  assert.equal(typeset("'Cause it's Asuka's -- and she's back in '15!"), '’Cause it’s Asuka’s—and she’s back in ’15!');
  assert.equal(typeset('......'), '……');
  assert.equal(typeset('Rei --si es ella-- dijo: "¿Qué?" ¡"Nada"! ¿\'Eso\'? ¡Espe--!', 'es'), 'Rei —si es ella— dijo: “¿Qué?” ¡“Nada”! ¿‘Eso’? ¡Espe—!');
});

test('a file with a hole in it is refused, and says where', () => {
  assert.deepEqual(readEntries('# note\n@12 シンジ\nja: あ\nen: Ah\n'), [{ pos: 12, who: 'シンジ', ja: 'あ', text: 'Ah' }]);
  assert.deepEqual(readEntries('ja: あ\nes: ¿Ah?\n', 'es'), [{ ja: 'あ', text: '¿Ah?' }]);
  assert.throws(() => readEntries('ja: あ\nen: Ah\n', 'es'), /line 2/);
  assert.throws(() => readEntries('@12\nen: Ah'), /line 2/);
  assert.throws(() => readEntries('@12\nja: あ\nAh'), /line 3/);
});

test('a word goes into the gap of a text', () => {
  assert.match(fill('＊のデータをロードします。\nよろしいですか？', 'ＦＩＬＥ　０７'), /FILE 07/);
});

// In the story

const LINE = '<chr n=1 L p=1>\nシンジ：「……なんだ？　あれは」\nn[40]=5\n';
const book = (more) => ({ ...english, messages: { 'adv/x': more } });
const placeOf = (script, text) => script.indexOf(text);

function tell(script) {
  const heard = [];
  const story = new Story({
    script: (path) => (path === 'adv/x' ? script : null),
    stage: new Stage(blankPicture),
    listen: (event, detail) => heard.push([event, detail]),
  });
  story.start({ name: 'x' });
  return { story, heard };
}

const runUntil = (story, done) => {
  for (let i = 0; i < 4000; i += 1) {
    if (done()) return;
    story.update();
  }
  assert.fail(`never: ${done}`);
};

test('a line is typed in English, breaks between words, and the script goes on behind it', () => {
  const text = 'What is that thing over there, and why in the world is it coming straight at us?';
  useTexts(book({ [placeOf(LINE, '……')]: text }));
  const { story } = tell(LINE);
  runUntil(story, () => story.window.waiting);
  assert.equal(story.window.lines.length, 2);
  assert.equal(story.window.lines.join(''), text);
  assert.ok(story.window.lines[0].endsWith(' '));
  assert.equal(story.window.speaker, 'シンジ'); // the page translates names
  assert.equal(story.variables.number(40), 0);
  story.press();
  runUntil(story, () => story.variables.number(40) === 5);
});

test('a line without English is shown as it is', () => {
  useTexts(book({}));
  const { story } = tell(LINE);
  runUntil(story, () => story.window.waiting);
  assert.equal(story.window.lines.join(''), '……なんだ？　あれは');
});

test('English takes about as long to type as the Japanese', () => {
  const steps = (text) => {
    useTexts(text ? book({ [placeOf(LINE, '……')]: text }) : null);
    const { story } = tell(LINE);
    let count = 0;
    runUntil(story, () => { count += 1; return story.window.waiting; });
    return count;
  };
  const [ja, en] = [steps(null), steps('...What is that over there?')];
  assert.ok(en > ja * 0.6 && en < ja * 2, `${en} steps for ${ja}`);
});

test('a subtitle goes by its place, so that the same words can read differently', () => {
  const script = '<st "はい">\n<wait 10>\n<st "はい">\n<wait 10>\n';
  const second = script.lastIndexOf('<st');
  useTexts(book({ 0: 'Yes.', [second]: 'Here you are.' }));
  const { story } = tell(script);
  runUntil(story, () => story.stage.subtitle === 'Yes.');
  runUntil(story, () => story.stage.subtitle === 'Here you are.');
});

test('a line on its way begins anew in the other language, and what stands there changes in place', () => {
  const text = 'What is that thing over there, and why in the world is it coming straight at us?';
  const script = `${LINE}「はい」\nn[41]=6\n`;
  const en = book({ [placeOf(script, '……')]: text, [placeOf(script, 'はい')]: 'Yes.' });
  const change = (story, texts) => {
    useTexts(texts);
    story.changeLanguage();
  };
  useTexts(null);
  const { story } = tell(script);
  runUntil(story, () => story.window.lines.join('').length === 4);
  change(story, en);
  assert.deepEqual([story.window.lines, story.window.waiting], [[''], false]);
  runUntil(story, () => story.window.lines.join('').length === 10);
  change(story, null);
  runUntil(story, () => story.window.waiting);
  assert.equal(story.window.lines.join(''), '……なんだ？　あれは');
  assert.equal(story.variables.number(40), 0);

  change(story, en); // the whole line is there, and waits
  assert.deepEqual([story.window.lines.join(''), story.window.lines.length, story.window.waiting], [text, 2, true]);
  story.press();
  runUntil(story, () => story.variables.number(40) === 5 && story.window.waiting);
  assert.deepEqual(story.log.map(({ lines }) => lines.join('')), [text, 'Yes.']);
  change(story, null);
  assert.deepEqual(story.log.map(({ lines }) => lines.join('')), ['……なんだ？　あれは', 'はい']);
  assert.equal(story.window.lines.join(''), 'はい');
  story.press();
  runUntil(story, () => story.variables.number(41) === 6);
});

test('a line that came at once is typed when it begins anew', () => {
  const text = 'What is that thing over there, and why in the world is it coming straight at us, so fast and in broad daylight?';
  useTexts(book({ [placeOf(LINE, '……')]: text }));
  const { story } = tell(LINE);
  runUntil(story, () => story.window.lines.join('').length === 4);
  story.press();
  runUntil(story, () => story.window.waiting); // before it moves up
  useTexts(null);
  story.changeLanguage();
  story.update();
  assert.equal(story.window.lines.join('').length, 1);
});

test('a line changes its language at any step without losing its place in the script', () => {
  const en = book({ [placeOf(LINE, '……')]: '...What is that over there?' });
  for (let steps = 1; steps < 200; steps += 7) {
    useTexts(null);
    const { story } = tell(LINE);
    for (let i = 0; i < steps; i += 1) story.update();
    useTexts(en);
    story.changeLanguage();
    runUntil(story, () => story.window.waiting);
    assert.equal(story.window.lines.join(''), '...What is that over there?', `after ${steps} steps`);
    assert.deepEqual(story.log.map(({ lines }) => lines.join('')), ['...What is that over there?']);
    story.press();
    runUntil(story, () => story.variables.number(40) === 5);
  }
});

test('a subtitle, the radio of a cutscene and the testimony in a question change in place', () => {
  const script = '<st はい>\n<wait 10>\n<st>\n<wait 10>\n';
  useTexts(null);
  const { story } = tell(script);
  runUntil(story, () => story.stage.subtitle === 'はい');
  useTexts(book({ 0: 'Yes.' }));
  story.changeLanguage();
  assert.equal(story.stage.subtitle, 'Yes.');
  runUntil(story, () => !story.stage.subtitle);
  story.changeLanguage();
  assert.equal(story.stage.subtitle, '');

  const talk = new Talk();
  talk.say('はい', { script: 'adv/x', pos: 0 });
  assert.equal(talk.text, 'Yes.');
  useTexts(null);
  talk.changeLanguage();
  assert.equal(talk.text, 'はい');

  const asked = LINE.replace('シンジ', '<testimony 1>\nシンジ').replace('n[40]=5', '<testimony 0>\n<question>\nn[40]=5');
  const { story: other } = tell(asked);
  runUntil(other, () => other.window.waiting);
  other.press();
  runUntil(other, () => other.request);
  const { lines } = other.request;
  useTexts(book({ [placeOf(asked, '……')]: 'What is that?' }));
  other.changeLanguage();
  assert.equal(lines[0].text, 'What is that?'); // the screen has the same objects
});

test('the radio and the big text of a fight change in place, with as much of the line as before', () => {
  useTexts(null);
  const talk = new FightTalk({ arena: { cmn: () => 20 } });
  const place = { script: 'adv/x', pos: 0 };
  talk.say('はいはいはい', place);
  talk.letters = [1, 1, 1];
  const big = new FightTalk({ arena: { cmn: () => 20 } });
  big.tell('一二/三', { script: 'adv/x', pos: 5 });
  const { y } = big.centre;
  useTexts(book({ 0: 'Yes, yes, yes.', 5: 'One two/three' }));
  for (const one of [talk, big]) one.changeLanguage();
  assert.deepEqual([talk.text, talk.letters.length], ['Yes, yes, yes.', 7]);
  assert.deepEqual([big.centre.lines, big.centre.text, big.centre.y], [['One two', 'three'], 'One two\nthree', y]);
  useTexts(null);
  for (const one of [talk, big]) one.changeLanguage();
  assert.deepEqual([talk.text, big.centre.text], ['はいはいはい', '一二\n三']);
});

inEach('the credits have the same steps as in Japanese', (book) => {
  const script = readExtras().roll;
  const [ja, en] = [null, book].map((texts) => {
    useTexts(texts);
    return parse(scriptOf('roll', script));
  });
  assert.notDeepEqual(ja, en);
  assert.equal(ja.length, en.length);
  ja.forEach((step, i) => {
    if (typeof step === 'string') {
      assert.equal(typeof en[i], 'string', `step ${i}`);
      assert.doesNotMatch(en[i], JAPANESE, `step ${i}`);
    } else assert.deepEqual(step, en[i]);
  });
});

test('a testimony saved in one language goes on in the other', () => {
  const text = 'What is that?';
  const script = LINE.replace('シンジ', '<testimony 1>\nシンジ').replace('n[40]=5', '<testimony 0>\n<question>\nn[40]=5');
  const pos = placeOf(script, '……');
  const [ja, en] = [null, book({ [pos]: text })];
  for (const [first, then, before, expected] of [[ja, en, '……なんだ？　あれは', text], [en, ja, text, '……なんだ？　あれは']]) {
    useTexts(first);
    const { story } = tell(script);
    runUntil(story, () => story.window.waiting);
    story.press();
    runUntil(story, () => story.request);
    assert.equal(story.request.lines[0].text, before);
    const saved = structuredClone(story.save());
    useTexts(then);
    const { story: other } = tell(script);
    other.load(saved);
    runUntil(other, () => other.request);
    assert.equal(other.request.lines[0].text, expected);
    other.answer(0);
    runUntil(other, () => other.variables.number(40) === 5);
  }
});
