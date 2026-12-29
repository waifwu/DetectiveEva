// A phone shows the game lying, whichever way it is held. With the first tap it goes over the whole screen, and asks the
// browser to turn it. Where the screen stays upright all the same (an iPhone does neither, and a phone out of the full
// screen lets go of it), the page itself is turned a quarter to the right: see `.turned` in style.css. A place on the
// screen is another one in the game then, see `pointOf` in dom.mjs.
//
// Tablets are large enough upright, and the plain menus stay as they are.

const PHONE = 600; // CSS pixels: the shorter side of a phone's screen is less than that
const root = document.documentElement;
const coarse = matchMedia('(pointer: coarse)');
const upright = matchMedia('(orientation: portrait)');

let lies = false;

export const isPhone = () => coarse.matches && Math.min(screen.width, screen.height) < PHONE;

function turn() {
  const isTurned = lies && isPhone() && upright.matches;
  root.classList.toggle('phone', isPhone());
  root.classList.toggle('turned', isTurned);
  root.classList.toggle('lying', isTurned || !upright.matches);
}

/** Keeps the classes `phone`, `lying` and `turned` of the page in step with how the screen is held. */
export function followScreen() {
  for (const media of [coarse, upright]) media.addEventListener('change', turn);
  turn();
}

/** Whether a phone that is held upright shows the page turned. */
export function layDown(on) {
  lies = on;
  turn();
}

/**
 * The first tap takes a phone into the full screen, and every later one takes it back there after another app or the
 * browser's own way out, until the player turns it off. A finger that lifts is the first moment at which a browser allows it.
 */
export function fillWithTaps(fullScreen) {
  addEventListener('pointerup', ({ pointerType }) => {
    if (pointerType === 'touch' && lies && isPhone() && fullScreen.isWanted) fullScreen.set(true);
  }, { capture: true });
  document.addEventListener('fullscreenchange', () => {
    if (fullScreen.isOn && lies && isPhone()) screen.orientation?.lock?.('landscape').catch(() => {}); // or the page is turned
  });
}
