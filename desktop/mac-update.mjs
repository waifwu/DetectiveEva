// How the Mac app puts a newer version in its own place. macOS has a way for that, but only for apps with a certificate of
// Apple's, which this one hasn't. So it downloads the disk image of the release, compares it with the checksum in
// latest-mac.yml, and copies the app out of it to beside itself. When this one has ended, a small script swaps the two.

import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, createWriteStream, mkdtempSync, rmSync } from 'node:fs';
import { access, mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** Whether version `a`, like 1.2.10, comes after `b`. */
export function isNewer(a, b) {
  if (![a, b].every((one) => typeof one === 'string' && /^\d+\.\d+(?:\.\d+)?$/.test(one))) return false;
  const [x, y] = [a, b].map((one) => one.split('.').map(Number));
  if (![...x, ...y].every(Number.isSafeInteger)) return false;
  const i = [0, 1, 2].find((at) => (x[at] ?? 0) !== (y[at] ?? 0));
  return i !== undefined && (x[i] ?? 0) > (y[i] ?? 0);
}

/** What latest-mac.yml says of the disk image: { version, name, sha512, size }. */
export function readRelease(text) {
  const [, , version] = /^version:[ \t]*(['"]?)(\d+\.\d+\.\d+)\1[ \t]*$/m.exec(text) ?? [];
  if (!version) throw new Error('latest-mac.yml has no stable release version.');
  const [, name, rest] = /- url: *(\S+\.dmg)\r?\n((?: {4}.*\r?\n?)+)/.exec(text) ?? [];
  const [, sha512] = /sha512: *(\S+)/.exec(rest) ?? [];
  const [, size] = /size: *(\d+)/.exec(rest) ?? [];
  if (!sha512 || !size) throw new Error('latest-mac.yml names no disk image.');
  return { version, name, sha512, size: Number(size) };
}

/** Keep both moves on the same disk. No pre-existing path beside the app belongs to this update. */
export const makeStage = (app) => mkdtemp(join(dirname(app), '.detective-update-'));

/**
 * Waits until the app has ended, and puts the new one in its place. If that fails, the old one comes back.
 * Arguments are the process number, the app, this update's private directory and "open" to start again.
 */
export const SWAP = `
while kill -0 "$1" 2>/dev/null; do sleep 0.2; done
fresh="$3/new.app"
old="$3/old.app"
if [ -d "$fresh" ] && [ ! -e "$old" ] && [ ! -L "$old" ] && mv "$2" "$old"; then
  if mv "$fresh" "$2"; then rm -rf "$old"; else mv "$old" "$2"; fi
fi
rmdir "$3" 2>/dev/null || :
if [ "$4" = open ]; then open "$2"; fi`;

export class MacUpdate {
  #release = null;
  #stage = null;

  constructor({ releases, log }) {
    this.releases = releases;
    this.log = log;
    this.app = resolve(process.execPath, '..', '..', '..');
  }

  async find() {
    const { app, net } = await import('electron');
    this.fetch = net.fetch;
    this.folder = join(app.getPath('userData'), 'updates');
    const answer = await this.fetch(`${this.releases}/latest/download/latest-mac.yml`, { cache: 'no-store', signal: AbortSignal.timeout(20000) });
    if (answer.status === 404) return null; // there is no release yet
    if (!answer.ok) throw new Error(`${new URL(this.releases).host}: ${answer.status}`);
    const release = readRelease(await answer.text());
    this.#release = isNewer(release.version, app.getVersion()) ? release : null;
    return this.#release;
  }

  async download(progress) {
    const { version, name, sha512, size } = this.#release;
    await rm(this.folder, { recursive: true, force: true });
    await mkdir(this.folder, { recursive: true });
    const image = join(this.folder, `DetectiveEvangelion-${version}.dmg`);
    const answer = await this.fetch(`${this.releases}/download/v${version}/${name}`, { cache: 'no-store' });
    if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
    const hash = createHash('sha512');
    let have = 0;
    const count = new Transform({
      transform(piece, _, done) {
        hash.update(piece);
        have += piece.length;
        progress(Math.min(have / size, 0.999));
        done(null, piece);
      },
    });
    await pipeline(answer.body, count, createWriteStream(`${image}.part`));
    if (have !== size || hash.digest('base64') !== sha512) throw new Error('The download is damaged.');
    await rename(`${image}.part`, image);
    progress(1);
    if (await this.#mayReplace()) {
      try {
        this.#stage = await makeStage(this.app);
        await this.#unpack(image, version, join(this.#stage, 'new.app'));
        await rm(this.folder, { recursive: true, force: true });
        return true;
      } catch (error) {
        this.log.error(error);
        if (this.#stage) await rm(this.#stage, { recursive: true, force: true }).catch((e) => this.log.warn(e));
        this.#stage = null;
      }
    }
    await run('/usr/bin/open', [image]);
    return false;
  }

  /** Not from the disk image itself, nor where macOS has started it from a place of its own, as it does with new downloads. */
  async #mayReplace() {
    if (!this.app.endsWith('.app') || this.app.includes('/AppTranslocation/')) return false;
    return access(dirname(this.app), constants.W_OK).then(() => true, () => false);
  }

  async #unpack(image, version, fresh) {
    const place = mkdtempSync(join(tmpdir(), 'detective-'));
    await run('/usr/bin/hdiutil', ['attach', image, '-nobrowse', '-readonly', '-noautoopen', '-mountpoint', place]);
    try {
      await run('/usr/bin/ditto', [join(place, 'Detective Evangelion.app'), fresh]);
    } finally {
      await run('/usr/bin/hdiutil', ['detach', place, '-force']).catch((error) => this.log.warn(error));
      rmSync(place, { recursive: true, force: true });
    }
    await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', fresh]);
    const { stdout } = await run('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', join(fresh, 'Contents', 'Info.plist')]);
    if (stdout.trim() !== version) throw new Error(`The disk image holds version ${stdout.trim()}.`);
  }

  install({ restart }) {
    if (!this.#stage) return;
    spawn('/bin/sh', ['-c', SWAP, 'swap', String(process.pid), this.app, this.#stage, restart ? 'open' : ''], { detached: true, stdio: 'ignore' }).unref();
    this.#stage = null;
  }
}
