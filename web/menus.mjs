// The menus the story can put up. Each function gets the engine's request and
// `answer`, and returns the element to show; `describe(id)` tells about a piece of
// evidence. These are plain stand-ins for the original's windows, for browsers that
// can't draw them. They use its words; the small English is an addition.

import { threeDigits } from '../engine/digits.mjs';
import { language, pictureAddress, t } from '../engine/translation.mjs';
import { el } from './dom.mjs';

export function plate(label, gloss, onclick, more = {}) {
  const words = t(label);
  const help = gloss === words ? null : gloss; // in English mode the game says some of it itself
  return el('button', { type: 'button', class: 'plate', onclick, ...more },
    el('span', { lang: language() }, words),
    help && ' ', // or a screen reader runs the two together
    help && el('span', { class: 'gloss' }, help));
}

export const back = (onclick) => plate('戻る', 'Back', onclick, { class: 'plate back', 'data-answer': '-1' });

function choice({ options, cancel, style }, answer) {
  const name = { move: 'Where to go', talk: 'What to talk about', sel: 'Choose' }[style];
  return el('div', { class: 'choices', role: 'group', 'aria-label': name },
    ...options.map(({ label, index }) => plate(label, null, () => answer(index), { 'data-answer': index })),
    cancel ? back(() => answer(-1)) : null);
}

const touch = matchMedia('(pointer: coarse)');

function command(_, answer) {
  const words = [['移動', 'Move'], ['話す', 'Talk'], ['調べる', 'Examine'], ['ファイル', 'Files']];
  return el('div', { class: 'commands', role: 'group', 'aria-label': 'What to do' },
    ...words.map(([label, gloss], index) => plate(label, gloss, () => answer(index), { 'data-answer': index })));
}

/** The picture is examined on the screen itself; this is only the hint and the way back. */
function look(_, answer) {
  return el('div', { class: 'looking-tools' },
    el('p', { class: 'plate' }, touch.matches ? 'Tap the picture to examine it.' : 'Click to examine, or use the arrow keys and Enter.'),
    back(() => answer(null)));
}

function itemPicture({ picture }) {
  return el('img', { src: pictureAddress(`tex/itm/${threeDigits(picture)}`), alt: '', width: 128, height: 96 });
}

function items({ owned, present, selected }, answer, describe) {
  const detail = el('div', { class: 'detail' });
  const show = (id, button) => {
    list.querySelector('[aria-current]')?.removeAttribute('aria-current');
    button.setAttribute('aria-current', 'true');
    const item = describe(id);
    const use = present ? null : plate('使う', 'Use this', () => answer(id), { 'data-answer': id });
    detail.replaceChildren(
      el('div', {}, itemPicture(item), el('h2', { lang: language() }, item.name)),
      el('div', { class: 'text', lang: language(), tabindex: 0, role: 'group', 'aria-label': item.name }, ...item.lines.map((line) => el('p', {}, line))),
      el('div', { class: 'row' }, use, back(() => answer(-1))),
    );
  };
  const buttons = owned.map((id) => {
    const { name } = describe(id);
    const button = el('button', {
      type: 'button', lang: language(), 'data-item': id,
      onfocus: () => show(id, button),
      onclick: () => {
        show(id, button);
        detail.querySelector('button').focus();
      },
    }, name);
    return button;
  });
  const list = el('div', { class: 'list', role: 'group', 'aria-label': 'Evidence' }, ...buttons);
  const start = Math.max(0, owned.indexOf(selected));
  show(owned[start], buttons[start]);
  buttons[start].setAttribute('data-first', '');
  return el('div', { class: 'card plate files' }, list, detail);
}

function detail({ item: id }, answer, describe) {
  const item = describe(id);
  return el('div', { class: 'card plate' },
    el('h2', { lang: language() }, item.name),
    el('div', { class: 'evidence' }, itemPicture(item),
      el('div', { lang: language() }, ...item.lines.map((line) => el('p', {}, line)))),
    el('div', { class: 'row' }, plate('閉じる', 'Close', () => answer(), { 'data-answer': '' })));
}

function question({ lines, selected }, answer) {
  return el('div', { class: 'choices statements', role: 'group', 'aria-label': 'Which statement to question' },
    ...lines.map(({ text }, index) =>
      plate(text, null, () => answer(index), { 'data-answer': index, 'data-first': index === selected })));
}

/** `isBuilt`: this program can play it, but the browser can't draw it. `isLeftOut`: it could, but not with the plain menus. */
function fight({ id, isBuilt, isLeftOut }, answer) {
  const reason = !isBuilt ? `Fight ${id} isn't built yet, so it counts as won.`
    : isLeftOut ? 'The plain menus have no fights, so this one counts as won. To play it, open the page without "plain" in its address.'
      : 'This browser can\'t draw this fight, so it counts as won.';
  return el('div', { class: 'notice plate' },
    el('p', {}, reason),
    el('p', {}, el('button', { type: 'button', class: 'plate', onclick: () => answer(), 'data-answer': '' }, 'Carry on with the story')));
}

/** For cutscenes. As in the original it starts on "no" (0x2f1de0). */
function skip(_, answer) {
  return el('div', { class: 'notice plate', role: 'group', 'aria-label': 'Skip this scene?' },
    el('p', { lang: language() }, t('イベントをスキップしますか？')),
    el('div', { class: 'row' },
      plate('はい', 'Yes', () => answer(true), { 'data-answer': 'true' }),
      plate('いいえ', 'No', () => answer(false), { 'data-answer': 'false', 'data-first': true })));
}

/** After a lost fight. It starts on yes. */
function tryAgain(_, answer) {
  return el('div', { class: 'notice plate', role: 'group', 'aria-label': 'Try this fight again?' },
    el('p', { lang: language() }, t('コンティニューしますか？')),
    el('div', { class: 'row' },
      plate('はい', 'Yes', () => answer(true), { 'data-answer': 'true', 'data-first': true }),
      plate('いいえ', 'No, to the title', () => answer(false), { 'data-answer': 'false' })));
}

export const MENUS = { choice, command, look, items, detail, question, fight, skip, continue: tryAgain };

/** The title menu. CONTINUE is an addition, and EXTRA is there from the start. */
export function title({ resume, start, load, extra, options }) {
  const entry = (label, onclick, more) => el('button', { type: 'button', onclick, ...more }, label);
  return el('div', { class: 'title', role: 'group', 'aria-label': 'Title' },
    resume && entry('CONTINUE', resume, { id: 'resume' }),
    entry('NEW GAME', start, { id: 'new-game' }),
    entry('DATA LOAD', load),
    entry('EXTRA', extra, { id: 'extra' }),
    entry('OPTION', options),
    el('p', { class: 'rights', lang: language() }, t('(C) GAINAX・カラー (C) BROCCOLI')));
}

/** Where to start a new game, once the player has come further than the first chapter. */
export function chapters(names, start, leave) {
  return el('div', { class: 'choices starts', role: 'group', 'aria-label': 'Where to start' },
    plate('はじめから', 'From the beginning', () => start(0), { 'data-chapter': 0 }),
    ...names.map((name, i) => plate(name, null, () => start(i + 1), { 'data-chapter': i + 1 })),
    back(leave));
}

export function gameOver(buttons) {
  const part = (name) => el('span', { class: name });
  return el('div', { class: 'game-over', role: 'group', 'aria-label': 'Game over' },
    el('p', { class: 'lettering', role: 'img', 'aria-label': 'GAME OVER' }, part('smear'), part('game'), part('over')),
    row(buttons));
}

/** `buttons` is `[label, action]` pairs, with gaps allowed. */
function row(buttons) {
  return el('div', { class: 'row' }, ...buttons.filter(Boolean).map(([label, onclick]) =>
    el('button', { type: 'button', class: 'plate', onclick }, label)));
}

/** A message from this program, not from the game. */
export function notice(text, buttons) {
  return el('div', { class: 'card plate', role: 'alert' }, el('p', {}, text), row(buttons));
}
