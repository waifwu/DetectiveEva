// Evidence names and descriptions, kept in the script `item01`:
// `[n4]name</>`, `[e4]short</>`, `[d4]<p 4>line/line</>`. `/` starts a new line. The English version has its texts in
// quotation marks: `[n4]"name"</>`.

import { Arguments, splitCommand } from './arguments.mjs';
import { Evaluator } from './expression.mjs';
import { isSingleByte, skipBlank } from './source.mjs';

function read(script, label, variables) {
  let pos = script.find(label);
  if (pos < 0) return null;
  const { text } = script;
  const evaluator = new Evaluator(variables);
  const lines = [''];
  let picture = 0;
  for (;;) {
    pos = skipBlank(text, pos);
    const ch = text[pos];
    if (ch === undefined) break;
    if (ch === '<') {
      const { words: [name, ...rest], end } = splitCommand(text, pos + 1);
      if (name === '/') break;
      if (name === 'p') picture = new Arguments(rest, variables).nextInteger() ?? 0;
      pos = end;
    } else if (ch === '/') {
      lines.push('');
      pos += 1;
    } else if (ch === '"') {
      const end = text.indexOf('"', pos + 1);
      const [first, ...rest] = text.slice(pos + 1, end).split('/');
      lines[lines.length - 1] += first;
      lines.push(...rest);
      pos = end + 1;
    } else if (ch === '\n') {
      pos += 1;
    } else if (isSingleByte(ch)) {
      const end = evaluator.run(text, pos);
      pos = end === pos ? end + 1 : end;
    } else {
      lines[lines.length - 1] += ch;
      pos += 1;
    }
  }
  return { lines, picture };
}

/** What the evidence list shows for item `id` with the flags as they are now. */
export function describeItem(script, id, variables) {
  const name = read(script, `n${id}`, variables);
  const detail = read(script, `d${id}`, variables);
  return {
    id,
    name: name?.lines.join('') ?? '',
    lines: detail?.lines ?? [],
    picture: detail?.picture ?? 0,
  };
}
