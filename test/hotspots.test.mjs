// The buttons over the drawn windows: what a finger or a pen picks that slides from one to the other. The page here has just
// as much as they need.
// Run with: node --test test/
import assert from 'node:assert/strict';
import test from 'node:test';

class Element extends EventTarget {
  children = [];
  style = { setProperty() {} };
  classList = { add() {} };
  textContent = '';
  clientWidth = 640;
  clientHeight = 480;

  append(...nodes) { this.children.push(...nodes.filter((node) => node instanceof Element)); }

  insertBefore(node, next) { this.children.splice(next ? this.children.indexOf(next) : this.children.length, 0, node); }

  contains(node) { return node === this || this.children.some((child) => child.contains(node)); }

  setAttribute(name, value) { this[name] = value; }

  getAttribute(name) { return this[name] ?? null; }

  removeAttribute() {}

  releasePointerCapture() {}

  remove() {}

  focus() {}
}

globalThis.document = { createElement: () => new Element(), activeElement: null };
globalThis.matchMedia = () => ({ matches: true, addEventListener() {} });
globalThis.ResizeObserver = class { observe() {} };
const page = new EventTarget();
globalThis.addEventListener = page.addEventListener.bind(page);
const { Hotspots } = await import('../web/windows/hotspots.mjs');

const BESIDE = new Element();

/** Two groups: a list with `a` and `b`, and the way back. `slide` goes from one node to another, and gives what it picks. */
function makePage() {
  const picture = new Element();
  const picked = [];
  const show = (...ids) => {
    const group = new Hotspots(picture, { onpick: (id) => picked.push(id) });
    group.show(ids.map((id, i) => ({ id, label: id, box: [0, i * 50, 100, i * 50 + 40] })));
    return picture.children.at(-1).children;
  };
  const [[a, b], [back]] = [show('a', 'b'), show('back')];
  const send = (type, node, more) => {
    const event = () => Object.assign(new Event(type), { pointerId: 1, isPrimary: true, ...more });
    page.dispatchEvent(event()); // the window hears of it first
    node.dispatchEvent(event());
  };
  const slide = (from, to, pointerType = 'pen') => {
    send('pointerdown', from, { pointerType });
    send('pointerup', to, { pointerType });
    return picked.splice(0);
  };
  return { a, b, back, slide, send, picked };
}

test('a finger or a pen that slides along a list picks where it lifts, and the mouse does not', () => {
  const { a, b, slide } = makePage();
  assert.deepEqual(slide(a, b, 'touch'), ['b']);
  assert.deepEqual(slide(b, a), ['a']);
  assert.deepEqual(slide(a, a), []); // the browser makes a click of it
  assert.deepEqual(slide(a, b, 'mouse'), []);
});

test('what came down beside the list picks nothing in it, also after a finger that has left it', () => {
  const { a, b, back, slide } = makePage();
  for (const [from, type] of [[BESIDE, 'pen'], [back, 'pen'], [back, 'touch']]) {
    assert.deepEqual(slide(from, b, type), []);
    assert.deepEqual(slide(a, BESIDE, type), []);
    assert.deepEqual(slide(from, b, type), []);
  }
  assert.deepEqual(slide(a, b), ['b']);
});

test('a second finger beside the list changes nothing for the first', () => {
  const { a, b, send, picked } = makePage();
  send('pointerdown', a, { pointerType: 'touch' });
  send('pointerdown', BESIDE, { pointerType: 'touch', pointerId: 2, isPrimary: false });
  send('pointerup', b, { pointerType: 'touch' });
  assert.deepEqual(picked, ['b']);
});

test('a second finger from beside the list picks nothing while the first holds a line, and takes nothing from it', () => {
  const { a, b, send, picked } = makePage();
  const second = { pointerType: 'touch', pointerId: 2, isPrimary: false };
  send('pointerdown', a, { pointerType: 'touch' });
  send('pointerdown', BESIDE, second);
  send('pointerup', b, second);
  assert.deepEqual(picked, []);
  send('pointerup', b, { pointerType: 'touch' });
  assert.deepEqual(picked, ['b']);
});
