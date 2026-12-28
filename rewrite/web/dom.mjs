/** Makes an element: `el('button', { type: 'button', onclick }, 'Save')`. */
export function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === undefined || value === false) continue;
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else node.setAttribute(name, value === true ? '' : value);
  }
  node.append(...children.filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

export const byId = (id) => document.getElementById(id);

/** On a phone that is held upright the whole page is turned a quarter to the right, see phone.mjs. */
const isTurned = () => Boolean(document.documentElement?.classList.contains('turned'));

/** The place of the mouse or a finger in CSS pixels, as the page lies. Only the way from one to another counts. */
export const pointOf = ({ clientX, clientY }) => (isTurned() ? { x: clientY, y: -clientX } : { x: clientX, y: clientY });

/** The same in an element, from 0 at its left and upper edge to 1. */
export function placeIn(node, { clientX, clientY }) {
  const { left, top, width, height } = node.getBoundingClientRect();
  const [across, down] = [(clientX - left) / width, (clientY - top) / height];
  return isTurned() ? { x: down, y: 1 - across } : { x: across, y: down };
}

/** The same in pixels of the 640x480 picture. */
export function placeOf(event) {
  const { x, y } = placeIn(byId('screen'), event);
  return { x: x * 640, y: y * 480 };
}
