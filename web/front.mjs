// The front page, at the address `/`. The game itself is at `/play`, and gets what stands behind the `?` of this address.
//
// It is the title picture of the game, whose four figures are the ways into its sections. The section that is open stands
// behind the `#`, so that the browser's Back closes it.

import { byId, el } from './dom.mjs';
import { addressFor, firstLanguage, keepLanguage, showLanguage } from './language.mjs';
import { PAGES } from './windows/help-pages.mjs';

const TITLES = { en: 'Detective Evangelion', ja: '名探偵エヴァンゲリオン' };
const ART = { en: '/en/tex/cg/997.png', ja: '/tex/cg/997.png' };
const OTHER = { en: 'ja', ja: 'en' };
const NAMES = { en: 'English', ja: '日本語' };
const STEPS = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

const root = document.documentElement;
const links = [...document.querySelectorAll('.suspects a')];
const sections = [...document.querySelectorAll('.file section')];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const nameOf = (link) => link.hash.slice(1);

/* The language */

function speak(language) {
  root.lang = language;
  document.title = TITLES[language];
  byId('art').src = ART[language];
  byId('art').alt = TITLES[language];
  byId('play').href = `/play${location.search}`;
  const other = OTHER[language];
  Object.assign(byId('switch'), { lang: other, textContent: NAMES[other], href: addressFor(other, location.search) || '/' });
}

byId('switch').addEventListener('click', (event) => {
  event.preventDefault();
  const language = OTHER[root.lang];
  keepLanguage(language);
  speak(language);
});

/* The keys, from the pages of the help in the game */

function keysOf({ keys, said, join }) {
  const joint = join ? ['+', '+'] : [' or ', '／'];
  const caps = keys.flatMap((key, i) => [
    ...(i ? [el('span', { lang: 'en' }, joint[0]), el('span', { lang: 'ja' }, joint[1])] : []),
    ...(said ? [el('kbd', { lang: 'en' }, said), el('kbd', { lang: 'ja' }, key)] : [el('kbd', {}, key.normalize('NFKC'))]),
  ]);
  return el('th', { scope: 'row' }, ...caps);
}

function tableOf({ title, gloss, lines }) {
  return el('table', {},
    el('caption', {}, el('span', { lang: 'en' }, gloss), el('span', { lang: 'ja' }, title)),
    el('tbody', {}, ...lines.map((line) => el('tr', {},
      keysOf(line),
      el('td', {}, el('span', { lang: 'en' }, line.gloss), el('span', { lang: 'ja' }, line.label))))));
}

byId('keys').append(...PAGES.filter(({ lines }) => lines.every(({ keys }) => keys)).map(tableOf));

/* The sections */

let open = null; // the link of the section that is open
let hasStarted = false; // a page that opens with a section shows it at once

function show(link) {
  open = link;
  root.classList.toggle('open', Boolean(link));
  byId('file').hidden = !link;
  for (const section of sections) section.hidden = !link || section.dataset.name !== nameOf(link);
  for (const one of links) one.setAttribute('aria-current', one === link);
  if (link) root.style.setProperty('--who', links.indexOf(link));
  scrollTo(0, 0);
}

/** The figure goes from the row to its place beside the file, and back. */
async function change(link) {
  if (link === open) return;
  const last = open;
  if (!document.startViewTransition || calm.matches || (link && last) || !hasStarted) show(link);
  else {
    const row = link ?? last;
    const suspect = byId('suspect');
    (link ? row : suspect).style.viewTransitionName = 'suspect';
    const turn = document.startViewTransition(() => {
      show(link);
      row.style.viewTransitionName = link ? '' : 'suspect';
      suspect.style.viewTransitionName = link ? 'suspect' : '';
    });
    turn.ready.catch(() => {}); // a window that is hidden or changes its size does without
    turn.finished.finally(() => { for (const one of [row, suspect]) one.style.viewTransitionName = ''; });
    await turn.updateCallbackDone;
  }
  (link ? byId(`${nameOf(link)}-title`) : last).focus({ preventScroll: true });
}

const follow = () => change(links.find(({ hash }) => hash === location.hash) ?? null);
addEventListener('hashchange', follow);

document.querySelector('.back').addEventListener('click', (event) => {
  event.preventDefault();
  history.pushState(null, '', location.pathname + location.search);
  follow();
});
addEventListener('popstate', follow);

/** As in the game, the arrows move from one to the next, and Escape goes back. */
addEventListener('keydown', (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === 'Escape' && open) document.querySelector('.back').click();
  const step = STEPS[event.key];
  if (!step || open) return;
  event.preventDefault();
  const all = [byId('play'), ...links];
  const at = all.indexOf(document.activeElement);
  all[at < 0 ? 0 : (at + step + all.length) % all.length].focus({ focusVisible: true });
});

const language = firstLanguage();
showLanguage(language);
speak(language);
follow();
hasStarted = true;
