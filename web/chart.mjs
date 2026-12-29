// The flowchart of the story: where the player has been, what was chosen there, and the way back to it. The steps of each
// chapter are known from the scripts. The record of them is kept in this browser, for all playthroughs together, and each
// step has a small save of the moment before it.

import { sceneOf } from '../engine/guide.mjs';
import { PREFIX } from './storage.mjs';

const KEY = `${PREFIX}.chart`;
const VERSION = 1;
const STORY_STEP = 12; // n[12] counts through a chapter
/** Options that decide nothing: a look at the evidence, and what somebody else thinks. */
const ASIDE = new Set(['ファイルを確認する', '意見を聞く']);

const begin = (chapter) => ({ key: `begin ${chapter}`, kind: 'begin', title: '章のはじめ' });
const fight = (id, title) => ({ key: `fight ${id}`, kind: 'fight', title });
/** `from`: the step of the story, when the same places are searched more than once. Its title is where it begins. */
const search = (scene, from) => ({ key: `search ${scene} ${from}`, kind: 'search', title: '捜査', scene, from });
/** Its title is who testifies. */
const testimony = (at) => ({ key: `testimony ${at}`, kind: 'testimony', title: '証言' });
/** `at`: the script and the line of its command. */
const choice = (at, title) => ({ key: `choice ${at}`, kind: 'choice', title });

/** The steps of each chapter, from the first on, in the order of the story. */
export const CHART = [
  [
    begin(1),
    fight(1, '綾波レイを救え'),
    search('01/01', 1001000),
    search('01/02', 2001000),
    testimony('01/06:302'),
    search('01/02', 3001000),
    choice('01/08:318', '審議　証拠１'),
    choice('01/08:489', '審議　証拠２'),
    choice('01/08:645', '審議　証拠３'),
    choice('01/08:791', '審議　証拠４'),
    choice('01/08:905', '審議　証拠５'),
    choice('01/08:1021', '審議　証拠６'),
    fight(2, '初号機の初陣'),
  ],
  [
    begin(2),
    search('05/01', 5001000),
    testimony('05/03:52'),
    testimony('05/04:37'),
    testimony('05/06:38'),
    search('05/01', 5003000),
    testimony('05/09:33'),
    search('05/01', 5005000),
    choice('05/01/05:419', '彼女は死徒か'),
    choice('05/10:34', '気になるもの'),
    choice('05/10:74', '本当に楽譜か'),
    choice('05/10:121', '楽譜の証拠１'),
    choice('05/10:216', '楽譜の証拠２'),
    choice('05/10:406', '本当にピアノか'),
    choice('05/10:447', 'ピアノの証拠１'),
    choice('05/10:542', 'ピアノの証拠２'),
    choice('05/10:672', 'ピアノをどうする'),
    choice('05/10:764', 'ピアノではない証拠'),
    choice('05/10:849', '楽譜ではない証拠'),
    choice('05/11:115', '死徒の正体'),
    fight(4, 'チェロと音の死徒'),
    fight(5, '見えない死徒　１'),
    fight(6, '見えない死徒　２'),
  ],
  [
    begin(3),
    search('06/01', 6001000),
    search('06/01', 6006000),
    choice('06/02:253', '死徒はどこに'),
    choice('06/03:68', '死徒の正体'),
    choice('06/03:186', 'ボールではない証拠１'),
    choice('06/03:283', 'ボールではない証拠２'),
    choice('06/03:383', 'スコアラーの証拠'),
    choice('06/03:523', '証明する方法'),
    fight(10, '市街地のボウリング'),
    fight(21, '弐号機のもとへ'),
    fight(11, '最後の投球'),
  ],
  [
    begin(4),
    search('07/01', 7001000),
    testimony('07/03:135'),
    testimony('07/03:341'),
    search('07/01', 7002000),
    choice('07/04:41', '真犯人の手がかり'),
    choice('07/04:116', 'もう一つの手がかり'),
    fight(12, '弐号機を止めろ'),
    choice('07/05:91', '残る疑問'),
    choice('07/05:165', '事件のあと'),
    search('07/01', 7004000),
    choice('07/07:54', '参号機は死徒か'),
    choice('07/07:103', '決定的な証拠'),
    fight(13, 'ボールの死徒'),
  ],
  [
    begin(5),
    search('13/01', 13001000),
    testimony('13/01/03_03:36'),
    testimony('14/01/01_01:252'),
    choice('14/01/01_02:29', '無実の根拠'),
    choice('14/01/01_02:109', '証人は誰か'),
    testimony('14/01/01_02:331'),
    testimony('14/01/02:91'),
    fight(14, 'ペンペンを捕まえろ'),
    search('15/01', 15001000),
    fight(15, 'ＬＣＬの中のカヲル'),
    choice('16/02:477', '死徒は誰か'),
    choice('16/03:463', '真犯人は誰か'),
    fight(16, '葛城博士との戦い'),
  ],
  [
    begin(6),
    fight(19, '乙号機　１'),
    fight(20, '乙号機　２'),
  ],
];

const STEPS = new Map(CHART.flat().map((step) => [step.key, step]));
const FOLDERS = { '00': 1, '01': 1, '05': 2, '06': 3, '07': 4, 13: 5, 14: 5, 15: 5, 16: 5, 17: 6 };

/** The chapter that a script of the story is in, from 1 on, or 0 for one outside of it, such as a preview. */
export function chapterOf(script) {
  const [, folder, number] = /^(?:adv\/)?(\d\d)\/(\d\d)/.exec(script ?? '') ?? [];
  if (!folder || (folder === '00' && number !== '01')) return 0;
  return FOLDERS[folder] ?? 0;
}

/** The chapter of a step, from 1 on. */
export const chapterOfStep = (key) => CHART.findIndex((steps) => steps.some((step) => step.key === key)) + 1;

/** Which step a request of the story belongs to, or null. */
export function stepOf({ request, location, runner: { script }, variables }) {
  const at = location.replace(/^adv\//, '');
  if (request.type === 'question') return STEPS.get(`testimony ${at}`) ?? null;
  if (request.type === 'choice' && request.style === 'sel') return STEPS.get(`choice ${at}`) ?? null;
  const isSearching = request.type === 'command' || (request.type === 'choice' && request.style !== 'sel');
  const scene = sceneOf(script.name);
  if (!isSearching || !scene) return null;
  const now = variables.number(STORY_STEP);
  return CHART.flat().findLast((step) => step.kind === 'search' && step.scene === scene && step.from <= now) ?? null;
}

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const isIndex = (n) => Number.isInteger(n) && n >= 0;

/** What the record says of a step, without anything it shouldn't. Null if it is of no use. */
function cleanVisit({ state, name, options, picked, tried, bad }) {
  if (state !== null && state?.version !== 1) return null; // only the beginning of a chapter has none
  const list = (value) => (Array.isArray(value) ? value.filter(isIndex) : []);
  return {
    state,
    name: typeof name === 'string' ? name : '',
    options: Array.isArray(options) ? options.filter((one) => isIndex(one?.index) && typeof one.label === 'string') : [],
    picked: isIndex(picked) ? picked : null,
    tried: list(tried),
    bad: list(bad),
  };
}

/** A record from storage or from a file, or null if it is none. */
export function cleanChart(data) {
  if (!isObject(data) || data.version !== VERSION || !isObject(data.visits)) return null;
  const visits = Object.entries(data.visits).filter(([key, visit]) => STEPS.has(key) && isObject(visit))
    .map(([key, visit]) => [key, cleanVisit(visit)]).filter(([, visit]) => visit);
  return { version: VERSION, visits: Object.fromEntries(visits) };
}

/** The record as it is stored. Empty if there is none. */
export function readChart() {
  try {
    return cleanChart(JSON.parse(localStorage.getItem(KEY))) ?? { version: VERSION, visits: {} };
  } catch {
    return { version: VERSION, visits: {} };
  }
}

function writeChart(chart) {
  try {
    localStorage.setItem(KEY, JSON.stringify(chart));
  } catch {
    // No room, or no storage at all. It then lasts until the page is closed.
  }
}

/** Only take steps from a backup that aren't in the current record yet. */
export function mergedChart({ visits }) {
  const { visits: ours } = readChart();
  return { version: VERSION, visits: { ...visits, ...ours } };
}

export function addToChart(chart) {
  writeChart(mergedChart(chart));
}

/** The record of one page. What another tab has written comes in at every step. */
export class Chart {
  #visits = readChart().visits;
  #passed = new Set(); // the steps of this playthrough, the last one at the end

  /** The key of the step where the player is now, or null. */
  get at() {
    return this.passed.at(-1) ?? null;
  }

  /** The keys of the steps that this playthrough has come to. They belong into every save. */
  get passed() {
    return [...this.#passed];
  }

  /** Another playthrough, or one from a save, with the steps before it. */
  begin(passed = []) {
    this.#passed = new Set(passed.filter((key) => STEPS.has(key)));
  }

  /** The player goes back to a step: all before it count as passed. */
  beginAt(key) {
    const keys = [...STEPS.keys()];
    this.begin(keys.slice(0, keys.indexOf(key)));
  }

  /** Reads the record again: a file may have brought more. */
  refresh() {
    this.#visits = { ...this.#visits, ...readChart().visits };
  }

  /** What the player did at a step: `{ state, name, options, picked, tried, bad }`, or null for one not reached yet. */
  visit(key) {
    return this.#visits[key] ?? null;
  }

  get isEmpty() {
    return !Object.keys(this.#visits).length;
  }

  /** The steps of a chapter as far as they are known: `{ step, visit }`, and after them the next one, without a `visit`. */
  stepsOf(chapter) {
    const steps = CHART[chapter - 1].map((step) => ({ step, visit: this.visit(step.key) }));
    const last = steps.findLastIndex(({ visit }) => visit);
    return last < 0 ? [] : steps.slice(0, last + 2);
  }

  /** The chapters with anything in them. */
  get chapters() {
    return CHART.flatMap((_, i) => (this.stepsOf(i + 1).length ? [i + 1] : []));
  }

  /** The chapter where the player is now, or null. */
  get chapter() {
    return chapterOfStep(this.at) || null;
  }

  /** The player has come into a chapter. Its beginning is no step between the others: it doesn't count as the last one again. */
  reach(chapter) {
    const key = `begin ${chapter}`;
    if (!this.#passed.has(key)) this.come(key);
  }

  /**
   * The player has come to a step. `look()` gives what there is to know: `state` is a save of the moment, or null for the
   * beginning of a chapter. Who comes to it a second time, after a wrong answer or a talk in between, was there already:
   * the first moment counts.
   */
  come(key, look = () => ({ state: null })) {
    if (!STEPS.has(key)) return;
    const isNew = !this.#passed.delete(key);
    this.#passed.add(key);
    if (!isNew) return;
    const { state, name = '', options = [] } = look();
    const before = this.visit(key);
    const own = options.filter(({ label }) => !ASIDE.has(label)).map(({ index, label }) => ({ index, label }));
    this.#keep(key, { picked: null, tried: [], bad: [], ...before, state, name, options: own });
  }

  /** The answer to the choice where the player is now. */
  pick(index) {
    const visit = this.visit(this.at);
    if (!visit?.options.some((one) => one.index === index)) return;
    this.#keep(this.at, { ...visit, picked: index, tried: [...new Set([...visit.tried, index])] });
  }

  /** The story has ended badly, by what was picked last. */
  fail() {
    const visit = this.visit(this.at);
    if (!visit || visit.picked === null) return;
    this.#keep(this.at, { ...visit, bad: [...new Set([...visit.bad, visit.picked])] });
  }

  #keep(key, visit) {
    this.refresh();
    this.#visits[key] = visit;
    writeChart({ version: VERSION, visits: this.#visits });
  }
}
