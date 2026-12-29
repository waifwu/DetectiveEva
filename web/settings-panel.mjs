// The settings as a plain dialog, for the plain menus.

import { language } from '../engine/translation.mjs';
import { byId, el } from './dom.mjs';
import { LANGUAGES, NAMES } from './language.mjs';
import { LOUDEST } from './settings.mjs';

/** Those of the fights come with the fights. */
const VOLUMES = [['storyMusic', 'Music'], ['storyVoice', 'Voices'], ['storyEffects', 'Effects']];
/** The values are those of the original's options. */
const CHOICES = [
  ['textSpeed', 'Text speed', [[0, 'Slow'], [1, 'Fairly slow'], [2, 'Normal'], [3, 'Fairly fast'], [4, 'Fast'], [5, 'Instant']]],
  ['autoPause', 'Pause between lines in Auto', [
    [0, 'Long'], [1, 'Fairly long'], [2, 'Normal'], [3, 'Fairly short'], [4, 'Short'], [5, 'None'],
  ]],
  ['skip', 'Skip passes over', [[2, 'Every line'], [1, 'Only lines already read'], [0, 'Nothing']]],
];

export class SettingsPanel {
  #dialog = byId('settings');
  #form;
  #settings;
  #showLanguage;

  /**
   * `settings()` gives those that hold now, `change(settings)` takes new ones over at once. `fullScreen`: see
   * full-screen.mjs. `changeLanguage` is that of the game.
   */
  constructor({ settings, change, fullScreen, changeLanguage }) {
    this.#settings = settings;
    const full = el('input', { type: 'checkbox', oninput: (event) => { event.stopPropagation(); fullScreen.set(full.checked); } });
    const follow = () => { full.checked = fullScreen.isOn; };
    document.addEventListener('fullscreenchange', follow);
    document.addEventListener('fullscreenerror', follow);
    const languages = el('select', {
      oninput: async (event) => {
        event.stopPropagation(); // the language is no setting, and no number
        languages.setCustomValidity('');
        if (await changeLanguage(languages.value)) return;
        languages.value = language();
        languages.setCustomValidity("The texts of that language can't be loaded. Check the connection to the server.");
        languages.reportValidity();
      },
    }, ...LANGUAGES.map((one) => el('option', { value: one, lang: one }, NAMES[one])));
    this.#showLanguage = () => {
      languages.value = language();
      languages.setCustomValidity('');
    };
    this.#form = el('form', { method: 'dialog', id: 'settings-form', oninput: () => change(this.#read()) },
      ...VOLUMES.map(([name, label]) =>
        el('label', {}, `${label} `, el('input', { type: 'range', name, min: 0, max: LOUDEST }))),
      ...CHOICES.map(([name, label, values]) =>
        el('label', {}, `${label} `, el('select', { name }, ...values.map(([value, text]) => el('option', { value }, text))))),
      el('label', {}, 'Language ', languages),
      fullScreen.isPossible && el('label', {}, 'Full screen ', full),
      el('button', {}, 'Close'));
    this.#dialog.append(el('h1', { id: 'settings-title' }, 'Settings'), this.#form);
  }

  open() {
    const { elements } = this.#form;
    for (const [name, value] of Object.entries(this.#settings())) if (elements[name]) elements[name].value = value;
    this.#showLanguage();
    this.#dialog.showModal();
  }

  #read() {
    return Object.fromEntries([...new FormData(this.#form)].map(([name, value]) => [name, Number(value)]));
  }
}
