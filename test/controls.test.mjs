// What the page says about the controls of a fight: the line at the lower edge of the picture, and that no text and no
// picture asks for a button of the original's pad that the player hasn't got.
// Run with: node --test test/
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { READY } from '../engine/battle/fight.mjs';
import { ADVANCES } from '../engine/latin.mjs';
import { textWidth } from '../engine/letters.mjs';
import { useTexts } from '../engine/translation.mjs';
import { readTexts } from '../text/texts.mjs';
import { readUnits } from '../text/units.mjs';
import { signsOf } from '../web/pad-keys.mjs';
import { lineOf } from '../web/windows/hud/controls-line.mjs';
import { FightHud } from '../web/windows/hud/fight-hud.mjs';
import { controlsOf, controlsShown, smallGloss } from '../web/windows/hud/glosses.mjs';
import { DEVICES, buttonName, nameOf, onButton } from '../web/windows/hud/names.mjs';
import { FightPause } from '../web/windows/hud/pause.mjs';
import { WORDINGS, wordingOf } from '../web/windows/hud/wordings.mjs';
import { makeDesk } from './bare-desk.mjs';
import { fakeFight } from './fake-fight.mjs';
import { listScripts, readScript } from './files.mjs';

const FIGHTS = [...READY];
const OTHERS = DEVICES.filter((device) => device !== 'gamepad');
const english = readTexts('en');
const LANGUAGES = [['English', english], ['Spanish', readTexts('es')], ['Japanese', null]];

/** A button of a PlayStation, and a stick for who hasn't any. */
const ITS_BUTTONS = /[□△○×✕]|[LRＬＲ][12１２]/;
const ITS_STICKS = /スティック|大きく倒す|\bstick\b|\btilt\b/i;

/** Everything that fights say, by its Japanese: the scripts, and the lines of the program. */
const talks = listScripts('btl').flatMap((path) => readUnits(readScript(path)).filter(({ kind }) => ['talk', 'pausehelp'].includes(kind)).map(({ ja }) => ja.trim()));
const said = [...new Set([...talks, ...Object.keys(english.words)])];
const namesItsPad = (text) => ITS_BUTTONS.test(text) || ITS_STICKS.test(text);

afterEach(() => useTexts(null));

async function openFight({ device = 'keys', ...options } = {}) {
  let drawn = [];
  const page = await makeDesk({ draw: (windows) => { drawn = [...windows]; } });
  const windows = () => {
    page.desk.draw();
    return drawn.filter(({ hidden }) => !hidden);
  };
  const fight = fakeFight(options);
  const now = { device };
  const hud = page.desk.open(new FightHud({ fight, device: () => now.device }));
  page.before = () => fight.update();
  page.run(3);
  const windowsOf = (n) => windows().filter((window) => window.n === n);
  const texts = () => windows().flatMap(({ areas }) => [...areas.values()]).map(({ lines = [] }) => lines.map((line) => line.text ?? line).join('/'));
  /** What stands in the line, without its shadow: the text areas. */
  const line = () => windows().flatMap(({ areas }) => [...areas])
    .filter(([id, { y }]) => /^(control|does) \d+$/.test(id) && y > 450) // the list in the pause is further up
    .map(([, area]) => ({ ...area, text: area.lines[0].text ?? area.lines[0] }));
  return { page, fight, hud, now, windowsOf, texts, line };
}

test('no text of a fight asks for a button that is not there, in any language', () => {
  const asking = said.filter(namesItsPad);
  assert.ok(asking.length >= 20, `${asking.length} texts`);
  for (const [language, words] of LANGUAGES) {
    useTexts(words);
    for (const device of OTHERS) {
      for (const source of asking) {
        const text = wordingOf(source, device);
        if (text === null) {
          assert.ok(!ITS_BUTTONS.test(source) && device !== 'keys', `${language}, ${device}: ${source}`);
          continue;
        }
        assert.doesNotMatch(text, ITS_BUTTONS, `${language}, ${device}`);
        if (device === 'keys') assert.doesNotMatch(text, ITS_STICKS, language);
        assert.doesNotMatch(text, /[{}]|undefined/);
        if (words) for (const letter of text) assert.ok(ADVANCES.has(letter), `${letter} of ${text}`);
      }
    }
  }
});

test('every text in other words is one of the game, and with a PlayStation gamepad all are as they were', () => {
  for (const source of Object.keys(WORDINGS)) {
    assert.ok(said.includes(source), source);
    assert.equal(wordingOf(source, 'gamepad'), null);
  }
  assert.equal(wordingOf('そうそう', 'keys'), null);
});

test('the texts in other words have room where they are shown', async () => {
  for (const [language, words] of LANGUAGES) {
    useTexts(words);
    for (const device of OTHERS) {
      for (const source of Object.keys(WORDINGS)) {
        const lines = wordingOf(source, device)?.split('/') ?? [];
        const what = `${language}, ${device}`;
        const isBig = source.includes('/') || /できます$/.test(source);
        for (const line of lines) assert.ok(textWidth(line, 20) <= (isBig ? 620 : 570), `${what}: ${line}`);
        if (lines.length) assert.ok(lines.length <= Math.max(source.split('/').length, 6), `${what}: ${lines.length} lines`);
      }
    }
  }
});

test('the help in the pause says it with what the player has', async () => {
  const help = 'Ｌ２ボタン・Ｒ２ボタンで「つかむ」/触手を引き抜いて助けろ！'.split('/');
  useTexts(english);
  const read = {};
  for (const device of DEVICES) {
    const page = await makeDesk();
    const pause = page.desk.open(new FightPause({ fight: { id: 1, help, resume() {} }, device: () => device }));
    page.run(2);
    const { lines, size, room } = pause.windows.find(({ n }) => n === 59).areas.get(300);
    read[device] = lines[0].text;
    for (const { text } of lines) assert.ok(textWidth(text, size) <= room, text);
  }
  assert.deepEqual(read, {
    keys: 'Press Space to grab.', touch: 'Press “Grab” to grab.', gamepad: 'Press L2 or R2 to grab.', xbox: 'Press LT or RT to grab.',
  });
});

test('a line of the radio and a big text name our keys, and all their letters come', async () => {
  useTexts(english);
  const { page, fight, windowsOf, texts, now } = await openFight({ id: 2, kinds: ['Talk'] });
  const { talk } = fight;
  talk.call(1);
  talk.say('キック系は×ボタン', 'You kick with ×.');
  talk.show();
  page.run(300);
  const [radio] = windowsOf(8);
  const area = [...radio.areas.values()].find(({ lines }) => /kick/.test(JSON.stringify(lines)));
  assert.match(JSON.stringify(area.lines), /You kick with K\./);
  assert.equal(area.letterAlphas.length, 'You kick with K.'.length);
  assert.ok(area.letterAlphas.every((alpha) => alpha === 1), area.letterAlphas.join(' '));
  now.device = 'xbox'; // in the middle of it
  page.run(2);
  assert.match(JSON.stringify(area.lines), /You kick with A\./);

  now.device = 'keys';
  talk.tell('△ボタンでジャンプ/Ｌ２ボタン・Ｒ２ボタンでつかむ');
  page.run(5);
  assert.ok(texts().includes('I to jump/Space to grab'), texts().join('\n'));
});

test('every fight has its controls in one line at the lower edge of the picture', async () => {
  for (const [language, words] of LANGUAGES) {
    useTexts(words);
    for (const id of FIGHTS) {
      for (const device of ['keys', 'gamepad', 'xbox']) {
        const { line } = await openFight({ id, device, kinds: [] });
        const parts = line();
        const what = `${language}, fight ${id}, ${device}`;
        assert.ok(parts.length >= 6, `${what}: ${parts.length}`);
        for (const { x, y, size, text } of parts) {
          assert.ok(x >= 8 && x + textWidth(text, size) <= 632 && y >= 455 && y + size <= 480, `${what}: ${text} at ${x}, ${y}`);
          assert.ok(size >= 11, `${what}: ${size}`);
          if (device !== 'gamepad') assert.doesNotMatch(text, ITS_BUTTONS, what);
        }
      }
    }
  }
});

test('the line names the controls that the list in the pause has', () => {
  useTexts(english);
  for (const id of FIGHTS.filter((n) => n !== 4)) {
    const listed = controlsOf(id, 'keys').map(({ control }) => control);
    for (const { control } of lineOf(fakeFight({ id }), 'keys')) assert.ok(listed.includes(control), `fight ${id}: ${control}`);
  }
});

test('the line is there only while the player can do something', async () => {
  useTexts(english);
  const { page, fight, line, now } = await openFight({ kinds: [] });
  const read = () => {
    page.run(2);
    return line().map(({ text }) => text).join(' ');
  };
  assert.equal(read(), 'WASD run J punch K kick L guard I duck Space grab Q lock on Esc pause');
  now.device = 'touch'; // the buttons have their names on them
  assert.equal(read(), '');
  now.device = 'keys';
  fight.arena.player.thinks = false;
  assert.equal(read(), '');
  fight.frozen = true; // a big text
  assert.equal(read(), 'Enter continue');
  fight.frozen = false;
  fight.arena.player.thinks = true;
  fight.pause();
  assert.equal(read(), ''); // the pause has a list
  fight.resume();
  assert.match(read(), /^WASD run/);
  Object.assign(fight, { result: 1, phase: 'end' });
  assert.equal(read(), '');
});

test('the line follows what the controls do at the moment', () => {
  useTexts(english);
  const bowling = { way: 0, limit: 100, isAiming: false };
  const fight = fakeFight({ id: 11, kinds: [], bowling });
  const read = (device = 'keys') => lineOf(fight, device).map(({ control, does }) => `${control} ${does}`).join(', ');
  fight.arena.player.held = { n: 302 };
  assert.equal(read(), 'Space keep holding, J get ready to bowl, WASD run, Esc pause');
  bowling.isAiming = true;
  assert.equal(read(), 'Space keep holding, A  D aim, J bowl, Esc pause');
  assert.equal(read('xbox'), 'LT / RT keep holding, Left stick aim, X bowl, Menu pause');
});

test('the pictures of the pad make way for keys, but not with a PlayStation gamepad', async () => {
  const textOf = ([plate]) => plate && [...plate.areas.values()].map(({ lines }) => lines.map((line) => line.text ?? line).join('')).join('');
  for (const [device, key] of [['keys', 'J'], ['touch', 'Punch'], ['xbox', 'X'], ['gamepad', undefined]]) {
    const { page, fight, windowsOf } = await openFight({ id: 11, device, kinds: ['BowlingWindow'], bowling: { way: 0, limit: 100, isAiming: false } });
    fight.arena.player.held = { n: 302 };
    page.run(3);
    const [help] = windowsOf(53);
    const button = help.meshes.find((mesh) => help.blankNodes.has(100) && mesh.node >= 0 && !help.draws(mesh) && help.shows(mesh));
    assert.equal(Boolean(button), Boolean(key), device);
    assert.ok(help.textPlace(300), 'its words stay');
    assert.equal(textOf(windowsOf(11)), key, device);
    // None of the three lies over another.
    fight.bowling.isAiming = true;
    page.run(3);
    const [bowl] = windowsOf(53);
    if (!key) continue;
    const [left, , right] = windowsOf(11)[0].box(100);
    const [aimEnd, bowlStart] = [301, 300].map((id) => bowl.textPlace(id).x); // one ends there, the other begins
    assert.deepEqual([bowl.areas.get(301).align, bowl.areas.get(300).align], ['right', 'left']);
    assert.ok(aimEnd <= left && right <= bowlStart, `${device}: ${aimEnd} | ${left} to ${right} | ${bowlStart}`);
  }
  for (const device of DEVICES) {
    const { page, fight, windowsOf } = await openFight({ id: 13, device, kinds: [{ kind: 'Continuation', button: 'l2', isComing: false, closing: false }] });
    page.run(3);
    assert.equal(textOf(windowsOf(11)), device === 'gamepad' ? undefined : buttonName('l2', device), device);
    assert.equal(fight.hud[0].button, 'l2');
  }
});

/** What the texts call the buttons for fingers, by the English on them. */
const ON_BUTTONS = {
  punch: 'Punch', kick: 'Kick', guard: 'Guard', jump: 'Jump', grab: 'Grab', lock: 'Lock',
  left: 'Left', right: 'Right', farLeft: 'Far left', farRight: 'Far right',
};

test('the buttons for fingers have Spanish names in Spanish, and stay English in Japanese', () => {
  const all = [...Object.values(ON_BUTTONS), 'Next', 'Duck'];
  for (const words of [english, null]) {
    useTexts(words);
    for (const name of all) assert.equal(onButton(name), name);
    assert.equal(nameOf('special', 'touch'), 'Stick up + Guard + Grab');
  }
  useTexts(readTexts('es'));
  for (const name of all) assert.notEqual(onButton(name), name);
  assert.equal(new Set(all.map(onButton)).size, all.length);
  assert.equal(onButton('A'), 'A'); // has no word on it
  assert.deepEqual(['square', 'cross', 'circle', 'triangle', 'l1', 'l2', 'r1'].map((button) => buttonName(button, 'touch')),
    ['Puño', 'Patada', 'Defensa', 'Salto', 'Fijar', 'Agarrar', 'A']);
  assert.ok(controlsShown(2, 'touch').some(({ control }) => control === 'Stick arriba + Defensa + Agarrar'));
  assert.match(smallGloss('carry', 'touch'), /^Puño .* Agarrar /);
});

test('the texts of the fights call the buttons for fingers what stands on them', () => {
  for (const [language, words] of LANGUAGES) {
    useTexts(words);
    const names = new Set(Object.values(ON_BUTTONS).map(onButton));
    const named = new Set();
    for (const source of Object.keys(WORDINGS)) {
      const text = wordingOf(source, 'touch') ?? '';
      for (const [, name] of text.matchAll(/“([^”]+)”|「([A-Z][^」]*)」/g).map(([all, one, other]) => [all, one ?? other])) {
        assert.ok(names.has(name), `${language}: ${name}`);
        named.add(name);
      }
    }
    assert.deepEqual([...names].filter((name) => !named.has(name)), [], language);
  }
});

test('a gamepad is asked by the signs that it has', () => {
  const ids = {
    'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)': 'gamepad',
    '54c-9cc-Wireless Controller': 'gamepad',
    'Xbox 360 Controller (XInput STANDARD GAMEPAD)': 'xbox',
    '045e-02ea-Microsoft X-Box One S pad': 'xbox',
    'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)': 'xbox',
    '': 'xbox',
  };
  for (const [id, device] of Object.entries(ids)) assert.equal(signsOf(id), device, id);
});
