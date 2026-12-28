// Reads a script from top to bottom without following jumps or conditions, and
// gives each command and message to the caller.

import { splitCommand } from '../engine/arguments.mjs';
import { Evaluator } from '../engine/expression.mjs';
import { isSingleByte, skipBlank } from '../engine/source.mjs';
import { Variables } from '../engine/variables.mjs';

export function walk(text, { command = () => {}, message = () => {} }) {
  const evaluator = new Evaluator(new Variables());
  let depth = 0;
  let body = '';
  let id = 0;
  let pos = 0;
  for (;;) {
    pos = skipBlank(text, pos);
    const ch = text[pos];
    if (ch === undefined) break;
    if (ch === '<') {
      const { words, end } = splitCommand(text, pos + 1);
      if (words[0] === 'm') id = Number(words[1]);
      command(words, pos);
      pos = end;
    } else if (ch === '[') {
      pos = text.indexOf(']', pos) + 1;
      if (!pos) throw new Error('a label is never closed');
    } else if (depth === 0 && isSingleByte(ch)) {
      if (/^if\b/.test(text.slice(pos, pos + 3))) pos = evaluator.run(text, pos + 2);
      else if (/^[fns]\[/.test(text.slice(pos, pos + 2))) pos = statementEnd(text, pos);
      else pos += 1;
    } else {
      if (ch === '「') depth += 1;
      if (ch === '」' && depth > 0) depth -= 1;
      if (depth > 0 || ch === '」') body += ch;
      if (ch === '」' && depth === 0) {
        message({ id, text: body.slice(1, -1), pos });
        body = '';
        id = 0;
      }
      pos += 1;
    }
  }
  if (depth) throw new Error('a message is never closed');
}

function statementEnd(text, pos) {
  while (pos < text.length && !'\n<}'.includes(text[pos])) pos += 1;
  return pos;
}
