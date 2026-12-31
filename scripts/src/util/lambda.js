import { closingIndex } from './expression.js';

const HEAD_LENGTH = 200;
const BRACE_PARAMETERS = /^\{\s*\(?([\w$]+(?:\s*:\s*[\w.<>?]+)?(?:\s*,\s*[\w$]+(?:\s*:\s*[\w.<>?]+)?)*)\)?\s*->/;
const ARROW_PARAMETERS = /^\(\s*(?:async\s+)?\(?\s*([\w$]+(?:\s*,\s*[\w$]+)*)\s*\)?\s*(?:->|=>)/;
const IMPLICIT = ['it'];

/** Names of the parameters of the lambda passed to a call, read from the text after the callee. */
export function lambdaParameters(rest) {
  const text = rest.trimStart();

  if (text.startsWith('{'))
    return braceParameters(text);

  if (!text.startsWith('('))
    return [];

  const arrow = ARROW_PARAMETERS.exec(text.slice(0, HEAD_LENGTH));

  if (arrow)
    return names(arrow[1]);

  if (!text.endsWith('}'))
    return [];

  const end = closingIndex(text, 0);
  const trailing = end < 0 ? '' : text.slice(end).trimStart();

  return trailing.startsWith('{') ? braceParameters(trailing) : [];
}

function braceParameters(text) {
  const declared = BRACE_PARAMETERS.exec(text.slice(0, HEAD_LENGTH));

  return declared ? names(declared[1]) : IMPLICIT;
}

function names(list) {
  return list.split(',').map((name) => name.split(':')[0].trim());
}
