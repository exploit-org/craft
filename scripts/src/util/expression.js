const OPENING = new Map([['(', ')'], ['[', ']'], ['{', '}']]);
const QUOTES = new Set(['"', "'", '`']);
const NAME = /[\p{L}\p{N}_$@]/u;
const GENERICS = /^<[\p{L}\p{N}_$\s,.<>?*:&[\]]*>/u;
const PREFIX = /^(?:(?:new|await|return|throw)\s+|[&*(]*(?=[\p{L}_$]))/u;

/** Returns the index after the bracket that closes the one at `start`, or -1. */
export function closingIndex(text, start) {
  const stack = [];

  for (let i = start; i < text.length; i++) {
    const char = text[i];

    if (QUOTES.has(char)) {
      i = closingQuote(text, i);
      continue;
    }

    if (OPENING.has(char)) {
      stack.push(OPENING.get(char));
      continue;
    }

    if (char !== stack.at(-1))
      continue;

    stack.pop();

    if (stack.length === 0)
      return i + 1;
  }

  return -1;
}

/** Splits text on commas that are outside brackets and quotes. */
export function splitArguments(text) {
  const parts = [];
  let start = 0;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (QUOTES.has(char)) {
      i = closingQuote(text, i);
      continue;
    }

    const skipped = skipNested(text, i);

    if (skipped > i) {
      i = skipped - 1;
      continue;
    }

    if (char !== ',')
      continue;

    parts.push(text.slice(start, i).trim());
    start = i + 1;
  }

  parts.push(text.slice(start).trim());

  return parts.filter(Boolean);
}

/**
 * Parses a selector chain such as `this.store.load(id).name`.
 * Returns null for an expression that is not a plain chain.
 */
export function parseChain(source) {
  const text = withoutLiteral(source.trim().replace(PREFIX, ''));
  const steps = [];
  let i = 0;

  while (i < text.length) {
    const start = i;

    while (i < text.length && NAME.test(text[i]))
      i++;

    if (i === start)
      return null;

    const step = { name: text.slice(start, i), call: false, index: false };
    i = readSuffixes(text, i, step);
    steps.push(step);

    if (i >= text.length)
      break;

    const separator = /^\s*(?:!!)?\s*(?:\?\.|\.|::|->)\s*/.exec(text.slice(i));

    if (!separator)
      return null;

    i += separator[0].length;
  }

  return steps.length === 0 ? null : steps;
}

/** A string literal receiver is an ordinary `String` value. */
function withoutLiteral(text) {
  if (!QUOTES.has(text[0]))
    return text;

  return `String${text.slice(closingQuote(text, 0) + 1)}`;
}

function readSuffixes(text, start, step) {
  let i = start;

  while (i < text.length) {
    const generics = GENERICS.exec(text.slice(i));

    if (generics) {
      i += generics[0].length;
      continue;
    }

    const bracket = /^\s*([([{])/.exec(text.slice(i));

    if (!bracket)
      break;

    const end = closingIndex(text, i + bracket[0].length - 1);

    if (end < 0)
      break;

    if (bracket[1] === '[')
      step.index = true;
    else
      step.call = true;

    i = end;
  }

  return i;
}

function skipNested(text, index) {
  if (OPENING.has(text[index]))
    return Math.max(closingIndex(text, index), index + 1);

  const generics = text[index] === '<' ? GENERICS.exec(text.slice(index)) : null;

  return generics ? index + generics[0].length : index;
}

function closingQuote(text, start) {
  const quote = text[start];

  for (let i = start + 1; i < text.length; i++) {
    if (text[i] === '\\') {
      i++;
      continue;
    }

    if (text[i] === quote)
      return i;
  }

  return text.length;
}
