// Run with: node --test test/
import assert from 'node:assert/strict';
import test from 'node:test';

import { Arguments, BadArgument } from '../engine/arguments.mjs';
import { COMMANDS } from '../engine/commands.mjs';
import { Evaluator } from '../engine/expression.mjs';
import { Script } from '../engine/source.mjs';
import { Shake } from '../engine/spring.mjs';
import { Stage } from '../engine/stage.mjs';
import { Silence, Story } from '../engine/story.mjs';
import { Variables } from '../engine/variables.mjs';
import { countFrames } from '../formats/animation.mjs';
import { createAssets } from './assets.mjs';
import { blankPicture, listScripts, readScript } from './files.mjs';
import { walk } from './walk.mjs';

const STORY_COMMANDS = `m chr v cg wait bg place move jump se bgm obi obj msg itemsel mc include
  movesel sel itemdetail battle p area fade call ret testimony itm jingle gameover looksel question
  quake st save end file talksel bganm btlstate title ending`.split(/\s+/);

/** Runs statements up to the end or the first command, as the story loop does. */
function evaluate(text, setUp = () => {}) {
  const variables = new Variables({ random: () => 0.5 });
  setUp(variables);
  const evaluator = new Evaluator(variables);
  let pos = 0;
  while (pos < text.length && text[pos] !== '<') {
    const end = evaluator.run(text, pos);
    pos = end === pos ? end + 1 : end;
  }
  return { variables, evaluator, rest: text.slice(pos) };
}

test('assignments and arithmetic', () => {
  const { variables } = evaluate('n[0]=1+2*3\nn[1]=n[0]-10\nn[2]+=5\nn[2]-=1\nn[3]=7%4');
  assert.deepEqual([0, 1, 2, 3].map((i) => variables.number(i)), [7, -3, 4, 3]);
});

test('a statement ends at its line, and leading zeros are decimal', () => {
  const { variables, rest } = evaluate('n[5]=01001000\n<mc>');
  assert.equal(variables.number(5), 1001000);
  assert.equal(rest, '<mc>');
});

test('division rounds towards zero', () => {
  assert.equal(evaluate('n[1]=0-7\nn[2]=n[1]/2').variables.number(2), -3);
});

test('a comparison takes in everything after it, as in the original', () => {
  // Usual rules give (0 && 1) || 1 = 1. The original reads 0 && (0==0 || 1) = 0.
  const source = 'if f[1] && f[2]==0 || f[3] { n[0]=1 }';
  assert.equal(evaluate(source, (v) => v.setFlag(3, 1)).variables.number(0), 0);
  assert.equal(evaluate(source, (v) => v.setFlag(1, 1)).variables.number(0), 1);
});

test('if and else on one line', () => {
  const source = 'if f[1]==1 { n[0]=1 } else if f[2]==1 { n[0]=2 } else { n[0]=3 }';
  assert.equal(evaluate(source, (v) => v.setFlag(1, 1)).variables.number(0), 1);
  assert.equal(evaluate(source, (v) => v.setFlag(2, 1)).variables.number(0), 2);
  assert.equal(evaluate(source).variables.number(0), 3);
});

test('else on its own line always runs, as in the original', () => {
  const { variables } = evaluate('if 1 { n[0]=1 }\nelse { n[1]=1 }\n');
  assert.deepEqual([variables.number(0), variables.number(1)], [1, 1]);
});

test('strings join, compare and stay within 63 bytes', () => {
  const { variables } = evaluate('s[1]="第壱"+"中学校"');
  assert.equal(variables.string(1), '第壱中学校');
  assert.equal(evaluate('n[0]=(s[1]=="あ")', (v) => v.setString(1, 'あ')).variables.number(0), 1);
  assert.equal(evaluate(`s[2]="${'あ'.repeat(40)}"`).variables.string(2).length, 31);
});

test('labels in comments are ignored and the first one wins', () => {
  const script = new Script('t', '//[A]\n/* [A] */\n[A]one\n[A]two');
  assert.equal(script.text.slice(script.find('A')), 'one\n[A]two');
  assert.equal(script.find('B'), -1);
});

function play(text, { answers = [], frames = 2000, press = () => false } = {}) {
  const events = [];
  const story = new Story({
    script: (path) => (path === 'adv/t' ? text : readScript(path)),
    stage: new Stage(blankPicture),
    listen: (event, detail) => events.push([event, detail]),
  });
  story.start({ name: 't' });
  for (let i = 0; i < frames && !story.over; i += 1) {
    if (story.request) story.answer(answers.shift());
    if (press(story)) story.press();
    story.update();
  }
  return { story, events, messages: events.filter(([e]) => e === 'message').map(([, d]) => d) };
}

const pressWhenWaiting = (story) => story.window.waiting;

test('a message shows its speaker, wraps at 20 and marks itself read', () => {
  const { story, messages } = play(`シンジ：<m 7>「${'あ'.repeat(45)}」`, { press: pressWhenWaiting });
  assert.equal(messages[0].speaker, 'シンジ');
  assert.equal(messages[0].text.length, 45);
  assert.deepEqual(story.window.lines.map((l) => l.length), [20, 5]);
  assert.equal(story.variables.flag(20007), 1);
});

test('Skip stops at new lines if it may only pass over old ones, but not from the pause menu', () => {
  const whatWaits = (choose) => {
    const { story } = play('<m 7>「一」<m 8>「二」<m 9>「三」<mc>「四」', { frames: 60 });
    story.skipOnlyRead = true;
    story.variables.setFlag(20007, 1);
    choose(story);
    for (let i = 0; i < 300 && !story.request && !(story.window.waiting && story.mode !== 'skip'); i += 1) story.update();
    return [story.request?.type ?? story.window.lines.join(''), story.chosenMode];
  };
  assert.deepEqual(whatWaits((story) => story.setMode('skip')), ['二', 'normal']);
  assert.deepEqual(whatWaits((story) => story.setMode('skip', { evenNew: true })), ['command', 'normal']);
});

test('a line breaks early rather than start the next with 。', () => {
  const { story } = play(`「${'あ'.repeat(20)}。い」`, { press: pressWhenWaiting });
  assert.deepEqual(story.window.lines.map((l) => l.length), [19, 3]);
});

test('choices keep their numbers when an empty one is hidden', () => {
  const { story } = play('<sel 赤 (s[1]) 青>', { answers: [2] });
  assert.equal(story.variables.number(0), 2);
});

test('a command with an unknown option is dropped', () => {
  const { events } = play('<se id=0 n=1 fadeout vol=5>');
  assert.equal(events.find(([e]) => e === 'dropped')[1].name, 'se');
  assert.throws(() => new Arguments(['x'], new Variables()).nextInteger(), BadArgument);
});

test('a bad value costs only its name, unless reading is strict', () => {
  const read = (text, readers, strict) => new Arguments(text.split(' '), new Variables(), { strict }).options(readers);
  const place = { x: 'decimal', y: 'decimal', z: 'decimal' };
  assert.deepEqual(read('x y 4200 z -600.0', place), { y: 4200, z: -600 }); // 510:47
  assert.throws(() => read('x y 4200 z -600.0', place, true), BadArgument);
  const pose = { n: 'integer', p: 'integer', L: 'word', off: 'word', hide: 'word' };
  assert.deepEqual(read('n 013 L p off hide', pose), { n: 13, L: true, off: true, hide: true }); // 301:497
  assert.throws(() => read('n 1 q', pose), BadArgument);
});

test('decimals have digits, a point and a sign in front, and nothing else', () => {
  const read = (word) => new Arguments([word], new Variables()).nextDecimal();
  assert.deepEqual(['-1080.234985', '.5', '007', '3.'].map(read), [-1080.234985, 0.5, 7, 3]);
  for (const word of ['1e5', '1abc', '+1', '(1+1)', '1234567890.12345']) assert.throws(() => read(word), BadArgument, word);
  assert.equal(new Arguments([], new Variables()).nextDecimal(), undefined);
});

test('a part that is left with jump again and again doesn\'t stop the script', () => {
  // Room for 16 ways back (0x2b5f00), and for as many more in a file that is included.
  const files = {
    'adv/t': '[AGAIN]\nn[1]+=1\nif n[1]<40 {<call A>}\n<include part>\nn[2]+=1\n<wait 9999>\n[A]\n<jump AGAIN>',
    'adv/part': '[AGAIN]\nn[3]+=1\nif n[3]<40 {<call B>}\n<call C>\nn[5]=n[4]\n<wait 9999>\n[B]\n<jump AGAIN>\n[C]\nn[4]=1\n<wait 9999>',
  };
  const story = new Story({ script: (path) => files[path] ?? null, stage: new Stage(blankPicture) });
  story.start({ name: 't' });
  for (let i = 0; i < 10; i += 1) story.update();
  assert.deepEqual([1, 3, 4].map((i) => story.variables.number(i)), [40, 40, 1]);
  assert.deepEqual(['adv/t', 'adv/part'].map((name) => story.runner.stack.filter(({ script }) => script.name === name).length), [17, 16]);

  // In the hall of chapter 5, Rei keeps Shinji out of the west building as often as he tries.
  const { story: hall } = play('<move 05/01/01>', { answers: Array(200).fill(0), frames: 20000, press: pressWhenWaiting });
  assert.match(hall.location, /05\/01\/01/);
  assert.equal(hall.runner.stack.length, 16);
});

test('include, call and ret come back to the right place', () => {
  const { story } = play('<call SUB>n[1]=n[0]+1\n<end>\n[SUB]n[0]=5\n<ret>');
  assert.equal(story.variables.number(1), 6);

  const files = { 'adv/t': '<include part>n[1]=n[0]+1\n<end>', 'adv/part': 'n[0]=7\n<ret>' };
  const other = new Story({ script: (path) => files[path] ?? null, stage: new Stage(blankPicture) });
  other.start({ name: 't' });
  for (let i = 0; i < 10; i += 1) other.update();
  assert.equal(other.variables.number(1), 8);
});

test('of several ways to change the picture the last word counts', () => {
  const frames = (words) => {
    const { stage } = play(`<bg n=5 instant>\n<bg n=6 ${words}>`, { frames: 3 }).story;
    return stage.picture.alpha.value;
  };
  assert.equal(frames('cross instant'), 1);
  assert.ok(frames('instant cross') < 1);
});

test('a character that came apart stays gone after loading, until the next pose', () => {
  const stage = new Stage(blankPicture);
  const rei = stage.add('chr', 2);
  stage.setPose(rei, 1, 0);
  rei.erasing = 0;
  for (let i = 0; i < 10; i += 1) stage.update();
  assert.equal(rei.erasing, 10);
  const again = new Stage(blankPicture);
  again.load(JSON.parse(JSON.stringify(stage.save())));
  assert.equal(again.sprites[0].erasing, Infinity);
  again.setPose(again.sprites[0], 2, 0);
  assert.equal(again.sprites[0].erasing, null);
});

test('a save stays as it is when the story goes on, and so does one that was loaded', () => {
  const script = '<testimony 1>\nレイ：「一つ」\n<sel はい いいえ>\n<testimony 1>\nレイ：「二つ」\nレイ：「三つ」\n<wait 9999>';
  const make = () => new Story({ script: (path) => (path === 'adv/t' ? script : null), stage: new Stage(blankPicture), audio: new Silence() });
  const until = (story, happens) => {
    for (let i = 0; !happens(); i += 1) {
      assert.ok(i < 2000, story.location);
      if (story.window.waiting) story.press();
      story.update();
    }
  };
  const story = make();
  story.start({ name: 't' });
  until(story, () => story.request);
  story.window.open = true; // a line left up behind the menu
  const save = story.save();
  const before = JSON.stringify(save);
  assert.ok(save.window && save.testimony[0]);
  const goOn = (one) => {
    until(one, () => one.request);
    one.answer(0);
    until(one, () => one.log.at(-1)?.lines[0] === '三つ');
    assert.equal(one.testimony.lines[0].text, '二つ');
  };
  goOn(story);
  assert.equal(JSON.stringify(save), before);
  const other = make();
  other.load(save);
  goOn(other);
  assert.equal(JSON.stringify(save), before);
});

test('a save has all flags but those of pictures seen and messages read', () => {
  const variables = new Variables();
  for (const i of [0, 7, 18999, 19000, 25000, 29999, 30000, 34999]) variables.setFlag(i, true);
  assert.deepEqual(variables.save().flags, [0, 7, 18999, 30000, 34999]);
});

test('a save taken on a message brings that message back', () => {
  const text = 'n[4]=9\n<bg n=5>\n<chr n=1 L p=2>\nシンジ：<m 3>「こんにちは」\nn[0]=1\n「おわり」';
  const first = play(text, { frames: 600 });
  assert.equal(first.story.window.waiting, true);
  assert.equal(first.story.canSave, true);
  const state = JSON.parse(JSON.stringify(first.story.save()));
  const { story } = play(text, { frames: 0 });
  story.load(state);
  for (let i = 0; i < 300; i += 1) story.update();
  assert.equal(story.window.lines.join(''), 'こんにちは');
  assert.equal(story.window.speaker, 'シンジ');
  assert.equal(story.stage.pictureId, 5);
  assert.equal(story.stage.sprites[0].pose, 2);
  assert.equal(story.variables.number(4), 9);
  assert.equal(story.variables.number(0), 0);
});

test('a save can be tried without its pictures, and a damaged one is still turned down', () => {
  const text = '<bg n=5>\n<chr n=1 L p=2>\nシンジ：<m 3>「こんにちは」';
  const state = play(text, { frames: 600 }).story.save();
  const { story } = play(text, { frames: 0 });
  story.stage.loadPicture = () => null;
  story.load(state);
  assert.equal(story.stage.pictureId, 5);
  assert.equal(story.stage.sprites.length, 1);
  assert.throws(() => story.load({ ...state, at: { ...state.at, stack: [{ script: 'no/such', pos: 0 }] } }), /does not exist/);
  assert.throws(() => story.load({ ...state, stage: {} }));
});

/** A story whose commands do their work but never leave the script. */
class Checker extends Story {
  open() { return true; }
  move() {}
  include() {}
  jump() {}
  call() {}
  goBack() {}
  endOfFile() {}
  leave() {}
  fight() {}
  cutscene() {}
  ask() {}
  hold() { this.stage.finish(); }
}

test('all 186 story scripts parse and use the 42 known commands', () => {
  const scripts = listScripts('adv');
  assert.equal(scripts.length, 186);
  const used = new Set();
  const rejected = [];
  let messages = 0;
  for (const path of scripts) {
    const text = readScript(path);
    const story = new Checker({ script: () => null, stage: new Stage(blankPicture) });
    story.script = new Script(path, text);
    walk(text, {
      message: () => { messages += 1; },
      command([name, ...rest]) {
        if (name === '/') return;
        used.add(name);
        assert.ok(Object.hasOwn(COMMANDS, name), `${path}: <${name}>`);
        if (['chr', 'itm', 'obj'].includes(name)) story.stage.current ??= story.stage.add('chr', 1);
        try {
          COMMANDS[name](story, new Arguments(rest, story.variables, { strict: true }));
        } catch (error) {
          if (!(error instanceof BadArgument)) throw error;
          rejected.push(`${path}: ${name} ${rest.join(' ')}`);
        }
      },
    });
  }
  assert.deepEqual([...used].sort(), [...STORY_COMMANDS].sort());
  // The original reads these five leniently and does them. Only cutscenes are read that way here.
  assert.deepEqual(rejected.map((line) => line.split(':')[0]), [
    'adv/01/01/04', 'adv/01/01/05', 'adv/01/01/07', 'adv/05/02', 'adv/07/03',
  ]);
  console.log(`${scripts.length} scripts, ${messages} messages, ${used.size} commands`);
});

test('a character hidden while its picture is still loading stays hidden', () => {
  const handle = { ready: false, missing: false, width: 300, height: 348 };
  const stage = new Stage(() => handle);
  const hide = stage.add('chr', 15);
  stage.setPose(hide, 1, 30);
  stage.setVisible(hide, false, 30);
  const show = stage.add('chr', 1);
  stage.setPose(show, 1, 30);
  const again = new Stage(() => handle);
  again.load(JSON.parse(JSON.stringify(stage.save())));
  for (let i = 0; i < 100; i += 1) {
    if (i === 40) handle.ready = true;
    stage.update();
    again.update();
  }
  for (const { sprites } of [stage, again]) assert.deepEqual(sprites.map((s) => s.layer.alpha.value), [0, 1]);
});

test('springs swing as in the original', () => {
  const run = (options, steps) => {
    const shake = new Shake();
    shake.push({ x: 0, y: 1, z: 0, ...options });
    return Array.from({ length: steps }, () => {
      shake.update();
      return shake.offset[1];
    });
  };
  const near = (is, wanted) => wanted.forEach((value, i) => assert.ok(Math.abs(is[i] - value) < 0.001, `${is[i]}, wanted ${value}`));
  const quake = run({ power: 25, elasticity: 0.3, attenuation: 0.2 }, 70);
  near(quake, [20, 30, 29, 19.5, 6.05, -6.525]);
  assert.equal(quake.findIndex((y) => y === 0) + 1, 64);
  near(run({ power: 25, elasticity: 0.1, attenuation: 0.1 }, 5), [22.5, 40.5, 52.65, 58.32, 57.591]);
  near(run({ power: 1, elasticity: 0.8, attenuation: 0 }, 6), [1, 1.2, 0.44, -0.672, -1.246, -0.824]);
  assert.equal(run({ power: 9, elasticity: 1e9, attenuation: 1 }, 99).at(-1), 0); // too stiff: it bursts and is gone
});

test('the cover changes its colour while it opens', () => {
  const stage = new Stage(blankPicture);
  stage.open(0);
  stage.close('white', 4);
  for (let i = 0; i < 4; i += 1) stage.update();
  assert.equal(stage.cover.color, 'rgb(255 255 255)');
  stage.open(4);
  stage.update();
  stage.update();
  assert.equal(stage.cover.level.value, 0.5);
  assert.equal(stage.cover.color, 'rgb(128 128 128)');
});

test('the black bars take 6 steps', () => {
  const { stage } = play('<obi in>\n<wait 100>', { frames: 3 }).story;
  let steps = 0;
  for (; stage.bars.busy; steps += 1) stage.update();
  assert.ok(steps <= 6 && stage.bars.value === 1, `${steps} more steps`);
});

/** A cutscene with this script, at its first step. `cg` and `bg` are always there. */
function startScene(text, { audio = new Silence(), assets } = {}) {
  const dropped = [];
  const files = { 'adv/t': '<battle 100>\nn[9]=1\n<wait 9999>', 'btl/100/start': text };
  const story = new Story({
    script: (path) => files[path] ?? null,
    stage: new Stage(blankPicture),
    audio,
    assets,
    listen: (event, detail) => { if (event !== 'command') dropped.push([event, detail]); },
  });
  story.start({ name: 't' });
  while (!story.inCutscene) story.update();
  return { story, dropped: () => dropped.filter(([event]) => event === 'dropped' || event === 'unknown') };
}

/** Steps from a command to the one after it. */
function stepsOf(command, setUp = '', options = {}) {
  const { story, dropped } = startScene(`<mapmake n=0>${setUp}n[0]=1\n${command}n[0]=2\n<wait 9999>`, options);
  let steps = 0;
  while (story.variables.number(0) < 1) story.update();
  for (; story.variables.number(0) < 2; steps += 1) story.update();
  assert.deepEqual(dropped(), []);
  return steps;
}

test('commands of a cutscene hold the script as long as in the original', () => {
  assert.equal(stepsOf('<wait 5>'), 6);
  assert.equal(stepsOf('<wait 0>'), 1);
  assert.equal(stepsOf('<vwait 5>'), 6);
  assert.equal(stepsOf('<campos x=100 comp=10>'), 11);
  assert.equal(stepsOf('<campos x=100 comp=0>'), 1);
  assert.equal(stepsOf('<campos x=100>'), 61);
  assert.equal(stepsOf('<campos x=100 comp=10 nowait>'), 0);
  assert.equal(stepsOf('<camanm 2 0 1 2 3 30 4 5 6 target 1 0 0 0 0 nowait>'), 0);
  assert.equal(stepsOf('<timerwait 20>', '<timerreset>'), 20);
  assert.equal(stepsOf('<mapmake n=0>'), 0);
  assert.equal(stepsOf('<3devent start>'), 1);
  assert.equal(stepsOf('<3devent end>'), 0);
  assert.equal(stepsOf('<syncrate s=1 e=0.5>'), 0);
  const slow = '<syncrate s=0.5 e=0.5><wait 0>';
  assert.equal(stepsOf('<wait 5>', '<syncrate s=0.5 e=0.5>'), 11);
  assert.equal(stepsOf('<campos x=100 comp=10>', slow), 21);
  assert.equal(stepsOf('<timerwait 20>', `${slow}<timerreset>`), 40);
});

test('commands to a character hold the script until it is done', () => {
  const options = { assets: createAssets() };
  const person = '<chrmake n=1 anm=1><wait 30>';
  const length = countFrames(options.assets.clip(1, 1, 10).data);
  // A clip shows its first frame in the step of the command. It is over in the first step that would
  // go past its last (0x288110), and the script goes on in the one after.
  assert.equal(stepsOf('<chranm n=10 wait>', person, options), Math.floor(length) + 2);
  assert.equal(stepsOf('<chranm n=10 s=5 e=15 wait>', person, options), 12);
  assert.equal(stepsOf('<chranm n=10 speed=50 s=5 e=15 wait>', person, options), 22);
  assert.equal(stepsOf('<chranm wait>', `${person}<chranm n=10 s=5 e=15>`, options), 12);
  assert.equal(stepsOf('<chranm n=10 loop wait>', person, options), 1);
  assert.equal(stepsOf('<chranm n=10>', person, options), 0);
  // It turns by as much in every step, sees in the next that it is there, and the script goes on in the one after.
  const steps = Math.ceil(90 / ((options.assets.traits().data.get(1).turnSpeed * 180) / Math.PI) - 1e-6);
  assert.equal(stepsOf('<chrdir rot=90>', person, options), steps + 1);
  assert.equal(stepsOf('<chrdir rot=90 nowait>', person, options), 0);
});

test('a character hears just what the script says', () => {
  const { story, dropped } = startScene(`<wait 0><chrslave color 1 2 3 4 5 6 7 8 scale 1 1 1 2 2 2 zshift=5 make=on>
    <chrvis skin=2><chrvis skin=2 vis=0><chrvis tag=9 vis=1><chredge><chredge scale=2><chrcol map=off height=on>
    <chrcol move=maybe><chrsdw off><chrpinface id=3><wait 99>`);
  const heard = [];
  const names = ['ghost', 'show', 'thicken', 'collide', 'shadow', 'setFace'];
  story.world.current = Object.fromEntries(names.map((name) => [name, (...args) => { heard.push([name, ...args]); }]));
  for (let i = 0; i < 3; i += 1) story.update();
  assert.deepEqual(heard, [
    ['ghost', { shift: 5, colors: [[1, 2, 3, 4], [5, 6, 7, 8]], scales: [[1, 1, 1], [2, 2, 2]], make: true }],
    ['show', { skin: 2, tag: undefined, on: false }],
    ['show', { skin: undefined, tag: 9, on: true }],
    ['thicken', 2],
    ['collide', 'map', false],
    ['shadow', false],
    ['setFace', 3],
  ]);
  assert.deepEqual(dropped().map(([, { words }]) => words.join(' ')), ['chrvis skin 2', 'chredge', 'chrcol move maybe']);
});

test('characters and places are made as the script says', () => {
  const { story } = startScene(`<wait 0><chrmake n=101 anm=10 CCharacter load id=4><chrmake n=5 anm=052 player>
    <mapmake n=5 allhalt><mapmake n=2><wait 9>`);
  const made = [];
  story.world.make = (options) => made.push(options);
  story.world.makePlace = (...options) => made.push(options);
  for (let i = 0; i < 9; i += 1) story.update();
  assert.deepEqual(made, [
    { n: 101, id: 4, set: 10, simple: true, wait: true, slaves: undefined },
    { n: 5, id: undefined, set: 52, simple: false, wait: false, slaves: undefined },
    [5, { halted: true }],
    [2, { halted: false }],
  ]);
});

test('nothing of a cutscene is left when it is over', () => {
  const { story } = startScene(`<mapmake n=1><chrmake n=1 anm=1><make Talk><talk show><focus a=1><blur><fog><syncrate s=0.5 e=0.5>
    <3devent start><obi in><st あ><fade out time=0><wait 5><adv>`, { assets: createAssets() });
  while (story.inCutscene) story.update();
  const { world, stage } = story;
  assert.deepEqual(['place', 'camera', 'current', 'fog', 'focus', 'blur'].filter((name) => world[name] !== null), []);
  assert.deepEqual([world.characters.length, world.speed, world.loading], [0, 1, false]);
  assert.deepEqual([story.talk, story.skippable, story.rushingScene, story.canSkipCutscene], [null, false, false, false]);
  assert.deepEqual([stage.subtitle, stage.barsIn], ['', false]);
  story.update();
  assert.equal(story.variables.number(9), 1);
  assert.equal(JSON.stringify(story.save()).includes('btl'), false);
});

test('a voice is heard also where the script leaves out the colon after the name', () => {
  const heard = (text) => {
    const audio = new class extends Silence {
      on = null;
      voice(name) { this.on = name; }
      stopVoice() { this.on = null; }
    }();
    const story = new Story({ script: (path) => (path === 'adv/t' ? text : null), stage: new Stage(blankPicture), audio });
    story.start({ name: 't' });
    for (let i = 0; i < 900 && !story.window.waiting; i += 1) story.update();
    assert.ok(story.window.waiting);
    return audio.on;
  };
  assert.equal(heard('トウジ<m 1><v a>\n「はい」'), 'a'); // as in 05/01/01
  assert.equal(heard('<v a>\n「はい」'), 'a');
  assert.equal(heard('トウジ：<v a>「はい」'), 'a');
  assert.equal(heard('<v a><wait 10>トウジ：「はい」'), null, 'one from before the line ends with it');
  assert.equal(heard('<v a><wait 10>「はい」'), null);

  // The five lines of the disc without it
  const lines = { '05/01/01': 'tuj0050057', '05/15': 'hl019', '06/06': 'rep0060002', '17/03': 'ana0170003', '17/06': 'exs0170002' };
  for (const [name, voice] of Object.entries(lines)) {
    const text = readScript(`adv/${name}`);
    const start = text.lastIndexOf('\n', text.indexOf(`<v ${voice}>`)) + 1;
    assert.equal(heard(text.slice(start, text.indexOf('」', start) + 1)), voice);
  }
});

test('a voice is waited for by its place', () => {
  const audio = new class extends Silence {
    at = -1;
    voicePlaying() { return this.at >= 0; }
    voicePosition() { return this.at; }
  }();
  const { story } = startScene('<vwait 20>n[0]=2\n<vwait 20>n[0]=3\n<wait 99>', { audio });
  audio.at = 100;
  story.update();
  for (let i = 0; i < 50; i += 1) story.update(); // the sound stands still
  assert.equal(story.variables.number(0), 0);
  audio.at = 120;
  story.update();
  assert.equal(story.variables.number(0), 2);
  audio.at = -1; // the voice is over
  story.update();
  assert.equal(story.variables.number(0), 3);
});

test('the script waits for the end of an effect, unless it goes round or the script says not to', () => {
  // 0x2c2160 from 0x2c2978: each slot that `se` left marked holds the script while its sound is on.
  const steps = (command) => {
    const audio = new class extends Silence {
      left = new Map();
      sound(slot, n, { loop }) { this.left.set(slot, loop ? 0 : 10); }
      soundPlaying(slot) {
        const left = this.left.get(slot) ?? 0;
        this.left.set(slot, left - 1);
        return left > 0;
      }
    }();
    return stepsOf(command, '', { audio });
  };
  assert.equal(steps('<se id=1 n=5>'), 11);
  assert.equal(steps('<se id=1 n=5 nowait>'), 0);
  assert.equal(steps('<se id=1 n=5 nw>'), 0);
  assert.equal(steps('<se id=1 n=5 loop>'), 1);
  assert.equal(steps('<se id=1 n=5 nowait><se id=1 vol=50>'), 11);
  assert.equal(steps('<se id=1 n=5 nowait><se id=1 fadeout=5>'), 0);
});

test('what needs a character or a place is dropped without one', () => {
  const { story, dropped } = startScene('<chrpos x=1><campos x=1><fog off><camquake><talk hide><syncrate s=1><nothing><wait 9>');
  story.update();
  assert.deepEqual(dropped().map(([event, { name }]) => [event, name]), [
    ['dropped', 'chrpos'], ['dropped', 'campos'], ['dropped', 'fog'], ['dropped', 'camquake'], ['dropped', 'talk'],
    ['dropped', 'syncrate'], ['unknown', 'nothing'],
  ]);
});

test('the copies of a character get the values that the original fills in', () => {
  const { story } = startScene('<wait 0><chrmake n=1 slavenum=3><chrmake n=2 slavenum=3 slavecap=2 slavetrans=sub><chrmake n=3><wait 9>');
  const made = [];
  story.world.make = ({ slaves }) => made.push(slaves);
  for (let i = 0; i < 6; i += 1) story.update();
  assert.deepEqual(made, [{ count: 3, every: 10, blend: 'add' }, { count: 3, every: 2, blend: 'sub' }, undefined]);
});

test('filters get the values that the original fills in', () => {
  const { story, dropped } = startScene(`<mapmake n=0><fog r=10 far=900><blur r=0.5><focus xshift=3 a=1.4 add>
    <filteranm focus_alpha s 0.5 e 1.4 time=10><camprm fov=30><wait 99>`);
  for (let i = 0; i < 3; i += 1) story.update();
  const { world } = story;
  assert.deepEqual(dropped(), []);
  assert.deepEqual(world.fog, { color: [0.1, 1, 1], near: 5, far: 900 });
  assert.deepEqual(world.blur, { color: [0.5, 1, 1], alpha: 0.768 });
  assert.equal(world.focus.x, 3);
  assert.equal(world.focus.y, 1.5);
  assert.equal(world.focus.add, true);
  assert.ok(world.focus.alpha >= 0.5 && world.focus.alpha < 1.4);
  assert.equal(world.camera.fov, 30);
});

test('a filter moves for a second if the script gives no time', () => {
  const { story } = startScene('<mapmake n=0><focus a=0><filteranm focus_alpha s 0 e 1><wait 99>');
  const { world } = story;
  while (!world.focus) story.update();
  for (let i = 0; i < 30; i += 1) story.update();
  assert.ok(Math.abs(world.focus.alpha - 0.5) < 1e-9, `${world.focus.alpha}`);
});

test('the radio picture opens and closes, and a scene waits for it', () => {
  const { story } = startScene('<make Talk><talk show2><talk chr 3><talk wait>n[0]=1\n<talk hide><talk show2><talk x 750 y 50><wait 99>');
  story.update(); // makes the window and yields
  story.update();
  const { talk } = story;
  assert.deepEqual([talk.portrait, talk.portraitShown, talk.bandShown], [3, true, false]);
  let steps = 0;
  for (; story.variables.number(0) < 1; steps += 1) story.update();
  assert.equal(steps, 85);
  assert.deepEqual([talk.x, talk.y], [750, 50]);
  assert.deepEqual(talk.clips, [
    { slot: 4, replace: false }, { slot: 5, replace: true }, { slot: 4, replace: false },
  ]);
});

test('skipping while the radio picture opens does not wait for it any more', () => {
  const { story } = startScene('<3devent start><fade in time=1><make Talk><talk show><talk wait><wait 99><3devent end>n[0]=1');
  while (!story.talk) story.update();
  for (let i = 0; i < 10; i += 1) story.update();
  story.skipCutscene();
  assert.equal(story.talk, null);
  for (let i = 0; i < 5; i += 1) story.update();
  assert.equal(story.variables.number(0), 1);
});

test('skipping asks first, stands still meanwhile and leaves out what was skipped', () => {
  const { story } = startScene(`<fade in time=2><3devent start><obi in><st あ><wait 500><cg n=7 instant><bgm n=3><st い>
    n[0]=5\n<3devent end><bg n=4 instant><wait 50><adv>`);
  assert.equal(story.canSkipCutscene, false);
  while (!story.canSkipCutscene) story.update();
  for (let i = 0; i < 20; i += 1) story.update();
  const { timer } = story;
  story.askToSkip();
  assert.equal(story.request.type, 'skip');
  assert.equal(story.canSkipCutscene, false);
  for (let i = 0; i < 100; i += 1) story.update();
  assert.equal(story.timer, timer);
  story.answer(false);
  story.update();
  assert.equal(story.timer, timer + 1);
  assert.equal(story.stage.subtitle, 'あ');

  story.askToSkip();
  story.answer(true);
  assert.equal(story.stage.subtitle, '');
  assert.equal(story.stage.cover.closed, true);
  assert.equal(story.canSkipCutscene, false);
  while (story.rushingScene) story.update();
  assert.equal(story.variables.number(0), 5);
  assert.equal(story.variables.flag(19007), 1); // the picture counts as seen
  assert.equal(story.stage.pictureId, 0);
  assert.equal(story.stage.barsIn, false);
  story.update();
  assert.equal(story.stage.pictureId, 4); // after the end commands work again
  while (story.inCutscene) story.update();
  story.update();
  assert.equal(story.variables.number(9), 1);
});

test('the message window opens and scrolls in its own time when the page asks for it', () => {
  const steps = (pace) => {
    const story = new Story({ script: () => `「${'あ'.repeat(50)}」`, stage: new Stage(blankPicture) });
    Object.assign(story.pace, pace);
    story.start({ name: 't' });
    let scrolled = 0;
    let frames = 0;
    for (; !story.window.waiting; frames += 1) {
      story.update();
      if (story.window.scroll > 0) scrolled += 1;
      assert.equal(story.window.lines.length > 2, story.window.scroll > 0);
    }
    assert.deepEqual(story.window.lines.map((line) => line.length), [20, 10]);
    return { frames, scrolled };
  };
  const plain = steps({ open: 0, scroll: 0 });
  const paced = steps({ open: 30, scroll: 7 });
  assert.equal(plain.scrolled, 0);
  assert.equal(paced.scrolled, 7);
  assert.equal(paced.frames, plain.frames + 31 + 6); // a letter's own delay starts in the step the scrolling ends
});
