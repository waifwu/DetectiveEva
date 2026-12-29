// Starts the page: loads the game behind the bar of the preloader, and lets it begin. For its language see language.mjs.
// What it needs stands in the head of the page as well, see preloads.mjs.

import { useTexts } from '../engine/translation.mjs';
import { tellApp } from './app.mjs';
import { byId } from './dom.mjs';
import { firstLanguage, hasTexts, loadTexts, writeInPage } from './language.mjs';
import { notice } from './menus.mjs';
import { followScreen, layDown } from './phone.mjs';
import { Preloader, countAll, loadProgram, readJson } from './preloader.mjs';

/** About how large the parts are, for the bar. */
const WEIGHTS = { texts: 2, scripts: 7, extras: 1, program: 4, first: 4 };
const PATIENCE = 15000; // ms for the first pictures. The logos can wait for theirs, too, but the player sees nothing then

followScreen();
layDown(!new URLSearchParams(location.search).has('plain'));
const preloader = new Preloader();
try {
  const language = firstLanguage();
  tellApp(language);
  writeInPage(document.querySelector('#preloader p'), 'Now loading', language);
  if (!hasTexts(language)) delete WEIGHTS.texts;
  const progress = Object.fromEntries(Object.entries(WEIGHTS).map(([name, weight]) => [name, preloader.part(weight)]));
  // The game is imported only here, so that the notice comes also if one of its files is missing or too new for the browser.
  // The texts of the language come before it, so that every file finds them. Meanwhile the browser loads both, as the head of the page says.
  const readProgram = async () => {
    useTexts(await loadTexts(language, progress.texts));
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
    `The game couldn't start (${error.message}). Check the connection to the server and that the browser is up to date, then reload this page.`,
    [['Reload', () => location.reload()]],
  ));
}
