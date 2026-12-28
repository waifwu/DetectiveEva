// Reading helpers for the game's script text. Comments, blanks, blocks and
// labels follow the rules in the original program (0x2b3520, 0x2b3670, 0x2b5d60).

/** True for characters the game stored in one byte. Only these can start a statement. */
export const isSingleByte = (ch) => ch < '\u0080' || (ch >= '\uff61' && ch <= '\uff9f');

/** Length in the game's own text encoding: one byte for ASCII, two for the rest. */
export const byteLength = (text) => {
  let n = 0;
  for (const ch of text) n += isSingleByte(ch) ? 1 : 2;
  return n;
};

/** Cuts text to the number of bytes the game's fixed-size buffers held. */
export const clip = (text, bytes) => {
  let n = 0;
  let out = '';
  for (const ch of text) {
    n += isSingleByte(ch) ? 1 : 2;
    if (n > bytes) break;
    out += ch;
  }
  return out;
};

/**
 * Skips blanks and comments. A line end is not a blank, but a `//` comment
 * takes its line end with it.
 */
export function skipBlank(text, pos) {
  for (;;) {
    const ch = text[pos];
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      pos += 1;
    } else if (ch === '/' && text[pos + 1] === '/') {
      const end = text.indexOf('\n', pos + 2);
      if (end < 0) return text.length;
      pos = end + 1;
    } else if (ch === '/' && text[pos + 1] === '*') {
      const end = text.indexOf('*/', pos + 2);
      if (end < 0) return text.length;
      pos = end + 2;
    } else {
      return pos;
    }
  }
}

/** Position just after the bracket that closes the first `open` found, or -1. */
export function skipBlock(text, pos, open, close) {
  let depth = 0;
  for (;;) {
    pos = skipBlank(text, pos);
    const ch = text[pos];
    if (ch === undefined) return depth === 0 ? pos : -1;
    if (ch === open) {
      depth += 1;
    } else if (ch === close) {
      depth -= 1;
      if (depth === 0) return pos + 1;
    }
    pos += 1;
  }
}

/** The text of a message from its first letter on, and where the story goes on behind its 」. */
export function readMessage(text, from) {
  let ja = '';
  let depth = 1;
  for (let pos = from; ;) {
    pos = skipBlank(text, pos);
    const ch = text[pos];
    if (ch === undefined) return { ja, end: text.length };
    pos += 1;
    if (ch === '「') depth += 1;
    if (ch === '」') depth -= 1;
    if (!depth) return { ja, end: pos };
    if (ch !== '\n') ja += ch;
  }
}

/** One script file, with its labels indexed. The first label of a name wins. */
export class Script {
  constructor(name, text) {
    this.name = name;
    this.text = text;
    this.labels = new Map();
    for (let pos = 0; ;) {
      pos = skipBlank(text, pos);
      if (pos >= text.length) break;
      if (text[pos] === '[') {
        const end = text.indexOf(']', pos);
        if (end < 0) break;
        const label = text.slice(pos + 1, end);
        if (!this.labels.has(label)) this.labels.set(label, end + 1);
      }
      pos += 1;
    }
  }

  /** Position after `[label]`, or -1. */
  find(label) {
    return this.labels.get(label) ?? -1;
  }
}
