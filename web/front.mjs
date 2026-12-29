// The front page, at the address `/`. The game itself is at `/play`, and gets what stands behind the `?` of this address.
//
// It is the title picture of the game, whose four figures are the ways into its sections. The section that is open stands
// behind the `#`, so that the browser's Back closes it.

import { byId, el } from './dom.mjs';
import { LANGUAGES, addressFor, firstLanguage, keepLanguage } from './language.mjs';
import { PAGES } from './windows/help-pages.mjs';

const TITLES = { en: 'Detective Evangelion', es: 'Detective Evangelion', ja: '名探偵エヴァンゲリオン' };
const ART = { en: '/en/tex/cg/997.png', es: '/en/tex/cg/997.png', ja: '/tex/cg/997.png' };
const STEPS = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

const root = document.documentElement;
const links = [...document.querySelectorAll('.suspects a')];
const switches = [...document.querySelectorAll('.switches a')];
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
  for (const one of switches) {
    one.hidden = one.lang === language;
    one.href = addressFor(one.lang, location.search);
  }
}

for (const one of switches) {
  one.addEventListener('click', (event) => {
    event.preventDefault();
    keepLanguage(one.lang);
    speak(one.lang);
    switches.find(({ hidden }) => !hidden).focus({ preventScroll: true }); // the one that was used is gone
  });
}

/* The keys, from the pages of the help in the game */

/** What stands there in Spanish, by the Japanese, or by the key. */
const SPANISH = {
  Space: 'Espacio',
  ボタン機能: 'En la historia',
  '決定／テキストを進める': 'confirmar o pasar a la línea siguiente',
  キャンセル: 'cancelar o abrir el menú de pausa',
  読み返しモード: 'abrir el historial para releer los diálogos y volver a escucharlos',
  メニューを開く: 'abrir el menú de archivos y opciones',
  表示中の台詞の音声を再生: 'volver a escuchar la frase actual',
  ウインドウを消す: 'ocultar las ventanas y ver la imagen completa',
  オートテキスト: 'activar o desactivar el avance automático del texto',
  テキストスキップ: 'omitir texto o una escena completa. Mantén presionada la tecla Ctrl para avanzar rápido',
  サブメニュー: 'menú de pausa',
  'ボタン確認を開く／閉じる': 'mostrar u ocultar esta ayuda',
  'ボタン機能（戦闘）': 'En los combates',
  '移動（Shiftで歩く）': 'correr. Mantén presionada la tecla Shift para caminar',
  'パンチ／投げる': 'dar un puñetazo o lanzar lo que sostienes',
  キック: 'patada',
  '防御／回避': 'defenderte o esquivar si presionas también una tecla de dirección',
  ジャンプ: 'saltar',
  つかむ: 'agarrar y sostener mientras mantienes la tecla presionada',
  ロックオン: 'fijar el blanco. Vuelve a presionar la tecla para soltarlo',
  目標の切り替え: 'cambiar de blanco',
  必殺技: 'presionar las tres teclas a la vez para dar un golpe especial',
  ポーズ: 'pausa',
  'ボタン機能（その他）': 'Más teclas, mouse y pantalla táctil',
  クイックセーブ: 'guardar rápidamente sin pedir confirmación',
  クイックロード: 'cargar el guardado rápido',
  ヒント: 'pedir una pista sobre el siguiente paso',
  フローチャート: 'ver el diagrama de la historia y volver a un punto anterior',
  フルスクリーン: 'activar o desactivar la pantalla completa',
  'セーブの書き出し／読み込み': 'en el menú Archivos, exportar todas las partidas a un archivo o importarlas desde uno',
  'キャンセル／ポーズ': 'cancelar o abrir el menú de pausa',
  '早送り／戻る': 'avanzar rápido mientras tocas la pantalla o retroceder en un menú',
  右クリック: 'Clic derecho',
  'ホイール↑': 'Rueda arriba',
  下スワイプ: 'Deslizar hacia abajo',
  長押し: 'Mantener presionado',
};

/** One element for each language, of which front.css shows one. */
const inEach = (tag, texts) => LANGUAGES.map((language) => el(tag, { lang: language }, texts[language]));

function keysOf({ keys, said, join }) {
  const joint = join ? { en: '+', es: '+', ja: '+' } : { en: ' or ', es: ' o ', ja: '／' };
  const caps = keys.flatMap((key, i) => {
    const narrow = key.normalize('NFKC');
    return [
      ...(i ? inEach('span', joint) : []),
      ...(said || SPANISH[key] ? inEach('kbd', { en: said ?? narrow, es: SPANISH[key], ja: said ? key : narrow }) : [el('kbd', {}, narrow)]),
    ];
  });
  return el('th', { scope: 'row' }, ...caps);
}

function tableOf({ title, gloss, lines }) {
  return el('table', {},
    el('caption', {}, ...inEach('span', { en: gloss, es: SPANISH[title], ja: title })),
    el('tbody', {}, ...lines.map((line) => el('tr', {},
      keysOf(line),
      el('td', {}, ...inEach('span', { en: line.gloss, es: SPANISH[line.label], ja: line.label }))))));
}

byId('keys').append(...PAGES.filter(({ lines }) => lines.every(({ keys }) => keys)).map(tableOf));

/* The sections */

let open = null; // the link of the section that is open
let hasStarted = false; // a page that opens with a section shows it at once

function show(link) {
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
  open = link; // not only once it shows: the browser tells of one step twice, as popstate and as hashchange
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
addEventListener('popstate', () => {
  // Switching language replaces only the current history entry. Back or Forward can restore a different query.
  speak(firstLanguage());
  follow();
});

/** As in the game, the arrows move from one to the next, and Escape goes back. */
addEventListener('keydown', (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  root.classList.add('by-key'); // from now on the focus has to be seen, see front.css
  if (event.key === 'Escape' && open) document.querySelector('.back').click();
  const step = STEPS[event.key];
  if (!step || open) return;
  event.preventDefault();
  const all = [byId('play'), ...links];
  const at = all.indexOf(document.activeElement);
  all[at < 0 ? 0 : (at + step + all.length) % all.length].focus({ focusVisible: true });
});

speak(firstLanguage());
follow();
hasStarted = true;
