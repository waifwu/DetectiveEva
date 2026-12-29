// Keeps the page in step with the game: the picture, and the words and buttons over it as long as no window draws them.
// All that the player can do besides stands in the pause menu.

import { isTranslated, language, quoteOf, t } from '../engine/translation.mjs';
import { byId } from './dom.mjs';
import { writeInPage } from './language.mjs';
import { Painter } from './painter.mjs';
import { focusOf } from './windows/hud/focus.mjs';
import { MessageScreen } from './windows/message.mjs';

/** What never changes but with the language, by the element. */
const FIXED = { 'open-pause': 'Menu', loading: 'Loading', 'no-3d': "This browser can't draw 3D, so this scene has no picture." };

export class PageView {
  #game;
  #painter = new Painter(byId('scene'));

  constructor(game) {
    this.#game = game;
    const actions = {
      'skip-scene': () => game.skipScene(),
      'pause-fight': () => game.pauseFight(),
      'open-pause': () => game.menus.openPause(),
    };
    for (const [id, action] of Object.entries(actions)) {
      byId(id).addEventListener('click', ({ detail, currentTarget }) => {
        const wasPaused = game.isFightPaused;
        action();
        // After the mouse Enter goes on with the story, and doesn't press the button again. With the keys `detail` is 0.
        // Once a fight goes on, its keys count in any case: space takes hold of something, and doesn't pause again.
        const isLeft = detail || (id === 'pause-fight' && wasPaused && !game.isFightPaused);
        if (isLeft && document.activeElement === currentTarget) byId('screen').focus({ preventScroll: true });
      });
    }
    document.addEventListener('visibilitychange', () => game.setAsleep(document.hidden));
    this.showLanguage();
    this.showMode();
  }

  /** For the fonts and for screen readers. */
  showLanguage() {
    for (const id of ['place', 'subtitle', 'speaker', 'lines']) byId(id).lang = language();
    document.documentElement.classList.toggle('latin', isTranslated());
    for (const [id, words] of Object.entries(FIXED)) writeInPage(byId(id), words, language());
  }

  /** The page has other parts when the windows are drawn than with the plain menus. */
  showMode() {
    const { desk } = this.#game;
    byId('game').classList.toggle('drawn', desk.working);
    for (const id of ['windows', 'hotspots']) show(id, desk.working);
  }

  /** Has a screen reader say something that isn't on a button. */
  tell(text) {
    const words = t(text);
    byId('told').lang = /[\u3040-\u30ff\u4e00-\u9fff]/.test(words) ? 'ja' : 'en'; // the rows of the log may be Japanese
    announce('told', words);
  }

  /** The same for a line of the story. */
  say({ speaker, text }) {
    byId('spoken').lang = language();
    announce('spoken', quoteOf(speaker, text));
  }

  /** `steps` is how far the story has gone since the last picture. */
  draw(steps) {
    const { desk, plain, story, scenery, problem, hasScenery, canSkipScene, canSkipFight, isFighting, canPauseFight, isFightPaused, menus, pad } = this.#game;
    this.#drawPicture(steps);
    plain.covered = desk.holds;
    const isDrawn = desk.find(MessageScreen) !== null;
    const stage = story?.over ? null : story?.stage; // the words on it go when the story ends
    show('place', Boolean(stage?.place.visible) && !isDrawn);
    setText('place', t(stage?.place.text ?? ''));
    setText('subtitle', isDrawn ? '' : t(stage?.subtitle ?? ''));
    show('loading', scenery.slow);
    const isSceneOpen = hasScenery && stage && !stage.cover.closed && !story.request && !problem;
    show('no-3d', Boolean(scenery.broken && isSceneOpen && !stage.pictureId));
    const isTouch = pad.device === 'touch'; // others have the Escape key and the right button of the mouse
    show('open-pause', isTouch && menus.offersPause);
    show('skip-scene', canSkipScene || (canSkipFight && !isFightPaused));
    writeInPage(byId('skip-scene'), canSkipFight ? 'Skip fight' : 'Skip scene', language());
    byId('game').classList.toggle('fighting', Boolean(story?.battle));
    byId('game').classList.toggle('lesson', story?.battle?.talk?.state === 'parked');
    show('pause-fight', canPauseFight || (isTouch && isFightPaused)); // the pause has a line for it, small for a finger
    writeInPage(byId('pause-fight'), isFightPaused ? 'Go on' : 'Pause', language());
    pad.draw({ isFree: isFighting && !scenery.loading });
    this.#drawMessage(isDrawn || desk.hidden ? null : story?.window);
  }

  #drawPicture(steps) {
    const { story, roll, plain, title } = this.#game;
    const viewing = plain.extra?.viewing;
    if (viewing) plain.extra.update();
    byId('screen').classList.toggle('sliding', Boolean(viewing && plain.extra.isTall));
    const painter = this.#painter;
    if (roll) painter.drawRoll(roll, this.#draw3D(roll.world, steps));
    else if (viewing) painter.drawStill(viewing.handle, viewing.down);
    else if (story) painter.draw(story.stage, plain.look, this.#draw3D(story.world, steps, story.stage), this.#game.scenery.isNew);
    else painter.draw(title.stage);
  }

  /** `stage` has the layers around it. */
  #draw3D(world, steps, stage = null) {
    const behind = stage && this.#painter.behind(stage);
    const level = this.#game.hud?.focus; // in the pause of a fight
    return this.#game.scenery.draw(world, { steps, cover: stage?.cover, behind, focus: level ? focusOf(level) : null });
  }

  #drawMessage(message) {
    show('message', Boolean(message?.open));
    if (!message?.open) return;
    const box = byId('message');
    box.classList.toggle('waiting', message.waiting);
    box.classList.toggle('right', message.side === 'R');
    show('speaker', message.speaker !== '');
    setText('speaker', t(message.speaker));
    const lines = byId('lines');
    lines.style.setProperty('--scroll', message.scroll);
    [...lines.children].forEach((line, i) => {
      const text = message.lines[i] ?? '';
      if (line.textContent !== text) line.textContent = text;
    });
  }
}

function show(id, visible) {
  const node = byId(id);
  if (node.hidden === visible) node.hidden = !visible;
}

function setText(id, text) {
  const node = byId(id);
  if (node.textContent !== text) node.textContent = text;
}

/** For a screen reader, which says only what has changed. So the same words again get a space that nobody hears. */
function announce(id, text) {
  const node = byId(id);
  node.textContent = text && node.textContent === text ? `${text}\u00a0` : text;
}
