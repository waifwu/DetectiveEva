// Small things kept in this browser, for example settings. It may refuse to keep anything.

export const PREFIX = 'detective-evangelion';

/** What is stored, over the defaults. A value of the wrong kind is left out. */
export function read(name, defaults) {
  const fits = ([key, value]) =>
    Object.hasOwn(defaults, key) && (Array.isArray(defaults[key]) ? Array.isArray(value) : Number.isFinite(value));
  try {
    const stored = JSON.parse(localStorage.getItem(`${PREFIX}.${name}`)) ?? {};
    return { ...defaults, ...Object.fromEntries(Object.entries(stored).filter(fits)) };
  } catch {
    return { ...defaults };
  }
}

export function write(name, value) {
  try {
    localStorage.setItem(`${PREFIX}.${name}`, JSON.stringify(value));
  } catch {
    // It then lasts until the page is closed.
  }
}
