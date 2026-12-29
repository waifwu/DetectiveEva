// The English of the fights: what the controls do, what has to be done, and what the Japanese texts say. In all of it
// `{punch}` and the like stand for the control that does it, by what the player has in hand (names.mjs).

import { language } from '../../../engine/translation.mjs';
import { DEVICES, buttonName, fill, forDevice, nameOf } from './names.mjs';

// What the controls do

const DOES = {
  move: 'Run ({walk} to walk)',
  punch: 'Punch, or throw',
  kick: 'Kick',
  guard: 'Guard, or dodge to a side',
  jump: 'Jump',
  grab: 'Grab, and hold on',
  lock: 'Lock on, again to let go',
  next: 'Lock on to another one',
  special: 'Special blow',
  pause: 'Pause',
};
const LOCK_HELD = 'Lock on while held'; // on a gamepad, as in the original

/** What a fight without rules of its own has. */
const ALL = Object.entries(DOES);
const but = (changes) => ALL.map(([name, does]) => [name, changes[name] === undefined ? does : changes[name]]).filter(([, does]) => does);
const BOWLING = but({ punch: 'Punch, throw, bowl', special: null })
  .concat([['aim', 'Aim the hammer']]);
/** She strikes and holds nothing else as long as she has the fork (0x310c10). */
const FORK = but({ punch: 'Fork on a building, finds it', kick: 'Fork on the knee, makes it solid', grab: null, special: null });

const CONTROLS = {
  1: but({ jump: 'Duck and cover', special: null }),
  3: but({ jump: 'Jump, or stamp on the piano' }),
  4: [['left', 'Green arrows to the left'], ['right', 'Green arrows to the right'],
    ['farLeft', 'Orange arrows to the left'], ['farRight', 'Orange arrows to the right'],
    ['walkAside', 'Get out of the way'], ['pause', DOES.pause]],
  5: FORK,
  6: FORK,
  10: BOWLING,
  11: BOWLING,
  13: but({ punch: null, kick: null, jump: null, grab: null, special: null })
    .concat([['shake', 'Shake it off, fast'], ['stamp', 'Stamp, as shown']]),
  14: but({ punch: null, kick: null, jump: null, special: null }),
  15: but({ move: 'Swim ({walk} to go slowly)', punch: 'Punch', guard: 'Guard', jump: 'Up, and down again', grab: null, special: null }),
  21: BOWLING,
};

/** The buttons for fingers have the colours of the arrows, and a stick needs no names for a little and for far. */
const BOW_WITHOUT_KEYS = {
  touch: [['{left}', 'Green arrows to the left'], ['{right}', 'Green arrows to the right'],
    ['{farLeft}', 'Orange arrows to the left'], ['{farRight}', 'Orange arrows to the right'],
    ['{walkAside}', 'Get out of the way']],
  gamepad: [['Right stick', 'Lean the bow: a little for green arrows, far for orange ones'],
    ['Left stick', 'Get out of the way'], ['{pause}', DOES.pause]],
};

/** The buttons for fingers have their names on them. These say more than that. */
const WORTH_SAYING = new Set(['move', 'guard', 'grab', 'lock', 'special', 'aim', 'shake', 'stamp']);

/** Which controls a fight has, by their names in names.mjs. */
export const controlNames = (id) => (CONTROLS[id] ?? ALL).map(([name]) => name);

/** The list of the pause is seen by everybody, so it has its Spanish, by the English. */
const SPANISH = {
  [DOES.move]: 'Correr ({walk}: caminar)',
  [DOES.punch]: 'Puñetazo o lanzar',
  [DOES.kick]: 'Patada',
  [DOES.guard]: 'Defenderse o esquivar',
  [DOES.jump]: 'Saltar',
  [DOES.grab]: 'Agarrar y sostener',
  [DOES.lock]: 'Fijar blanco o soltarlo',
  [DOES.next]: 'Cambiar de blanco',
  [DOES.special]: 'Golpe especial',
  [DOES.pause]: 'Pausa',
  [LOCK_HELD]: 'Mantener para fijar blanco',
  'Punch, throw, bowl': 'Puñetazo, lanzar, bolos',
  'Aim the hammer': 'Apuntar el martillo',
  'Fork on a building, finds it': 'Diapasón al edificio: localiza al Ángel',
  'Fork on the knee, makes it solid': 'Diapasón a la rodilla: lo materializa',
  'Duck and cover': 'Agacharse y cubrirse',
  'Jump, or stamp on the piano': 'Saltar o pisar el piano',
  'Green arrows to the left': 'Flechas verdes a la izquierda',
  'Green arrows to the right': 'Flechas verdes a la derecha',
  'Orange arrows to the left': 'Flechas naranjas a la izquierda',
  'Orange arrows to the right': 'Flechas naranjas a la derecha',
  'Get out of the way': 'Apartarse',
  'Shake it off, fast': 'Soltarse rápido',
  'Stamp, as shown': 'Pisar, según se indique',
  'Swim ({walk} to go slowly)': 'Nadar ({walk}: despacio)',
  Punch: 'Puñetazo',
  Guard: 'Defenderse',
  'Up, and down again': 'Subir y volver a bajar',
  'Lean the bow: a little for green arrows, far for orange ones': 'Mover el arco: poco para verdes, a fondo para naranjas',
};
/** The names of the controls. Those of the buttons for fingers stand in names.mjs. */
const SPANISH_NAMES = [
  [/\bSpace\b/, 'Espacio'], [/^WASD and /, 'WASD e '], [/^half way$/, 'a medias'], [/ or /, ' o '],
  [/^Left stick\b/, 'Stick izq.'], [/^Right stick\b/, 'Stick der.'], [/^Both sticks$/, 'Ambos sticks'], [/ up \+/, ' arriba +'],
  [/^Stick and buttons$/, 'Stick y botones'], [/^All eight buttons$/, 'Los ocho botones'], [/^Buttons$/, 'Botones'],
];
const inSpanish = (name) => SPANISH_NAMES.reduce((text, [english, spanish]) => text.replace(english, spanish), name);

/** The same list as from `controlsOf`, as it is shown. In Japanese it is English. */
export const controlsShown = (id, device) => controlsOf(id, device, language() === 'es');

/** What the controls do in a fight, for a list: `{ control, does }`. */
export function controlsOf(id, device = 'keys', isSpanish = false) {
  const say = (name) => (isSpanish ? inSpanish(name) : name);
  const tell = (does) => (isSpanish ? SPANISH[does] : does).replace(/\{(\w+)\}/g, (_, name) => say(nameOf(name, device)));
  const isPad = !['keys', 'touch'].includes(device);
  const rows = id === 4 && device !== 'keys' ? forDevice(BOW_WITHOUT_KEYS, device).map(([name, does]) => [say(fill(name, device)), tell(does)])
    : (CONTROLS[id] ?? ALL).filter(([name]) => device !== 'touch' || WORTH_SAYING.has(name)).map(([name, does]) => [
      say(nameOf(name, device)), tell(name === 'lock' && isPad ? LOCK_HELD : does),
    ]);
  return rows.map(([control, does]) => ({ control, does }));
}

const CAPTION = '{move} run, {punch} punch, {kick} kick, {guard} guard, {jump} jump, {grab} grab, {lock} lock on, {pause} pause';
const FORK_CAPTION = '{move} run, {punch} fork on a building, {kick} fork on the knee, {guard} guard, {jump} jump, {lock} lock on, {pause} pause';
const CAPTIONS = {
  1: CAPTION.replace('{jump} jump', '{jump} duck'),
  3: 'Break the piano to pieces: {punch} punch, {kick} kick, {jump} onto it when it is low, {jump} again to stamp. {move} run, {pause} pause',
  4: 'Hold each key early. Green arrows: {left} left, {right} right. Orange arrows: {farLeft} left, {farRight} right. {walkAside} walk, {pause} pause',
  5: FORK_CAPTION,
  6: FORK_CAPTION,
  10: 'The Positron Hammer is disguised: take hold of whatever looks suspicious in the streets with {grab}. {move} run, {guard} guard, {pause} pause',
  11: 'Take the Positron Hammer: keep holding {grab}. All ten pins have to fall with two throws, or they stand up again. {move} run, {guard} guard, {pause} pause',
  13: '{move} run up to the little Angel with the red trail and trample on it, {guard} guard, {lock} lock on, {pause} pause',
  14: '{move} run, {walk} to walk, {grab} grab, {guard} guard, {pause} pause',
  15: '{move} swim, {punch} punch, {kick} kick, {guard} guard, {jump} up, {lock} lock on, {pause} pause',
  21: 'Run to the red Unit 02 at the station, where the pins came from, and keep away from them. {move} run, {guard} guard, {pause} pause',
};

/** The controls in one line. With touch the buttons have their own names. */
export const captionOf = (id, device = 'keys') => (
  device === 'keys' ? fill(CAPTIONS[id] ?? CAPTION, device) : aimOf(id, device) ?? 'Defeat the enemy.');

// What has to be done

const TINES = '{punch} strikes the fork on a building and shows where the Angel is. {kick}, up close, makes it solid, and Unit 00 can hit it.';
/**
 * An arrow counts shortly before the middle of the ring, and then its key has to be down already (0x3429a0). Whoever plays
 * to the beat is always too late. It does no harm to be there early.
 */
const CELLO = {
  keys: 'Be early: hold the key of each arrow until it is in the middle of the ring. Good notes make the Angel solid, and Unit 00 can hit it.',
  touch: 'Be early: hold each arrow\'s button until the arrow is in the ring. That makes the Angel solid.', // five lines, no more
  gamepad: 'Be early: lean the right stick for each arrow until it is in the middle of the ring, a little for green, far for orange. That makes the Angel solid.',
};

const SHAKE = {
  keys: 'hammer on {shake}',
  touch: 'turn the stick round and round and tap the buttons',
  gamepad: 'turn both sticks round and round',
};
const TRAMPLE_ON_IT = 'Trample on the little Angel with the red trail: run up to it, then press the {shown} that is shown, fast.';
const TRAMPLE = {
  ...Object.fromEntries(DEVICES.map((device) => [device, `${TRAMPLE_ON_IT} If it sits on you, ${forDevice(SHAKE, device)}.`])),
  touch: TRAMPLE_ON_IT, // there is no room for more, and when it sits on her there is a line for that
};

/** Nobody says this in the original. Her fists go over the piano once it is down to a third (specs/fight03.md 4). */
const BREAK_IT = 'Break the piano to pieces. {kick} always hits it, {punch} only while it is high. When it is low, jump onto it with {jump}, and press {jump} again to stamp.';
const PIANO = {
  keys: BREAK_IT,
  touch: 'Kick the piano to pieces. When it is low, jump onto it and jump again to stamp on it.', // there is no room for more
  gamepad: BREAK_IT,
};

/** Fight 11. With fingers Grab stays pressed by itself (see `Latch` in pad-keys.mjs). */
const BOWL = {
  keys: 'Keep holding {grab} to carry the Positron Hammer. {punch} gets ready, {aim} aims, {punch} throws. All ten pins have to fall with two throws, or they stand up again.',
  touch: '{grab} the hammer. {punch} to get ready, stick to aim, {punch} to bowl. Two throws for all ten pins.', // there is no room for more
  gamepad: 'Keep holding {grab} to carry the Positron Hammer. {punch} gets ready, {aim} aims, {punch} throws. All ten pins have to fall with two throws, or they stand up again.',
};

/** Fight 10. The story has told that the hammer is disguised, but the help only says to look for it (adv/06/06). */
const DISGUISED = 'The Positron Hammer stands somewhere in the streets, disguised as something else. Take hold of whatever looks suspicious with {grab}, before the pins have come too far.';
const SEARCH = {
  keys: DISGUISED,
  touch: 'The Positron Hammer is disguised. Grab whatever looks suspicious in the streets.', // there is no room for more
  gamepad: DISGUISED,
};

/** The same as the help of the pause says, with our controls. */
const AIMS = {
  1: 'Take hold of the tentacles with {grab}, pull them out of Rei and save her.',
  2: 'Defeat the Angel. You can also take hold of it: keep holding {grab}, and throw it with {punch}.',
  3: PIANO,
  4: CELLO,
  5: TINES,
  6: TINES,
  8: 'Smash the scorer\'s desk that Unit 02 goes for, with {punch} and {kick}. It can\'t strike back.',
  10: SEARCH,
  11: BOWL,
  12: 'The Angel can only be hurt when Unit 02 stumbles. Take hold of it then with {grab}, and strike with {punch} or {kick}.',
  13: TRAMPLE,
  14: 'Creep up behind Pen Pen while he strolls along, and leap at him: {grab} while you walk.',
  19: 'Don\'t forget to guard, with {guard}.',
  20: 'Lock on with {lock}, so that you don\'t lose sight of the enemy.',
  21: 'Run to the red Unit 02 at the station, where the pins came from. Keep away from the pins.',
};

export const aimOf = (id, device = 'keys') => (AIMS[id] ? fill(forDevice(AIMS[id], device), device) : null);

/** The big texts, by the beginning of their first line: one English for all, or one for each of DEVICES. */
const TEXTS = [
  ['左スティック', '{move} to run, {walk} to walk'],
  ['△ボタン', {
    keys: '{jump} to jump, {grab} to take hold of something',
    touch: 'The button {jump}, and {grab} to take hold of something',
    gamepad: '{jump} to jump, {grab} to take hold of something',
  }],
  ['□ボタンでパンチ', {
    keys: '{punch} to punch, {kick} to kick, {guard} to guard. Keep holding {guard} and {steer} to dodge',
    touch: 'The buttons {punch}, {kick} and {guard}. Keep holding {guard} and {steer} to dodge',
    gamepad: '{punch} to punch, {kick} to kick, {guard} to guard. Keep holding {guard} and {steer} to dodge',
  }],
  ['死徒を倒せ', 'Defeat the Angel'],
  ['Ｌ２ボタン・Ｒ２ボタンで「触手', 'You can take hold of the tentacles with {grab}'],
  ['□ボタンでビル', TINES.slice(0, -1)],
  ['メロディにのって', {
    keys: 'Be early: hold the key of each arrow until it is in the middle of the ring. Green: {left} left, {right} right. Orange: {farLeft} left, {farRight} right',
    touch: 'Be early: hold the button of each arrow until it is in the middle of the ring',
    gamepad: 'Be early: lean the right stick for each arrow until it is in the middle of the ring, a little for green, far for orange',
  }],
];

/** The English of a big text. */
export function glossOf([line = ''], id, device = 'keys') {
  const text = TEXTS.find(([beginning]) => line.trim().startsWith(beginning))?.[1];
  const gloss = text ? fill(forDevice(text, device), device) : aimOf(id, device)?.slice(0, -1) ?? 'Read this';
  return `${gloss}. ${nameOf('confirm', device)} goes on`;
}

// The tutorial of fight 2

/** What it waits for, by the names in `tutorial.tasks`. */
const TASKS = {
  move: '{run} and run for a moment',
  jump: 'jump with {jump}',
  grab: 'grab with {grab}, even if nothing is there',
  punch: 'punch with {punch}',
  kick: 'kick with {kick}',
  dodge: 'hold {guard} and {steer} to dodge',
};
/** The buttons for fingers are called what they do. */
const TOUCH_TASKS = { ...TASKS, jump: '{jump}', grab: '{grab}, even if nothing is there', punch: '{punch}', kick: '{kick}' };
const EXPLAINS = 'Misato explains the controls. The Angel waits until you have tried them.';
const TURNS_BACK = 'Not that way yet. Unit 01 turns back by itself, and then it is yours again.';
const LAST_LESSON = 3;

/** What the player has to try now, or null once the fight is a fight like others. */
export function tutorialGloss(tutorial, device = 'keys') {
  if (!tutorial || tutorial.allows(LAST_LESSON)) return null;
  const { tasks = [] } = tutorial;
  if (tutorial.isSentBack) return TURNS_BACK;
  if (!tasks.length) return EXPLAINS;
  const words = device === 'touch' ? TOUCH_TASKS : TASKS;
  return `Your turn${tasks.length > 1 ? ', once each' : ''}: ${tasks.map((name) => fill(words[name], device)).join(', ')}.`;
}

/** What it looks like, by its `shape`. Nobody says this in the original, and there is no radar. */
const LOOKS = [null, 'Unit 01', 'a building'];
const STRIKE_IT = {
  keys: ' {punch} punch, {kick} kick, {guard} guard, {lock} lock on, {pause} pause',
  touch: '',
  gamepad: ' {punch} punch, {kick} kick, {guard} guard, {lock} lock on',
};
const GO_THERE = { keys: ' {move} run, {lock} lock on, {pause} pause', touch: '', gamepad: ' {move} runs' };

/** Where the angel is after the tutorial and what it looks like, or null if it can be seen. `way`: null, or where from her. */
export function angelGloss({ shape, way }, device = 'keys') {
  const looks = LOOKS[shape];
  if (way) return `Find the Angel. It is far away, ${way}${looks ? `, and looks like ${looks} now` : ''}.${fill(forDevice(GO_THERE, device), device)}`;
  return looks ? `The Angel looks like ${looks} now. Strike it, and it turns back.${fill(forDevice(STRIKE_IT, device), device)}` : null;
}

const CHAINS = 'The higher the sync rate, the more punches and kicks go together. {punch} and {kick} again and again.';
const LOCKS = {
  keys: '{lock} locks on to the Angel, so that you always look at it. {lock} again lets go.',
  touch: 'The button {lock} locks on to the Angel, so that you always look at it. Press it again to let go.',
  gamepad: 'Keep holding {lock} to lock on to the Angel, so that you always look at it.',
};
/** What Misato says about the controls, by the beginning of the line. The rest of it stands in the big texts too. */
const SAYS = [
  ['シンクロ率で攻撃', CHAINS],
  ['シンクロ率が上昇', CHAINS],
  ['一言で言うと数字', 'A high sync rate makes Unit 01 stronger.'],
  ['○ボタンで防御', 'Keep holding {guard} to guard.'],
  ['危なくなったら', 'In danger always guard: keep holding {guard}.'],
  ['そうそう　Ｌ１', LOCKS],
  ['ロックすること', LOCKS],
  ['とにかくいろいろ', 'Take hold of all kinds of things and see what they are, with {grab}.'],
];

/** The English of a line that explains something, or null. */
export function hintOf(line, device = 'keys') {
  const text = SAYS.find(([beginning]) => line.startsWith(beginning))?.[1];
  return text ? fill(forDevice(text, device), device) : null;
}

/** What the small windows say. */
export const SMALL = {
  carry: {
    keys: 'Keep holding {grab}. {punch} gets ready to bowl',
    touch: '{punch} gets ready to bowl. {grab} puts the hammer down',
    gamepad: 'Keep holding {grab}. {punch} gets ready to bowl',
  },
  bowl: {
    keys: 'Keep holding {grab}. {aim} to aim, {punch} bowls',
    touch: 'The stick aims, {punch} bowls',
    gamepad: 'Keep holding {grab}. {aim} to aim, {punch} bowls',
  },
  stamp: 'Get ready: one {shown} is shown for a second, and pressing it stamps on the Angel',
  shake: Object.fromEntries(DEVICES.map((device) => [device, `Shake it off: ${forDevice(SHAKE, device)}, as fast as you can`])),
};
export const smallGloss = (name, device = 'keys') => fill(forDevice(SMALL[name], device), device);
export const pressGloss = (button, device = 'keys') => `Stamp on it: press ${buttonName(button, device)} now`;
