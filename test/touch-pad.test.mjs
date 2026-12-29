// The buttons of a fight for fingers, pressed from a keyboard or a screen reader: that is a click without a pointer.
import assert from 'node:assert/strict';
import test from 'node:test';

import { TouchPad } from '../web/touch-pad.mjs';

const made = [];

/** An element that does nothing but keep its words, its class and its listeners. */
function element() {
  const names = new Set();
  const attributes = {};
  const node = Object.assign(new EventTarget(), {
    style: {}, dataset: {}, attributes, append() {}, replaceChildren() {}, setAttribute: (name, value) => { attributes[name] = value; },
    classList: { add: (name) => names.add(name), remove: (name) => names.delete(name), contains: (name) => names.has(name) },
  });
  made.push(node);
  return node;
}

test('a click on Grab takes the hammer up, and the next one lets go of it', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  globalThis.document = { getElementById: element, createElement: element };
  t.after(() => { delete globalThis.document; });
  const down = new Set();
  const pad = new TouchPad({ press: (code) => down.add(code), release: (code) => down.delete(code) });
  const grab = made.find(({ attributes }) => attributes.class === 'plate pad-grab');
  const click = () => {
    grab.dispatchEvent(Object.assign(new Event('click'), { detail: 0 }));
    pad.carry(true);
    assert.ok(down.has('KeyE'));
    t.mock.timers.tick(100);
    return [down.has('KeyE'), grab.classList.contains('down')];
  };
  assert.deepEqual(click(), [true, true]);
  assert.deepEqual(click(), [false, false]);
});
