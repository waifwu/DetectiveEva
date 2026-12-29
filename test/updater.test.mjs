// The questions that the desktop app asks about updates. Electron isn't here, so the test stands in for it.

import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { test } from 'node:test';

const boxes = []; // each with `answer(number of the button)`
globalThis.standIn = {
  app: { isPackaged: true, name: 'The game', getPath: () => tmpdir(), getVersion: () => '1.0.0' },
  dialog: { showMessageBox: (box) => new Promise((done) => { boxes.push({ ...box, answer: (response) => done({ response }) }); }) },
  isNewer: () => true,
  MacUpdate: class {
    find = async () => ({ version: '1.0.1', size: 1 });
  },
};
const { platform } = process;
const instead = { electron: 'app, dialog', './mac-update.mjs': 'isNewer, MacUpdate' };
const hooks = registerHooks({
  resolve: (name, context, next) => (Object.hasOwn(instead, name)
    ? { url: `data:text/javascript,export const { ${instead[name]} } = globalThis.standIn`, shortCircuit: true } : next(name, context)),
});
const { Updater } = await import('../desktop/updater.mjs');
hooks.deregister();

const settle = () => new Promise((done) => { setImmediate(done); });

test('a question about an update that is still open is not asked again', async (t) => {
  Object.defineProperty(process, 'platform', { value: 'darwin' });
  t.after(() => Object.defineProperty(process, 'platform', { value: platform }));
  const words = { say: (...parts) => parts.join(' ') };
  const updater = new Updater({ releases: 'https://releases.example', words, window: () => null, onChange() {} });
  updater.log = { info() {}, warn() {}, error() {} };
  const look = async () => {
    await updater.check();
    await settle();
    return boxes.map(({ message }) => message);
  };
  assert.deepEqual(await look(), ['found 1.0.1']);
  assert.deepEqual(await look(), ['found 1.0.1'], 'six hours later nobody has answered');
  boxes[0].answer(1);
  await settle();
  assert.equal(updater.state, 'found');
  assert.deepEqual(await look(), ['found 1.0.1'], 'the player wants it later');
});
