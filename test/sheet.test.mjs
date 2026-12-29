// The canvas that is only drawn on when its picture has changed. Run with: node --test test/
import assert from 'node:assert/strict';
import test from 'node:test';

import { Sheet } from '../web/sheet.mjs';

/** A sheet over a context that counts what reaches it. */
function makeSheet() {
  const canvas = new EventTarget();
  const done = [];
  const context = {
    canvas,
    set globalAlpha(level) { done.push(`alpha ${level}`); },
    fillRect: (...at) => done.push(`rectangle ${at}`),
    drawImage: (image, x) => done.push(`${image.name} ${x}`),
  };
  const sheet = new Sheet(context);
  const picture = { name: 'picture' };
  /** Draws a picture and gives what reached the canvas. */
  const draw = ({ image = picture, x = 0, alpha = 1, ...options } = {}) => {
    done.length = 0;
    sheet.pen.fillRect(0, 0, 640, 480);
    sheet.pen.globalAlpha = alpha;
    if (image) sheet.pen.drawImage(image, x);
    sheet.show(options);
    return [...done];
  };
  return { canvas, draw };
}

test('a picture is drawn once, and again when something in it is different', () => {
  const { draw } = makeSheet();
  assert.deepEqual(draw(), ['rectangle 0,0,640,480', 'alpha 1', 'picture 0']);
  assert.deepEqual(draw(), []);
  assert.deepEqual(draw({ x: 3 }), ['rectangle 0,0,640,480', 'alpha 1', 'picture 3']);
  assert.deepEqual(draw({ x: 3 }), []);
  assert.equal(draw({ x: 3, alpha: 0.5 }).length, 3);
  assert.equal(draw({ x: 3, alpha: 0.5, image: null }).length, 2); // it has less in it
  assert.equal(draw({ x: 3, alpha: 0.5, image: { name: 'another' } }).length, 3);
});

test('a picture that comes late is drawn when it is there', () => {
  const { draw } = makeSheet();
  assert.equal(draw({ image: null }).length, 2);
  assert.equal(draw({ image: null }).length, 0);
  assert.equal(draw().length, 3);
});

test('what is on another canvas can change without the calls', () => {
  const { draw } = makeSheet();
  draw();
  assert.equal(draw({ isNew: true }).length, 3);
  assert.equal(draw().length, 0);
});

test('the picture comes back after the browser has lost it', () => {
  const { canvas, draw } = makeSheet();
  draw();
  canvas.dispatchEvent(new Event('contextrestored'));
  assert.equal(draw().length, 3);
  // Not every browser says so. A second later it is drawn all the same.
  const drawn = Array.from({ length: 120 }, () => draw().length).filter(Boolean);
  assert.equal(drawn.length, 2);
});
