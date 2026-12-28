// Passages that the writers of the game commented out, or that no way leads to: put together from the disc's own scripts,
// word for word, so that EXTRA can play them. Nothing is added but what a passage needs to begin on its own. The page asks
// for them by names of their own, `adv/cut/...`, and their English has files like that of any other script.

/**
 * By name, the lines that a passage is made of, in their order: `[script, from, to]`, both counted from 1 and included.
 * A plain string is a line of ours.
 */
const PASSAGES = {
  // Chapter 1. Misato explains the third thing that Shinji gets: "not used, so cut it"
  'adv/cut/gun': [['adv/01/02/01', 18, 18], ['adv/01/02/01', 414, 414], ['adv/01/02/01', 421, 438]],
  // Kensuke sends Shinji for a map, and the shop has none left
  'adv/cut/map': [
    ['adv/01/01/03', 2, 3], ['adv/01/01/03', 360, 371], '<chr allhide>', '<move>',
    ['adv/01/01/06', 2, 4], ['adv/01/01/06', 59, 60],
  ],
  // Chapter 2. "Deleted": Shinji's apology in the hospital
  'adv/cut/sorry': [['adv/05/02/01', 2, 4], ['adv/05/02/01', 7, 12], ['adv/05/02/01', 16, 41]],
  // Toji and Kensuke in the cockpit, before it became the cutscenes 202 and 203
  'adv/cut/plug': [['adv/05/14', 8, 139]],
  // Chapter 3. The last throw misses. In the game that is the end, so nobody comes here
  'adv/cut/miss': [['adv/06/07', 29, 48]],
  // Chapter 4. The tooth of Unit-03, with the words for the game of pulling it
  'adv/cut/tooth': [['adv/07/08', 1, 161]],
  // Chapter 5. Two talks at a time when the way there is shut
  'adv/cut/deputy': [['adv/15/01/01', 3, 5], '<place off>', ['adv/15/01/01', 92, 132]],
  'adv/cut/ward': [
    ['adv/15/01/05', 2, 5], ['adv/15/01/05', 56, 66], '<chr allhide>', '<move>',
    ['adv/15/01/06', 46, 46], ['adv/15/01/06', 62, 63], ['adv/15/01/06', 72, 74],
  ],
  // Single lines from all over the game, some with the picture and the face that their notes ask for
  'adv/cut/lines': [
    ['adv/01/02/08', 48, 49], '<move>',
    ['adv/01/03', 359, 361], '<chr allhide>', '<move>',
    ['adv/01/06', 326, 327], '<move>',
    ['adv/05/01', 115, 116], ['adv/05/01', 118, 119], '<chr allhide>', '<move>',
    '<bg n=0>',
    ['adv/05/13', 202, 207], ['adv/05/13', 259, 260], ['adv/05/13', 273, 274], '<chr allhide>', '<move>',
    ['adv/05/15', 34, 35], '<move>',
    ['adv/07/01', 132, 133], ['adv/07/01', 153, 154], '<move>',
    ['adv/16/01/01', 47, 48],
  ],
  // A try of the camera for the opening. Nothing ever raised its curtain
  'btl/900/start': ['<fade in time=30>', ['btl/100/start', 1, 63]],
};

export const CUT_SCRIPTS = Object.keys(PASSAGES);

/** What stands behind `//` is a line of the script if it begins like one. All else are notes. */
const LINE = /^\s*(?:<\w|「|[^\s：:<「]+[：:\t ]*<[mv] )/;

function revive(line) {
  const [, space, commented] = /^(\s*)\/\/(.*)$/.exec(line) ?? [];
  if (commented !== undefined) return LINE.test(commented) ? space + commented : line;
  return /^\s*(?:\/\*|\*\/|-{5})/.test(line) ? '' : line;
}

/** The text of one of `CUT_SCRIPTS`, or null. `read` gives the scripts of the disc. */
export function readCutScript(name, read) {
  if (!Object.hasOwn(PASSAGES, name)) return null;
  return PASSAGES[name].flatMap((part) => {
    if (typeof part === 'string') return part;
    const [script, from, to] = part;
    return read(script).split(/\r?\n/).slice(from - 1, to).map(revive);
  }).join('\n');
}
