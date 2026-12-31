import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { withoutComments } from '../code/masked-source.js';
import { casesOf } from './results.js';
import { matcherOf } from './scope.js';

const KINDS = ['functional', 'security', 'property'];
const Status = Object.freeze({ COVERED: 'covered', PARTIAL: 'partial', GAP: 'gap', NOT_APPLICABLE: 'n/a' });
const REQUIRED = ['id', 'title', 'claim', 'enforcement'];
const NAMED_CODE = /\b([A-Z]\w*)\.([a-zA-Z_]\w*)\b/g;
const SKIPPED = /\b(?:it|test|describe)\.(?:skip|todo|fixme)\b|\bx(?:it|test|describe)\s*\(|@(?:Disabled|Ignore)\b|@(?:pytest\.mark|unittest)\.skip|\bt\.Skip/;
const LINES_ABOVE = 3;
const LINES_BELOW = 1;

/** Whether each promise still stands on code and on tests that exist, and that passed when results are given. */
export function checkPromises({ root, all, index, declared }, entries, results) {
  const sources = declared.map((file) => readFileSync(join(root, file), 'utf8'));
  const ids = new Map();
  entries.forEach(({ id } = {}) => ids.set(id, (ids.get(id) ?? 0) + 1));

  return entries.map((entry) => {
    const { id, title, checks, gaps, scope, enforcement } = entry ?? {};
    const missing = REQUIRED.filter((field) => String(entry?.[field] ?? '').trim() === '');
    const problems = [
      ...missing.map((field) => `'${field}' is empty`),
      ...(ids.get(id) > 1 ? [`the id is used ${ids.get(id)} times`] : []),
      ...checkScope(all, scope),
      ...checkNames(index, String(enforcement ?? ''), sources),
      ...KINDS.flatMap((kind) => checkKind(root, kind, checks?.[kind], gaps, results)),
      ...Object.keys(checks ?? {}).filter((kind) => !KINDS.includes(kind)).map((kind) => `'${kind}' is none of ${KINDS.join(', ')}`),
      ...checkAge(root, all, scope, results),
    ];

    return { id: id ?? 'an entry without an id', title, problems, statuses: KINDS.map((kind) => `${kind}: ${checks?.[kind]?.status ?? 'missing'}`), gaps: Array.isArray(gaps) ? gaps : [] };
  });
}

function checkScope(all, scope) {
  if (!Array.isArray(scope) || scope.length === 0)
    return ["'scope' names no folder, so no feature will ever find this promise"];

  return scope.filter((pattern) => !all.some(matcherOf(pattern))).map((pattern) => `scope ${pattern} matches no file`);
}

/** `PaymentManager.pay` in the text has to be in the code. After a rename the promise points at nothing. */
function checkNames(index, enforcement, sources) {
  return [...new Map([...enforcement.matchAll(NAMED_CODE)].map((match) => [match[0], match])).values()].filter(([, type, member]) => {
    if (isDeclared(sources, type, member))
      return false;

    const types = index.typesNamed(type);

    return types.length === 0 || !types.some((known) => index.lineage(known).concat(index.descendants(known)).some(({ methods, fields }) => methods.has(member) || fields.has(member)) || known.isContract);
  }).map(([name, type]) => (index.typesNamed(type).length === 0 ? `enforcement names ${name}, and ${type} is not in the code` : `enforcement names ${name}, and ${type} has no such method`));
}

/** By name only: the links do not read contracts. The type and the function stand in one file. */
function isDeclared(sources, type, member) {
  const owner = new RegExp(`\\b(?:contract|library|interface|module|mod|struct|impl|trait)\\s+(?:abstract\\s+)?(?:\\w+::)*${type}\\b`);
  const method = new RegExp(`\\b(?:function|fn|fun|def|modifier)\\s+${member}\\b`);

  return sources.some((source) => owner.test(source) && method.test(source));
}

function checkKind(root, kind, check, gaps, results) {
  const status = check?.status;
  const evidence = check?.evidence ?? [];

  if (!Object.values(Status).includes(status))
    return [`${kind} has no status; write ${Object.values(Status).join(', ')}`];

  if (!Array.isArray(evidence))
    return [`the evidence of ${kind} has to be a list`];

  const problems = evidence.map((address) => checkEvidence(root, String(address), results)).filter(Boolean).map((problem) => `${kind}: ${problem}`);

  if ([Status.COVERED, Status.PARTIAL].includes(status) && evidence.length === 0)
    problems.push(`${kind} is '${status}' without a test`);

  if (status === Status.PARTIAL && !(gaps?.length > 0))
    problems.push(`${kind} is 'partial', and 'gaps' does not say what is missing`);

  if (status === Status.NOT_APPLICABLE && String(check.reason ?? '').trim() === '')
    problems.push(`${kind} is 'n/a' without a 'reason'`);

  return problems;
}

/** `test/payment.test.ts#blocked seller cannot receive %s payment`, exactly as in the source. */
function checkEvidence(root, address, results) {
  const at = address.indexOf('#');
  const [file, title] = at < 0 ? [address, ''] : [address.slice(0, at), address.slice(at + 1).trim()];
  const path = resolve(root, file);

  if (!title)
    return `${address} names no test; write file#test name`;

  if (!path.startsWith(root + sep) || !existsSync(path))
    return `there is no file ${file}`;

  const lines = withoutComments(file, readFileSync(path, 'utf8')).split('\n');
  const line = lines.findIndex((text) => isNamed(text, title));

  if (line < 0)
    return `${file} has no test '${title}'`;

  if (SKIPPED.test(lines.slice(Math.max(0, line - LINES_ABOVE), line + LINES_BELOW + 1).filter((text, position, near) => position >= startOfTest(near, title)).join('\n')))
    return `'${title}' is switched off`;

  return results ? checkRun(results, file, title) : null;
}

function isNamed(text, title) {
  const at = text.indexOf(title);

  return at >= 0 && !/[\p{L}\p{N}_]/u.test(text[at - 1] ?? '') && !/[\p{L}\p{N}_]/u.test(text[at + title.length] ?? '');
}

/** Marks above the name belong to it only up to the end of the test before it. */
function startOfTest(lines, title) {
  const at = lines.findIndex((text) => isNamed(text, title));
  const end = lines.slice(0, at).findLastIndex((text) => /^\s*(?:\}|\}\);?|)\s*$/.test(text));

  return end + 1;
}

function checkRun(results, file, title) {
  const cases = casesOf(results, file, title);
  const failed = cases.filter(({ outcome }) => outcome === 'failed').length;
  const skipped = cases.filter(({ outcome }) => outcome === 'skipped').length;

  if (cases.length === 0)
    return `'${title}' did not run`;

  if (failed > 0)
    return `'${title}' FAILED${cases.length > 1 ? ` in ${failed} of ${cases.length} cases` : ''}: the promise is broken, or the test is`;

  return skipped > 0 ? `'${title}' was skipped${cases.length > 1 ? ` in ${skipped} of ${cases.length} cases` : ''}` : null;
}

/** A result from yesterday says nothing about the code of today. */
function checkAge(root, all, scope, results) {
  if (!results || !Array.isArray(scope))
    return [];

  const matchers = scope.map(matcherOf);
  const newer = all.find((file) => matchers.some((matches) => matches(file)) && statSync(join(root, file)).mtimeMs > results.writtenAt);

  return newer ? [`${newer} changed after the tests ran`] : [];
}
