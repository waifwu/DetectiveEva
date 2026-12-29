// The player's settings: what there is, how they are kept, and how the game follows them.

import { read, write } from './storage.mjs';

export const LOUDEST = 9;

/**
 * As in a new game of the original (0x2c74c0), but for `storyEffects`, which is 5 there, `textSpeed`, which is 2, and
 * `skip`, which is 0. Volumes go from 0 to 9, and there are two sets of them: one for the story and its cutscenes, one for
 * fights. The sounds of the menus and buttons are effects of the story, and with a mouse there are many of them.
 * `textSpeed`: 0 slow to 5 at once. `skip`: 0 off, 1 passes over lines already read, 2 over every line.
 */
const USUAL = {
  storyVoice: 9, storyMusic: 5, storyEffects: 2, fightVoice: 9, fightMusic: 5, fightEffects: 5,
  textSpeed: 3, autoPause: 2, skip: 2,
};
const HIGHEST = { textSpeed: 5, autoPause: 5, skip: 2 };

/** The groups of `Sound`, as they are called in the names above. */
const GROUPS = { voice: 'Voice', music: 'Music', effects: 'Effects' };

const fits = (name, value) => Number.isInteger(value) && value >= 0 && value <= (HIGHEST[name] ?? LOUDEST);

export function readSettings() {
  const settings = read('settings', { ...USUAL, ...readOldVolumes() });
  for (const [name, value] of Object.entries(settings)) if (!fits(name, value)) settings[name] = USUAL[name];
  return settings;
}

/** There was one set before, from 0 to 1. The first change writes the new names, and the old ones are gone. */
function readOldVolumes() {
  const old = read('settings', { voice: NaN, music: NaN, effects: NaN });
  return Object.fromEntries(Object.entries(old).filter(([, level]) => level >= 0 && level <= 1)
    .flatMap(([group, level]) => ['story', 'fight'].map((part) => [part + GROUPS[group], Math.round(level * LOUDEST)])));
}

export const writeSettings = (settings) => write('settings', settings);

/**
 * How loud the groups of `Sound` are, 0 to 1 (0x2b2920). `part`: 'story' or 'fight'. Cutscenes run in the program part of
 * the fights, but `<3devent start>` and `<advwin>` switch to the volumes of the story (0x2bda40). Only the beginning of
 * scene 501 comes before that, which looks like an oversight: here only fights have the volumes of the fights.
 */
export const levelsOf = (settings, part = 'story') => Object.fromEntries(
  Object.entries(GROUPS).map(([group, name]) => [group, settings[part + name] / LOUDEST]));

/** Whose volumes count now. */
export const partOf = (story) => (story?.battle ? 'fight' : 'story');

/** Makes the game follow the settings. `story` and `sound` are null while there is none. */
export function applySettings(settings, { story, sound }) {
  if (story) {
    story.variables.setNumber(21, settings.textSpeed);
    story.variables.setNumber(22, settings.autoPause);
    story.skipOnlyRead = settings.skip === 1;
    if (settings.skip === 0) story.stopSkip();
  }
  applyLevels(settings, { story, sound });
}

/** Only the volumes: also when a fight begins or ends. */
export function applyLevels(settings, { story, sound }) {
  if (sound) for (const [group, level] of Object.entries(levelsOf(settings, partOf(story)))) sound.setLevel(group, level);
}
