// What the texts of the fights say where the original names a button of its pad. Here they name what the player has to
// press. A gamepad with the signs of a PlayStation keeps the texts as they are: there they are right, unless the player has
// given the buttons other things to do.

import { language } from '../../../engine/translation.mjs';
import { signOf } from '../../pad-bindings.mjs';
import { hasOriginalButtons, isGamepad } from './names.mjs';

/** In the middle of a sentence. What stands on the buttons for fingers is as in names.mjs. `dodge` is `move` in a text that has named it before. */
const NAMES = {
  en: {
    keys: {
      move: 'WASD', dodge: 'WASD', punch: 'J', kick: 'K', guard: 'L', jump: 'I', grab: 'Space', lock: 'Q',
      left: 'S', right: 'K', farLeft: 'A', farRight: 'L',
    },
    touch: {
      move: 'the stick', dodge: 'the stick', punch: '“Punch”', kick: '“Kick”', guard: '“Guard”', jump: '“Jump”', grab: '“Grab”', lock: '“Lock”',
      left: '“Left”', right: '“Right”', farLeft: '“Far left”', farRight: '“Far right”',
    },
  },
  es: {
    keys: {
      move: 'WASD', dodge: 'WASD', punch: 'J', kick: 'K', guard: 'L', jump: 'I', grab: 'Espacio', lock: 'Q',
      left: 'S', right: 'K', farLeft: 'A', farRight: 'L',
    },
    touch: {
      move: 'el stick', dodge: 'stick', punch: '“Puño”', kick: '“Patada”', guard: '“Defensa”', jump: '“Salto”', grab: '“Agarrar”', lock: '“Fijar”',
      left: '“Izquierda”', right: '“Derecha”', farLeft: '“Izquierda a fondo”', farRight: '“Derecha a fondo”',
    },
  },
  ja: {
    keys: {
      move: 'ＷＡＳＤキー', dodge: 'ＷＡＳＤキー', punch: 'Ｊキー', kick: 'Ｋキー', guard: 'Ｌキー', jump: 'Ｉキー', grab: 'Spaceキー', lock: 'Ｑキー',
      left: 'Ｓキー', right: 'Ｋキー', farLeft: 'Ａキー', farRight: 'Ｌキー',
    },
    touch: {
      move: 'スティック', dodge: 'スティック', punch: '「Punch」', kick: '「Kick」', guard: '「Guard」', jump: '「Jump」', grab: '「Grab」', lock: '「Lock」',
      left: '「Left」', right: '「Right」', farLeft: '「Far left」', farRight: '「Far right」',
    },
  },
};

/** The same on a gamepad, by the buttons that the player has given them. In Japanese they are as wide as the letters. */
const wide = (sign) => `${sign.replace(/[!-~]/g, (letter) => String.fromCharCode(letter.charCodeAt(0) + 0xfee0))}ボタン`;
const STICKS = {
  move: { en: 'the left stick', es: 'el stick izquierdo', ja: '左スティック' },
  dodge: { en: 'left stick', es: 'stick izquierdo', ja: '左スティック' },
};
const OR = { en: ' or ', es: ' o ', ja: '・' };
function nameOnGamepad(control, device) {
  if (STICKS[control]) return STICKS[control][language()];
  const signs = (TWICE[control] ?? [control]).map((action) => signOf('fight', action, device));
  return (language() === 'ja' ? signs.map(wide) : signs).join(OR[language()]);
}
const TWICE = { grab: ['grab', 'grab2'], lock: ['lock', 'lock2'] };

const FORK = {
  en: 'Press {punch} to strike a building with the tuning/fork and locate the Angel. Get close, then/press {kick} to strike the fork against your knee/and make the Angel materialize!',
  es: 'Presiona {punch} para golpear un edificio con el/diapasón y localizar al Ángel. Acércate y,/con {kick}, golpea el diapasón contra tu rodilla./¡Así se materializará el Ángel!',
  ja: '{punch}でビルに音叉を当て/死徒の位置を確認し接近したら、/{kick}の音叉を至近距離で/当てて死徒を実体化させろ！',
};

/** The bow has a key for each arrow. With a stick it is as in the original. */
const CELLO = {
  en: 'Play the cello with four keys, following/the arrows in time to the melody.//{left} and {right} play the green arrows (left, right),/{farLeft} and {farRight} the orange ones. Press early,/and hold until the arrow is in the ring.',
  es: 'Toca el chelo con cuatro teclas, siguiendo/las flechas al ritmo de la melodía.//{left} y {right} son las flechas verdes (izq., der.);/{farLeft} y {farRight}, las naranjas. Presiona con antelación/y no sueltes hasta que la flecha entre en el aro.',
  ja: 'メロディにのって流れてくる矢印に従い/４つのキーでチェロを演奏します//グリーンの矢印は{left}（左）と{right}（右）/オレンジの矢印は{farLeft}（左）と{farRight}（右）/早めに押し、輪に入るまで押し続けます',
};
const CELLO_TOUCH = {
  en: 'Play the cello with four buttons, following/the arrows in time to the melody.//{left} and {right} play the green arrows,/{farLeft} and {farRight} the orange ones. Press early,/and hold until the arrow is in the ring.',
  es: 'Toca el chelo siguiendo las flechas al ritmo de la melodía.//{left} y {right} son las flechas verdes;/{farLeft} y {farRight}, las naranjas./Presiona con antelación y no sueltes/hasta que la flecha entre en el aro.',
  ja: 'メロディにのって流れてくる矢印に従い/４つのボタンでチェロを演奏します//グリーンの矢印は{left}と{right}/オレンジの矢印は{farLeft}と{farRight}/早めに押し、輪に入るまで押し続けます',
};

const ATTACKS = {
  en: '{punch} to punch, {kick} to kick, {guard} to guard/Guard + {dodge} to dodge in any direction',
  es: '{punch}: puño, {kick}: patada, {guard}: defensa/Defensa + {dodge} para esquivar en esa dirección',
  ja: '{punch}でパンチ　{kick}でキック　{guard}で防御/防御中に{dodge}で入力方向に回避を行います',
};
/** In Spanish the buttons are called by the same words. */
const ATTACKS_TOUCH = {
  ...ATTACKS,
  es: '{punch} y {kick} para atacar, {guard} para defenderte/{guard} + {dodge} para esquivar en esa dirección',
};

const withoutGap = (texts) => Object.fromEntries(Object.entries(texts).map(([name, text]) => [name, text.replace('//', '/')]));

/**
 * By the Japanese of the script or of the program: `{ en, es, ja }` for every device, or one of them for each. Null leaves the
 * text as it is. The lines are as many as in the text, and no longer than the picture allows.
 */
export const WORDINGS = {
  // Fight 1
  'Ｌ２ボタン・Ｒ２ボタンで「つかむ」/触手を引き抜いて助けろ！': {
    en: 'Press {grab} to grab./Pull out the tentacles and save her!', es: 'Presiona {grab} para agarrar./¡Arranca los tentáculos y sálvala!', ja: '{grab}で「つかむ」/触手を引き抜いて助けろ！',
  },
  'Ｌ２ボタン・Ｒ２ボタンで「触手をつかむ」ことができます': {
    en: 'Press {grab} to grab the tentacles.', es: 'Presiona {grab} para agarrar los tentáculos.', ja: '{grab}で「触手をつかむ」ことができます',
  },
  // Fight 2
  '左スティックを倒せば歩くはずよ': {
    keys: { en: 'Use {move} to start moving.', es: 'Usa {move} para moverte.', ja: '{move}を押せば歩くはずよ' },
    touch: { en: 'Push {move} and it should walk.', es: 'Mueve {move} y debería caminar.', ja: '{move}を倒せば歩くはずよ' },
    xbox: null,
  },
  '大きく倒すと走り出すわ': {
    keys: { en: 'It runs by default. Hold Shift to walk.', es: 'Normalmente corre. Mantén presionado Shift para caminar.', ja: 'Shiftキーを離せば走り出すわ' },
    touch: null,
    xbox: null,
  },
  '左スティックで『移動』ができます': {
    keys: { en: 'Use {move} to move. Hold Shift to walk.', es: 'Muévete con {move}. Mantén presionado Shift para caminar.', ja: '{move}で『移動』ができます' },
    touch: { en: 'Use {move} to move.', es: 'Muévete con {move}.', ja: '{move}で『移動』ができます' },
    xbox: null,
  },
  'つかむはＬ２ボタンとＲ２ボタンに設定してあるわ': { en: 'you grab things with {grab}.', es: 'para agarrar cosas usa {grab}.', ja: 'つかむは{grab}に設定してあるわ' },
  '△ボタンでジャンプ/Ｌ２ボタン・Ｒ２ボタンでつかむ': { en: '{jump} to jump/{grab} to grab', es: '{jump} para saltar/{grab} para agarrar', ja: '{jump}でジャンプ/{grab}でつかむ' },
  '次は攻撃、パンチ系の攻撃は□ボタン': { en: 'Now for attacks. You punch with {punch}.', es: 'Ahora, los ataques. Los puñetazos son con {punch}.', ja: '次は攻撃、パンチ系の攻撃は{punch}' },
  'キック系は×ボタン': { en: 'You kick with {kick}.', es: 'Las patadas, con {kick}.', ja: 'キック系は{kick}' },
  '○ボタンで防御することもできるから': { en: 'You can also guard with {guard},', es: 'También puedes defenderte con {guard},', ja: '{guard}で防御することもできるから' },
  '□ボタンでパンチ　×ボタンでキック　○ボタンで防御/防御中に左スティックで入力方向に回避を行います': {
    keys: ATTACKS, touch: ATTACKS_TOUCH, xbox: ATTACKS,
  },
  'そうそう　Ｌ１ボタンとＲ１ボタンでターゲットを': { en: 'Oh, right! You can use {lock}', es: '¡Ah, sí! Con {lock}', ja: 'そうそう　{lock}でターゲットを' },
  'Ｌ２ボタン・Ｒ２ボタンでつかんでから/□ボタンで「投げる」ことができます': {
    en: 'Hold {grab} to grab,/then press {punch} to throw.', es: 'Mantén presionado {grab} para agarrar/y luego usa {punch} para lanzar.', ja: '{grab}でつかんでから/{punch}で「投げる」ことができます',
  },
  // Fight 4
  'メロディにのって流れてくる矢印に従い/「右スティック」でチェロを演奏します//演奏は方向さえあっていれば成功となり/グリーンの矢印は浅くオレンジの矢印は/深く倒すことで、より高評価となります': {
    keys: CELLO, touch: CELLO_TOUCH, xbox: null,
  },
  'メロディにのって流れてくる矢印に従い、/右スティックを左右に入力し演奏します。/演奏は方向さえあっていれば成功となり、/グリーンの矢印は浅く、オレンジの矢印は/深く倒すことで、より高評価となります。': {
    keys: withoutGap(CELLO), touch: withoutGap(CELLO_TOUCH), xbox: null,
  },
  // Fights 5 and 6
  '「□ボタン」でビルに音叉を当て/死徒の位置を確認し接近したら、/「×ボタン」の音叉を至近距離で/当てて死徒を実体化させろ！': FORK,
  '□ボタンでビルに音叉を当てる/　　　×ボタンでひざに音叉を当てる//ビルに当てた干渉波では死徒を実体化させる/ことはできないが位置を確認することができる//死徒に接近し至近距離でひざに音叉を当てて/死徒を実体化させることで零号機が攻撃する': {
    en: '{punch} to strike a building with the tuning fork/{kick} to strike the fork against your knee//Hitting a building reveals the Angel’s position/but won’t make it materialize.//Get close and tap the fork against your knee./The Angel will materialize so Unit-00 can attack.',
    es: '{punch} para golpear un edificio con el diapasón/{kick} para golpear el diapasón contra tu rodilla//Golpear un edificio revela dónde está el Ángel,/pero no hace que se materialice.//Acércate y golpea el diapasón contra tu rodilla./El Ángel se materializará y la Unidad 00 podrá atacar.',
    ja: '　　　{punch}でビルに音叉を当てる/　　　{kick}でひざに音叉を当てる//ビルに当てた干渉波では死徒を実体化させる/ことはできないが位置を確認することができる//死徒に接近し至近距離でひざに音叉を当てて/死徒を実体化させることで零号機が攻撃する',
  },
  // Fight 10
  'Ｌ２ボタン・Ｒ２ボタンで怪しいと思うものを/つかんで、ポジトロンハンマーを探せ！': {
    en: 'Press {grab} to grab anything suspicious,/and find the Positron Hammer!', es: '¡Presiona {grab} para agarrar todo lo sospechoso/y encuentra el Martillo de Positrones!', ja: '{grab}で怪しいと思うものを/つかんで、ポジトロンハンマーを探せ！',
  },
  // Fight 12
  '弐号機が体勢を崩しよろめいたときが/死徒に攻撃できる唯一のチャンス！/つかんだら□ボタンか×ボタンで攻撃！': {
    en: 'Your only chance to hit the Angel/is when Unit-02 staggers off balance!/Grab Unit-02 with {grab}, then attack with {punch} or {kick}!',
    es: '¡Solo puedes atacar al Ángel cuando/la Unidad 02 pierde el equilibrio!/Agárrala con {grab} y ataca con {punch} o {kick}.',
    ja: '弐号機が体勢を崩しよろめいたときが/死徒に攻撃できる唯一のチャンス！/つかんだら{punch}か{kick}で攻撃！',
  },
  // Fight 14
  'ペンペンが油断してゆっくりと歩いて/いるときに、そっと背後から近づいて/歩きながらＬ２ボタン・Ｒ２ボタンで/ペンペンに飛びかかってつかまえろ！': {
    en: 'When Penpen drops his guard/and walks slowly, sneak up behind him./Press {grab} while you’re walking/to pounce and catch him!',
    es: 'Cuando Penpen se descuide y camine/despacio, acércate por detrás en silencio./¡Presiona {grab} mientras caminas/para saltarle encima y atraparlo!',
    ja: 'ペンペンが油断してゆっくりと歩いて/いるときに、そっと背後から近づいて/歩きながら{grab}で/ペンペンに飛びかかってつかまえろ！',
  },
  // Fight 20
  'Ｌ１ボタン・Ｒ１ボタンのターゲットで/乙号機を見失わないように戦え！': {
    en: 'Press {lock} to lock on,/and don’t lose sight of the Type-B!', es: 'Fija el blanco con {lock}/¡y no pierdas de vista al Tipo B!', ja: '{lock}のターゲットで/乙号機を見失わないように戦え！',
  },
};

/** What to show for a Japanese text in the language of the page, its lines divided by `/`. Null: the text says it right. */
export function wordingOf(source, device) {
  if (hasOriginalButtons(device)) return null;
  const wording = WORDINGS[source.trim()];
  const words = wording && ('en' in wording ? wording : wording[isGamepad(device) ? 'xbox' : device]);
  if (!words) return null;
  return words[language()].replace(/\{(\w+)\}/g, (_, name) => (isGamepad(device) ? nameOnGamepad(name, device) : NAMES[language()][device][name]));
}
