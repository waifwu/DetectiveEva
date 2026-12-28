// Statements and expressions: `n[0]=1`, `if f[3]==1 && n[2]>4 {`, `}else{`.
//
// This follows the original evaluator (0x2b4690) token by token, quirks
// included, because the scripts were tested against it:
//  - `&&` and `||` have the same strength, and a comparison after one of them
//    takes in the rest of the line: `a && b==1 || c` is `a && (b==1 || c)`;
//  - `else` only belongs to the `}` before it when both are on one line. On a
//    line of its own the word does nothing and its block runs.

import { skipBlank, skipBlock } from './source.mjs';

const END = 0;
const NUMBER = 1;
const STRING = 2;
const OPERATOR = 3;
const PUNCTUATION = 4;
const VARIABLE = 5;
const WORD = 6;

const STRENGTH = {
  '+': 3, '-': 3, '%': 3, '*': 4, '/': 4,
  '=': -1, '+=': -1, '-=': -1,
  '==': 2, '<': 2, '>': 2, '<=': 2, '>=': 2, '!=': 2,
  '||': 1, '&&': 1, '!': 9,
};
const PREFIX = new Set(['+', '-', '!']);
const TWO_LETTER = new Set(['!=', '>=', '<=', '==', '&&', '||', '-=', '+=']);
const ONE_LETTER = new Set(['!', '>', '<', '=', '%', '/', '*', '-', '+']);
const MARKS = '[](){};\n';

const isLetter = (ch) => (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_';
const isDigit = (ch) => ch >= '0' && ch <= '9';

function nextToken(text, from) {
  const start = skipBlank(text, from);
  const ch = text[start];
  if (ch === undefined) return { type: END, start, end: start };
  if ((ch === 'f' || ch === 'n' || ch === 's') && text[start + 1] === '[') {
    return { type: VARIABLE, value: ch, start, end: start + 2 };
  }
  if (isLetter(ch)) {
    let end = start + 1;
    while (end < text.length && (isLetter(text[end]) || isDigit(text[end]))) end += 1;
    const word = text.slice(start, end);
    const known = word === 'if' || word === 'else';
    return { type: known ? WORD : END, value: word, start, end };
  }
  if (isDigit(ch)) {
    let end = start + 1;
    while (end < text.length && isDigit(text[end])) end += 1;
    return { type: NUMBER, value: Number.parseInt(text.slice(start, end), 10) | 0, start, end };
  }
  if (MARKS.includes(ch)) return { type: PUNCTUATION, value: ch, start, end: start + 1 };
  if (ch === '"') {
    const close = text.indexOf('"', start + 1);
    const end = close < 0 ? text.length : close;
    return { type: STRING, value: text.slice(start + 1, end), start, end: end + 1 };
  }
  const pair = text.slice(start, start + 2);
  if (TWO_LETTER.has(pair)) return { type: OPERATOR, value: pair, start, end: start + 2 };
  if (ONE_LETTER.has(ch)) return { type: OPERATOR, value: ch, start, end: start + 1 };
  return { type: END, start, end: start };
}

const toInteger = (text) => Number.parseInt(text, 10) | 0;

export class Evaluator {
  constructor(variables) {
    this.variables = variables;
    /** How many `{` are open. Decides whether an `else` after `}` is skipped. */
    this.blocks = 0;
    this.text = '';
    this.pos = 0;
    this.stopped = false;
    this.result = null;
  }

  /**
   * Runs from `start` to the first thing that is not part of a statement and
   * returns that position.
   */
  run(text, start, bracketed = false) {
    this.text = text;
    this.pos = start;
    this.stopped = false;
    if (bracketed && (text[start] === '(' || text[start] === '[')) this.pos += 1;
    this.result = this.#parse(null, null);
    return this.pos;
  }

  get number() {
    return this.result ? this.#integer(this.result) : 0;
  }

  get string() {
    return this.result ? this.#string(this.result) : '';
  }

  #parse(left, operator) {
    let right = null;
    for (;;) {
      const token = nextToken(this.text, this.pos);
      this.pos = token.end;
      switch (token.type) {
        case OPERATOR: {
          const next = token.value;
          if (operator) {
            let after = null;
            if (!right) {
              if (PREFIX.has(next)) right = this.#parse(null, next);
            } else if (STRENGTH[operator] < STRENGTH[next] || STRENGTH[next] < 0) {
              right = this.#parse(right, next);
            } else {
              after = next;
            }
            left = this.#join(left, operator, right);
            operator = after;
            right = null;
          } else if (left || PREFIX.has(next)) {
            operator = next;
          } else {
            this.pos = token.start;
            return null;
          }
          break;
        }

        case NUMBER:
        case STRING:
        case VARIABLE: {
          if (this.#complete(left, operator, right)) return this.#stopAt(token, left, operator, right);
          let value;
          if (token.type === VARIABLE) {
            const index = new Evaluator(this.variables);
            this.pos = index.run(this.text, token.end - 1, true);
            value = { kind: token.value, index: index.number };
          } else {
            value = { kind: token.type === NUMBER ? 'number' : 'text', value: token.value };
          }
          if (left) {
            right = value;
          } else {
            left = operator ? this.#prefix(operator, value) : value;
            operator = null;
          }
          break;
        }

        case PUNCTUATION:
          switch (token.value) {
            case '}':
              this.#join(left, operator, right);
              left = null;
              operator = null;
              right = null;
              if (this.blocks > 0) {
                this.blocks -= 1;
                while (this.#elseFollows()) {
                  const end = skipBlock(this.text, this.pos, '{', '}');
                  if (end < 0) break;
                  this.pos = end;
                }
              }
              break;
            case '{':
              if (!left) {
                this.blocks += 1;
                return null;
              }
              this.pos = token.start;
              return this.#join(left, operator, right);
            case '\n':
              return this.#stopAt(token, left, operator, right);
            case '(':
            case '[': {
              if (this.#complete(left, operator, right)) return this.#stopAt(token, left, operator, right);
              const inner = this.#parse(null, null);
              if (left) {
                left = this.#join(left, operator, inner);
                operator = null;
              } else {
                left = inner;
              }
              right = null;
              break;
            }
            default: // `;`, `)` and `]` end the expression
              return this.#join(left, operator, right);
          }
          break;

        case WORD:
          if (this.#complete(left, operator, right)) return this.#stopAt(token, left, operator, right);
          if (token.value === 'if') {
            const condition = new Evaluator(this.variables);
            this.pos = skipBlank(this.text, condition.run(this.text, token.end));
            if (condition.number) {
              this.blocks += 1;
              this.pos += 1;
            } else {
              const end = skipBlock(this.text, this.pos, '{', '}');
              if (end >= 0) this.pos = end;
            }
            left = null;
            operator = null;
            right = null;
          }
          break;

        default:
          return this.#join(left, operator, right);
      }
    }
  }

  #complete(left, operator, right) {
    return this.stopped || (left && (!operator || right));
  }

  #stopAt(token, left, operator, right) {
    this.stopped = true;
    this.pos = token.start;
    return this.#join(left, operator, right);
  }

  #elseFollows() {
    const token = nextToken(this.text, this.pos);
    return token.type === WORD && token.value === 'else';
  }

  #integer(node) {
    switch (node.kind) {
      case 'number': return node.value;
      case 'text': return toInteger(node.value);
      case 'f': return node.index === -1 ? 0 : this.variables.flag(node.index);
      case 'n': return this.variables.number(node.index);
      default: return toInteger(this.variables.string(node.index));
    }
  }

  #string(node) {
    if (node.kind === 'text') return node.value;
    if (node.kind === 's') return this.variables.string(node.index);
    return String(this.#integer(node));
  }

  #assign(node, value) {
    if (node.kind === 'f') this.variables.setFlag(node.index, value);
    if (node.kind === 'n') this.variables.setNumber(node.index, value);
    return { kind: 'number', value: this.#integer(node) };
  }

  #prefix(operator, node) {
    if (node.kind === 'text' || node.kind === 's') return { kind: 'number', value: 0 };
    const value = this.#integer(node);
    if (operator === '!') return { kind: 'number', value: value ? 0 : 1 };
    if (operator === '-') return { kind: 'number', value: -value | 0 };
    return operator === '+' ? { kind: 'number', value } : null;
  }

  #join(left, operator, right) {
    if (!left || !operator || !right) return left;
    if (left.kind === 'text' || left.kind === 's') return this.#joinText(left, operator, right);
    const a = this.#integer(left);
    const b = this.#integer(right);
    const number = (value) => ({ kind: 'number', value: value | 0 });
    switch (operator) {
      case '+': return number(a + b);
      case '-': return number(a - b);
      case '%': return number(b ? a % b : a);
      case '*': return number(Math.imul(a, b));
      case '/': return number(b ? a / b : 0);
      case '=': return this.#assign(left, b);
      case '+=': return this.#assign(left, (a + b) | 0);
      case '-=': return this.#assign(left, (a - b) | 0);
      case '==': return number(a === b);
      case '!=': return number(a !== b);
      case '<': return number(a < b);
      case '>': return number(a > b);
      case '<=': return number(a <= b);
      case '>=': return number(a >= b);
      case '||': return number(a || b ? 1 : 0);
      case '&&': return number(a && b ? 1 : 0);
      default: return null;
    }
  }

  #joinText(left, operator, right) {
    const a = this.#string(left);
    const b = this.#string(right);
    switch (operator) {
      case '=':
      case '+=':
        if (left.kind === 's') {
          this.variables.setString(left.index, operator === '=' ? b : a + b);
        }
        return { kind: 'text', value: this.#string(left) };
      case '+': return { kind: 'text', value: a + b };
      case '==': return { kind: 'number', value: a === b ? 1 : 0 };
      case '!=': return { kind: 'number', value: a === b ? 0 : 1 };
      default: return { kind: 'number', value: 0 };
    }
  }
}
