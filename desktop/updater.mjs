// The app's own updates. Shortly after its start it asks which version is the newest. If there is a newer one, it asks the
// player, downloads it while the game goes on, and puts it in the place of this one: at once with a restart, or when the
// game is closed. The menu shows how far it is, and has a line to ask at any time.
//
// How a new version is found, downloaded and put in place differs: Windows does it with electron-updater, for the Mac see
// mac-update.mjs. Both have `find()`, `download(progress)`, which gives false if the player has to go on by hand,
// and `install({ restart })`.

import { app, dialog } from 'electron';
import { appendFile, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { MacUpdate, isNewer } from './mac-update.mjs';

const FIRST = 4000; // ms: while the logos are shown, not in the middle of the story
const AGAIN = 6 * 60 * 60 * 1000;
const LOG_SIZE = 256 * 1024;

/** What happened is in a file beside the saves. */
function openLog() {
  const file = join(app.getPath('userData'), 'updates.log');
  try {
    if (statSync(file).size > LOG_SIZE) rmSync(file);
  } catch {
    // There is none yet.
  }
  const writeAs = (level) => (...parts) => {
    const text = parts.map((part) => part?.stack ?? (typeof part === 'string' ? part : JSON.stringify(part))).join(' ');
    appendFile(file, `${new Date().toISOString()} ${level} ${text}\n`, () => {});
  };
  return { info: writeAs('info'), warn: writeAs('warn'), error: writeAs('error'), debug() {} };
}

class WindowsUpdate {
  #updater;

  constructor({ releases, log }) {
    this.releases = releases;
    this.log = log;
  }

  async #open() {
    if (this.#updater) return this.#updater;
    const { default: { autoUpdater } } = await import('electron-updater');
    Object.assign(autoUpdater, { logger: this.log, autoDownload: false, autoInstallOnAppQuit: true });
    // It knows the releases on GitHub from app-update.yml, which electron-builder writes.
    if (!this.releases.startsWith('https://github.com/')) autoUpdater.setFeedURL({ provider: 'generic', url: `${this.releases}/latest/download` });
    autoUpdater.on('error', () => {}); // the calls below fail as well, and tell of it
    this.#updater = autoUpdater;
    return autoUpdater;
  }

  async find() {
    const { updateInfo } = (await (await this.#open()).checkForUpdates()) ?? {};
    if (!updateInfo || !isNewer(updateInfo.version, app.getVersion())) return null;
    return { version: updateInfo.version, size: updateInfo.files[0]?.size ?? 0 };
  }

  async download(progress) {
    const updater = await this.#open();
    const tell = ({ percent }) => progress(percent / 100);
    updater.on('download-progress', tell);
    try {
      await updater.downloadUpdate();
    } finally {
      updater.off('download-progress', tell);
    }
    return true;
  }

  install({ restart }) {
    if (restart) this.#updater.quitAndInstall(false, true); // otherwise it does so by itself when the app ends
  }
}

export class Updater {
  /** 'idle', 'checking', 'found', 'loading', 'preparing' or 'ready'. */
  state = 'idle';

  #found = null;

  #done = 0;

  /** The version that the player was asked about, and didn't want yet. It isn't asked about again until the next start. */
  #declined = null;

  /** The question for it is still open. */
  #isAsking = false;

  #way;

  /** `releases`: their address. `window()`: that of the game, or null. `onChange()`: the menu has to be made anew. */
  constructor({ releases, words, window, onChange }) {
    this.words = words;
    this.window = window;
    this.onChange = onChange;
    this.log = openLog();
    this.#way = new (process.platform === 'darwin' ? MacUpdate : WindowsUpdate)({ releases, log: this.log });
  }

  start() {
    if (!app.isPackaged) return;
    setTimeout(() => this.check(), FIRST);
    setInterval(() => this.check(), AGAIN);
    app.on('will-quit', () => {
      if (this.state === 'ready') this.#way.install({ restart: this.restarts ?? false });
    });
  }

  menuItem() {
    const { say } = this.words;
    const version = this.#found?.version;
    switch (this.state) {
      case 'checking': return { label: say('checking'), enabled: false };
      case 'found': return { label: say('get', version), click: () => this.#get() };
      case 'loading': return { label: say('loading', version, Math.floor(this.#done * 100)), enabled: false };
      case 'preparing': return { label: say('preparing', version), enabled: false };
      case 'ready': return { label: say('restart', version), click: () => this.#restart() };
      default: return { label: say('check'), enabled: app.isPackaged, click: () => this.check({ isAsked: true }) };
    }
  }

  /** `isAsked`: the player wants to know, so there is an answer in any case. */
  async check({ isAsked = false } = {}) {
    if (this.state !== 'idle' && this.state !== 'found') return;
    const { say } = this.words;
    this.#set('checking');
    try {
      this.#found = await this.#way.find();
    } catch (error) {
      this.log.error(error);
      this.#set(this.#found ? 'found' : 'idle');
      if (isAsked) this.#tell(say('noAnswer'), error.message, { type: 'warning' });
      return;
    }
    this.#set(this.#found ? 'found' : 'idle');
    this.log.info(`This is ${app.getVersion()}, the newest is ${this.#found?.version ?? 'no other'}.`);
    if (!this.#found) {
      if (isAsked) this.#tell(say('newest'), say('version', app.getVersion()));
    } else if (isAsked || this.#declined !== this.#found.version) this.#offer();
  }

  async #offer() {
    if (this.#isAsking) return; // nobody has answered since the last time
    const { say } = this.words;
    const { version, size } = this.#found;
    this.#isAsking = true;
    const wants = await this.#tell(say('found', version), say('foundMore', app.getVersion(), Math.ceil(size / 1e6)), { yes: say('update') });
    this.#isAsking = false;
    if (wants) this.#get();
    else this.#declined = version;
  }

  async #get() {
    if (this.state !== 'found') return;
    const { say } = this.words;
    const { version } = this.#found;
    this.#done = 0;
    this.#set('loading');
    let isInPlace;
    try {
      isInPlace = await this.#way.download((done) => this.#progress(done));
    } catch (error) {
      this.log.error(error);
      this.#set('found');
      this.#tell(say('failed'), error.message, { type: 'warning' });
      return;
    } finally {
      this.window()?.setProgressBar(-1);
    }
    if (!isInPlace) {
      this.#set('found');
      this.#tell(say('byHand'), say('byHandMore'));
      return;
    }
    this.log.info(`${version} is ready.`);
    this.#set('ready');
    if (await this.#tell(say('ready', version), say('readyMore'), { yes: say('restartNow') })) this.#restart();
  }

  #restart() {
    if (process.platform !== 'darwin') {
      this.#way.install({ restart: true });
      return;
    }
    this.restarts = true;
    app.quit();
  }

  #set(state) {
    this.state = state;
    this.onChange();
  }

  /** In the menu, and on the app's icon in the Dock or the taskbar. */
  #progress(done) {
    const isNews = Math.floor(done * 100) !== Math.floor(this.#done * 100);
    this.#done = done;
    if (done >= 1) this.#set('preparing');
    else if (isNews) this.onChange();
    this.window()?.setProgressBar(done);
  }

  /** A box in front of the game, which goes on. With `yes`, the word for it, it is a question, and gives whether it was that. */
  async #tell(message, detail, { yes, type = 'info' } = {}) {
    const { say } = this.words;
    const buttons = yes ? [yes, say('later')] : [say('ok')];
    const box = { type, message, detail, buttons, defaultId: 0, cancelId: buttons.length - 1, title: app.name, noLink: true };
    const window = this.window();
    const { response } = await (window ? dialog.showMessageBox(window, box) : dialog.showMessageBox(box));
    return Boolean(yes) && response === 0;
  }
}
