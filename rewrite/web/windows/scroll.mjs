// The wheel and a finger move what a screen shows, as in every page. The log has its own, for it has a knob as well.

import { byId, placeOf, pointOf } from '../dom.mjs';

const TREMBLE = 8; // CSS pixels that a finger moves without scrolling
const WHEEL = { pixel: 1.25, line: 40 }; // pixels of the picture

/** Calls `pull(pixels)` with pixels of the picture, down if they are positive, until the function that comes back is called. */
export function listenToScroll(pull) {
  const listening = new AbortController();
  const screen = byId('screen');
  let drag = null; // `{ id, start, y, moves }`
  let wasDrag = false; // what follows as a click is none
  screen.style.touchAction = 'pinch-zoom'; // or the browser would scroll the page instead
  const on = (type, act) => screen.addEventListener(type, act, { capture: true, passive: false, signal: listening.signal });

  on('wheel', (event) => {
    if (event.ctrlKey) return; // zooms the page
    event.preventDefault();
    pull(-event.deltaY * (event.deltaMode ? WHEEL.line : WHEEL.pixel));
  });
  on('pointerdown', (event) => {
    wasDrag = false;
    if (!event.isPrimary || event.pointerType === 'mouse') return;
    drag = { id: event.pointerId, y: placeOf(event).y, start: pointOf(event), moves: false };
  });
  on('pointermove', (event) => {
    if (event.pointerId !== drag?.id) return;
    const { x, y: down } = pointOf(event);
    if (!drag.moves && Math.hypot(x - drag.start.x, down - drag.start.y) > TREMBLE) {
      drag.moves = true;
      screen.setPointerCapture(event.pointerId);
    }
    if (!drag.moves) return;
    event.stopPropagation(); // the cursor doesn't follow it
    const { y } = placeOf(event);
    pull(y - drag.y);
    drag.y = y;
  });
  const letGo = (event) => {
    if (event.pointerId !== drag?.id) return;
    wasDrag = drag.moves;
    if (wasDrag) event.stopPropagation();
    drag = null;
  };
  on('pointerup', letGo);
  on('pointercancel', letGo);
  on('click', (event) => {
    if (wasDrag && event.detail) event.stopPropagation(); // with the keys a click has no `detail`
  });
  return () => {
    listening.abort();
    screen.style.touchAction = '';
  };
}
