// Plays the stored route of a chapter in the real page by clicking its buttons: the hotspots of the drawn windows, or
// those of the plain menus with `?plain` in the address. In the page's console, or from a test:
//
//   const { Playthrough } = await import('/test/browser-play.mjs');
//   globalThis.run = new Playthrough({ chapter: 2 }); run.go();
//
// `skipScenes: true` skips every cutscene by its button. A fight that can be played is skipped in the same way, unless
// `fight(battle)` is given, which is called at every frame of it and may press keys. `PICKS` knows what to click in the windows for each request
// of the story. What isn't in it is answered without a click, and counted in the report under `unclicked`.
//
// The chapters before it are run through at once, out of sight. `run.go((game) => ...)`
// stops when the function returns true, to look around; calling `run.go()` again
// carries on. `run.report()` says how it went.

import { Assets } from '/engine/assets.mjs';
import { quoteOf, t } from '/engine/translation.mjs';
import { areaAt } from '/web/look.mjs';
import { endOf } from './chapters.mjs';

const nextFrame = () => new Promise(requestAnimationFrame);
const byId = (id) => document.getElementById(id);
const DESK_SPEED = 10; // or a menu that opens would take longer than all lines before it
const BACK = '戻る';
const AROUND = [-2, -1, 0, 1, 2]; // pixels of the picture

/** Clicks the hotspot with this label, given in Japanese or as it is shown. Gives false if there is none now. */
export function clickSpot(label) {
  const spot = [...document.querySelectorAll('.hotspot')].find((one) => one.querySelector('.unseen').textContent === t(label));
  spot?.click();
  return Boolean(spot);
}

/**
 * By type of request: does what a player would do next to give this answer. It is called at every frame until the
 * request is answered, so it may take several clicks.
 */
export const PICKS = {
  command: (request, answer) => clickSpot(['移動', '話す', '調べる', 'ファイル'][answer]),
  choice: ({ options }, answer) => clickSpot(answer === -1 ? BACK : options.find(({ index }) => index === answer).label),
  look: (request, { id }) => (id === -1 ? clickSpot(BACK) : clickArea(id)),
  items: (request, answer) => (answer === -1 ? clickSpot(BACK) : pickItem(answer)),
  detail: ({ item }) => clickSpot(describe(item)),
  question: ({ lines }, answer) => {
    const { speaker, text } = lines[answer];
    return clickSpot(quoteOf(speaker, text)) || clickSpot('次へ');
  },
  skip: (request, answer) => clickSpot(answer ? 'はい' : 'いいえ'),
};

/** What the button of a piece of evidence says while it is open. */
function describe(item) {
  const { name, lines } = globalThis.game.describe(item);
  return [name, ...lines].join(' ').trim();
}

/** Through the pages of the list to the item, and yes to the question whether to use it. */
function pickItem(item) {
  return clickSpot('はい') || clickSpot(describe(item)) || clickSpot(globalThis.game.describe(item).name) || clickSpot('次へ');
}

/** Clicks a point of the picture where the wanted area is the one on top. */
function clickArea(id) {
  const { story } = globalThis.game;
  const box = byId('screen').getBoundingClientRect();
  for (let y = 1; y < 480; y += 3) {
    for (let x = 2; x < 640; x += 3) {
      // Clicks land on whole pixels of the page, so all around has to belong to it as well.
      if (!AROUND.every((dx) => AROUND.every((dy) => areaAt(story, x + dx, y + dy) === id))) continue;
      byId('scene').dispatchEvent(new MouseEvent('click', {
        bubbles: true, clientX: box.left + (x / 640) * box.width, clientY: box.top + (y / 480) * box.height,
      }));
      return;
    }
  }
  throw new Error(`area ${id} can't be clicked`);
}

/** Gives up on a fight by the button, and says yes to the question. */
function skipFight() {
  if (!clickSpot('はい')) byId('skip-scene').click();
}

export class Playthrough {
  constructor({ chapter = 1, speed = 100, skipScenes = false, fight = skipFight } = {}) {
    this.game = globalThis.game;
    this.chapter = chapter;
    this.speed = speed;
    this.skipScenes = skipScenes;
    this.fight = fight;
    this.fights = [];
    this.next = 0;
    this.lines = 0;
    this.scenes = new Set();
    this.requests = {};
    this.unclicked = {};
    this.mode = this.game.desk.working ? 'drawn' : 'plain';
    this.problems = [];
    this.missing = new Set();
    this.state = 'new';
    this.longest = { frames: 0, at: '' };
  }

  async go(stop = () => false) {
    const { game } = this;
    if (!this.route) {
      const routes = await (await fetch('/test/story-route.json')).json();
      this.route = routes[this.chapter];
      await this.#newGame();
      this.#listen();
      this.#toChapter(routes);
    }
    game.speed = this.speed;
    this.state = 'running';
    try {
      let idle = 0;
      let before = '';
      while (this.state === 'running') {
        await nextFrame();
        for (let i = 1; i < DESK_SPEED; i += 1) game.desk.update();
        this.#watch();
        if (this.finished) this.state = 'chapter finished';
        else if (stop(game)) this.state = 'stopped';
        else if (game.problem) throw new Error(game.problem);
        else if (this.mode === 'drawn' && !game.desk.working) throw new Error('the windows gave way to the plain menus');
        else if (game.story.over) throw new Error(`ended early: ${game.story.over}`);
        else this.#act();
        const now = `${game.story.location} ${this.next}`;
        idle = now === before ? idle + 1 : 0;
        before = now;
        if (idle > this.longest.frames) this.longest = { frames: idle, at: now };
        if (idle > 1800) throw new Error(`stuck at ${now}`);
      }
    } catch (error) {
      this.state = 'failed';
      this.problems.push(error.message);
    }
    game.speed = this.state === 'chapter finished' ? 1 : 0;
    return this.report();
  }

  /** Past the logos and through the title menu, with the list of chapters if it's there. */
  async #newGame() {
    const { game } = this;
    while (!game.story) { // no frame more than needed: a wait for a picture would hold up #toChapter for ever
      if (!game.title.ready) byId('screen').click();
      const button = document.querySelector('[data-chapter="0"]') ?? byId('new-game');
      if (button) button.click();
      else if (!clickSpot('はじめから')) clickSpot('NEW GAME');
      if (!game.story) await nextFrame();
    }
  }

  /** Notes when the chapter ends, on top of what the page listens for. */
  #listen() {
    const { story } = this.game;
    const { listen } = story;
    story.listen = (event, detail) => {
      listen(event, detail);
      if (event === 'fight' && detail.played) this.#noteFight(story.location, detail);
      if (event === 'file' && detail.name === this.end) this.finished = true;
      if (event === 'over' && detail.where === this.end) this.finished = true;
    };
  }

  /** The route has one answer for a fight, however often it is tried again. */
  #noteFight(location, { id }) {
    if (location !== this.fightAt) this.#takeAnswer(location, { type: 'fight' });
    this.fightAt = location;
    this.fights.push(id);
  }

  /** Gives the answers of the chapters before this one, without waits, sound or drawing. */
  #toChapter(routes) {
    const { story } = this.game;
    const { voice, music, sound, jingle } = story.audio;
    const { assets } = story.world;
    const { playsFights } = story;
    story.world.assets = new Assets(); // or it would load the models of every cutscene on the way
    Object.assign(story.audio, { voice() {}, music() {}, sound() {}, jingle() {} });
    story.instant = true;
    story.playsFights = false;
    for (let chapter = 1; chapter < this.chapter; chapter += 1) {
      this.end = endOf(chapter);
      this.finished = false;
      let next = 0;
      while (!this.finished) {
        if (story.request?.type === 'save') story.answer();
        else if (story.request) {
          story.answer(routes[chapter][next].answer ?? undefined);
          next += 1;
        }
        story.update();
      }
    }
    this.end = endOf(this.chapter);
    this.finished = false;
    story.instant = false;
    story.playsFights = playsFights;
    story.world.assets = assets;
    Object.assign(story.audio, { voice, music, sound, jingle });
  }

  #act() {
    const { story } = this.game;
    if (byId('saves').open) {
      // The story's own save screen: save in slot 1, then carry on. The route leaves these out.
      byId('slots').querySelector('[data-slot="1"]').click();
      if (!/Saved/.test(byId('saves-hint').textContent)) byId('slots').querySelector('[data-slot="1"]').click();
      this.savedNote = byId('saves-hint').textContent;
      byId('saves-close').click();
    } else if (story.battle && story.battle.result !== 1) this.fight(story.battle);
    else if (story.request) {
      if (story.request.type === 'save') this.#save(story.request);
      else this.#answer(story);
    } else if (story.window.waiting) {
      this.lines += 1;
      byId('screen').click();
    } else if (this.skipScenes && story.canSkipCutscene) byId('skip-scene').click();
  }

  /** The story's save prompt in the windows: saves in the first file, then carries on. The route leaves these out. */
  #save(request) {
    if (request !== this.asked) Object.assign(this, { asked: request, saved: false });
    const { active } = this.game.desk;
    if (/^(Saved|Not saved)/.test(active?.caption)) {
      this.saved = true;
      this.savedNote = active.caption;
      byId('screen').click();
    } else if (!clickSpot('はい')) {
      if (this.saved) clickSpot(BACK);
      else [...document.querySelectorAll('.hotspot')].find((one) => /^(ＦＩＬＥ|FILE\d)/.test(one.textContent))?.click();
    }
  }

  /** The answer of the route to a request. The question whether to skip a scene is the player's own. */
  #answer({ location, request }) {
    if (request !== this.asked) {
      this.asked = request;
      this.answer = request.type === 'skip' ? true : this.#takeAnswer(location, request);
    }
    if (byId('menu').firstChild) this.#clickMenu(request, this.answer);
    else if (PICKS[request.type]) PICKS[request.type](request, this.answer);
    else {
      this.unclicked[request.type] = (this.unclicked[request.type] ?? 0) + 1;
      this.game.story.answer(this.answer ?? undefined);
    }
  }

  #takeAnswer(location, { type }) {
    const { at, answer } = this.route[this.next];
    const here = `${location} ${type}`;
    if (at !== here) throw new Error(`answer ${this.next} belongs at ${at}, but the page is at ${here}`);
    this.next += 1;
    this.requests[type] = (this.requests[type] ?? 0) + 1;
    return answer;
  }

  #clickMenu({ type }, answer) {
    if (type === 'look' && answer.id !== -1) {
      clickArea(answer.id);
      return;
    }
    const menu = byId('menu');
    if (type === 'items' && answer > 0) menu.querySelector(`[data-item="${answer}"]`).click();
    const button = menu.querySelector(`[data-answer="${answer?.id ?? answer ?? ''}"]`);
    if (!button) throw new Error(`no button for ${JSON.stringify(answer)} in the ${type} menu`);
    button.click();
  }

  #watch() {
    const { story } = this.game;
    if (story.inCutscene) this.scenes.add(story.inCutscene);
    const { stage } = story;
    const handles = [stage.picture.image, stage.picture.next?.image, ...stage.sprites.map((s) => s.layer.image ?? s.layer.next?.image)];
    for (const handle of handles) if (handle?.missing) this.missing.add(handle.image.src);
    const lines = byId('lines');
    if (!byId('message').hidden && lines.scrollWidth + lines.offsetLeft > byId('message').clientWidth) {
      this.problems.push(`text too wide at ${story.location}`);
    }
  }

  report() {
    const { mode, state, next, lines, problems, longest, requests, unclicked, savedNote } = this;
    return {
      mode, state, answers: `${next} of ${this.route?.length}`, lines, requests, unclicked, savedNote,
      fightsAndScenes: [...this.scenes].join(', '), playedFights: this.fights.join(', '), missingPictures: [...this.missing],
      problems: problems.slice(0, 10), longest, at: this.game.story?.location,
    };
  }
}
