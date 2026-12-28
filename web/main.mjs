// Starts the page: loads the game behind the bar of the preloader, and lets it begin. For its language see language.mjs.
// What it needs stands in the head of the page as well, see preloads.mjs.

import { useEnglish } from '../engine/translation.mjs';
import { byId } from './dom.mjs';
import { firstLanguage, loadEnglish, showLanguage } from './language.mjs';
import { notice } from './menus.mjs';
import { followScreen, layDown } from './phone.mjs';
import { Preloader, countAll, loadProgram, readJson } from './preloader.mjs';

/** About how large the parts are, for the bar. */
const WEIGHTS = { english: 2, scripts: 7, extras: 1, program: 4, first: 4 };
const PATIENCE = 15000; // ms for the first pictures. The logos can wait for theirs, too, but the player sees nothing then

followScreen();
layDown(!new URLSearchParams(location.search).has('plain'));
const preloader = new Preloader();
try {
  const language = firstLanguage();
  showLanguage(language);
  if (language !== 'en') delete WEIGHTS.english;
  const progress = Object.fromEntries(Object.entries(WEIGHTS).map(([name, weight]) => [name, preloader.part(weight)]));
  // The game is imported only here, so that the notice comes also if one of its files is missing or too new for the browser.
  // The English comes before it, so that every file finds it. Meanwhile the browser loads both, as the head of the page says.
  const readProgram = async () => {
    if (language === 'en') useEnglish(await loadEnglish(progress.english));
    return loadProgram('/web/game.mjs', progress.program);
  };
  const [{ Game }, scripts, extras] = await Promise.all([
    readProgram(), readJson('/scripts.json', progress.scripts), readJson('/extras.json', progress.extras),
  ]);
  const game = new Game(scripts, extras);
  await Promise.race([
    countAll(game.loadFirst(), progress.first),
    new Promise((done) => { setTimeout(done, PATIENCE); }),
  ]);
  game.begin();
  globalThis.game = game; // reachable from the browser test
  preloader.leave();
} catch (error) {
  console.error(error);
  preloader.remove();
  byId('menu').replaceChildren(notice(
    `The game couldn't start (${error.message}). Check that the server is running, that the extracted game folder is in place and that the browser is up to date, then reload this page.`,
    [['Reload', () => location.reload()]],
  ));
}
