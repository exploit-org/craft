import { closingIndex, splitArguments } from './expression.js';

const VARIADIC = /^(?:vararg\b|\*|\.\.\.)|\.\.\./;
const RECEIVERS = new Set(['self', 'cls']);

/** Reads the accepted argument count from the declaration text after its name. */
export function declaredArity(textAfterName) {
  const open = textAfterName.indexOf('(');
  const end = open < 0 ? -1 : closingIndex(textAfterName, open);

  if (end < 0)
    return { min: 0, max: Infinity, bodyText: textAfterName };

  const parameters = splitArguments(textAfterName.slice(open + 1, end - 1))
    .filter((parameter) => !RECEIVERS.has(parameter));
  const variadic = parameters.some((parameter) => VARIADIC.test(parameter));
  const optional = parameters.filter(isOptional).length;

  return {
    min: variadic ? 0 : parameters.length - optional,
    max: variadic ? Infinity : parameters.length,
    bodyText: textAfterName.slice(end),
  };
}

/** Counts the arguments of a call from the text after its callee. */
export function passedArity(textAfterCallee) {
  const open = /^\s*(?:<[^(]*>)?\s*\(/.exec(textAfterCallee);

  if (!open)
    return textAfterCallee.trim() === '' ? null : 1;

  const start = open[0].length - 1;
  const end = closingIndex(textAfterCallee, start);

  if (end < 0)
    return null;

  const count = splitArguments(textAfterCallee.slice(start + 1, end - 1)).length;
  const trailingLambda = textAfterCallee.slice(end).trim().startsWith('{');

  return trailingLambda ? count + 1 : count;
}

export function accepts(arity, passed) {
  if (passed === null)
    return true;

  return passed >= arity.min && passed <= arity.max;
}

function isOptional(parameter) {
  return /[^=!<>]=(?![=>])/.test(parameter) || /^[\w$]+\?\s*:/.test(parameter);
}
