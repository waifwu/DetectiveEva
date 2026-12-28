import { Evaluator } from './expression.mjs';
import { skipBlock } from './source.mjs';

/**
 * Splits a `<command ...>` body, starting after the `<`. Blanks, commas, `=`
 * and `)` all separate, so `n=5` is two words. A `(...)` stays whole (0x2b5b20).
 */
export function splitCommand(text, pos) {
  const words = [];
  let start = -1;
  for (;; pos += 1) {
    const ch = text[pos];
    const separates = ch === undefined || ch <= ' ' || ch === ',' || ch === '=' || ch === '>' || ch === ')';
    if (!separates) {
      if (start < 0) {
        if (ch === '(') {
          const end = skipBlock(text, pos, '(', ')');
          if (end >= 0) {
            words.push(text.slice(pos, end));
            pos = end - 1;
          }
        } else {
          start = pos;
        }
      }
      continue;
    }
    if (start >= 0) {
      words.push(text.slice(start, pos));
      start = -1;
    }
    if (ch === '>') return { words, end: pos + 1 };
    if (ch === undefined) return { words, end: pos };
  }
}

/** The command can't be done. The original drops it whole. */
export class BadArgument extends Error {}

const DECIMAL_LENGTH = 15;

/** Reads a command's words in order, the way the original handlers do. */
export class Arguments {
  /**
   * `strict`: an option with a bad value drops the command. In the original it costs only
   * its name (0x2b6ab0), and that is how cutscenes are read: see `options`.
   */
  constructor(words, variables, { strict = false } = {}) {
    this.words = words;
    this.variables = variables;
    this.strict = strict;
    this.at = 0;
  }

  get more() {
    return this.at < this.words.length;
  }

  /** Takes the next word if it is exactly `word`. */
  is(word) {
    if (this.words[this.at] !== word) return false;
    this.at += 1;
    return true;
  }

  /** `name=5` or `name=(n[3]+1)`. Undefined when the next word is not `name`. */
  integer(name) {
    return this.#named(name, () => this.nextInteger());
  }

  decimal(name) {
    return this.#named(name, () => this.nextDecimal());
  }

  text(name) {
    return this.#named(name, () => this.nextText());
  }

  /** Next word as a number. Undefined at the end. */
  nextInteger() {
    const word = this.words[this.at];
    if (word === undefined) return undefined;
    if (word[0] !== '(' && !/^-?\d*$/.test(word)) throw this.#bad();
    this.at += 1;
    return word[0] === '(' ? this.#evaluate(word).number : Number.parseInt(word, 10) | 0;
  }

  /** The same with a decimal point, but no `(...)` (0x2b6750). */
  nextDecimal() {
    const word = this.words[this.at];
    if (word === undefined) return undefined;
    if (word.length > DECIMAL_LENGTH || !/^-?[\d.]*$/.test(word)) throw this.#bad();
    this.at += 1;
    return Number.parseFloat(word) || 0;
  }

  /** So many decimals, or the command is dropped. */
  nextDecimals(count) {
    return Array.from({ length: count }, () => {
      const value = this.nextDecimal();
      if (value === undefined) throw this.#bad();
      return value;
    });
  }

  /** Next word as text. Undefined at the end. */
  nextText() {
    const word = this.words[this.at];
    if (word === undefined) return undefined;
    this.at += 1;
    return word[0] === '(' ? this.#evaluate(word).string : word;
  }

  /**
   * Reads `name=value` and bare words until none are left, or rejects the command. After a
   * bad value the options listed later are tried on that same word, so `p=off` is the word
   * `off` and `x= y=5` leaves x out.
   *
   * `readers` gives what follows each name: 'word' for nothing, 'integer', 'decimal', 'text',
   * or a number for that many decimals. They have to be in the order of the original's tests.
   */
  options(readers) {
    const found = {};
    const take = ([name, reader]) => {
      const value = this.#option(name, reader);
      if (value !== undefined) found[name] = value;
      return value !== undefined;
    };
    while (this.more) if (!Object.entries(readers).some(take)) throw this.#bad();
    return found;
  }

  /** Undefined for another name and, unless strict, for a bad value. */
  #option(name, reader) {
    if (reader === 'word') return this.is(name) || undefined;
    try {
      return typeof reader === 'number' ? this.#named(name, () => this.nextDecimals(reader)) : this[reader](name);
    } catch (error) {
      if (this.strict || !(error instanceof BadArgument)) throw error;
      return undefined;
    }
  }

  #named(name, read) {
    if (this.words[this.at] !== name) return undefined;
    this.at += 1;
    const value = read();
    if (value === undefined) throw this.#bad();
    return value;
  }

  #bad() {
    return new BadArgument(this.words.join(' '));
  }

  #evaluate(word) {
    const evaluator = new Evaluator(this.variables);
    evaluator.run(word, 0, true);
    return evaluator;
  }
}
