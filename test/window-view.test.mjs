// What the windows ask of the graphics card, without one.
import assert from 'node:assert/strict';
import test from 'node:test';

import { WindowView } from '../web/three/window-view.mjs';

/** A graphics card that does nothing. `softened` gets how strongly it was asked to blur, once for each picture. */
function makeCard(softened) {
  const does = { getProgramParameter: () => true, isContextLost: () => false, uniform1f: (_, level) => softened.push(level) };
  return new Proxy(does, { get: (gl, name) => gl[name] ?? (/^[A-Z]/.test(name) ? 0 : () => ({})) });
}

function usePage(t) {
  const names = {
    document: { createElement: () => ({ getContext: () => ({}) }) },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    devicePixelRatio: 1,
    Image: class { async decode() { throw new Error('no picture'); } },
    ResizeObserver: class {
      constructor(tell) { this.tell = tell; }
      observe() { this.tell([{ contentRect: { width: 640, height: 480 } }]); }
    },
  };
  Object.assign(globalThis, names);
  t.after(() => { for (const name of Object.keys(names)) delete globalThis[name]; });
}

/** A window with nothing but a black plate, `z` deep. */
const plateAt = (z) => ({
  visible: true, meshes: [], labels: [], areas: new Map(), pictures: [{ image: null }],
  picturePlace: () => ({ left: 0, top: 0, width: 10, height: 10, alpha: 1, z }),
});

test('what lies behind the pause of a fight comes back into focus slowly, also with nothing in front of it', (t) => {
  usePage(t);
  const softened = [];
  const view = new WindowView({ getContext: () => makeCard(softened), addEventListener() {}, width: 640, height: 480 });
  const [hud, pause] = [plateAt(0), plateAt(-50)];
  const soft = (level) => ({ level, z: -40 });
  view.draw([hud], soft(0));
  view.draw([hud, pause], soft(0.8));
  view.draw([hud], soft(0.5)); // the pause has closed
  view.draw([hud], soft(0.1));
  view.draw([hud], soft(0));
  view.draw([], soft(0.1));
  assert.deepEqual(softened, [0.8, 0.5, 0.1]);
});
