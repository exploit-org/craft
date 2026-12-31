import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { Failure } from '../failure.js';

const CASE = /<testcase\b((?:[^>"']|"[^"]*"|'[^']*')*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g;
const ATTRIBUTE = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const ENTITIES = new Map(Object.entries({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }));
/** What a test name leaves open: `%s`, `$type`, `${type}`, `{0}`. */
const OPEN = /%[sdifjop#$]|\$\{[^}]*\}|\$\w+|\{\d*\}/;

/** `ok 3 - name` and `not ok 4 - name # SKIP`, as pgTAP and pg_prove write them. */
const TAP_LINE = /^\s*(not )?ok\b\s*\d*\s*-?\s*(.*?)(?:\s+#\s*(SKIP|TODO)\b.*)?$/i;
const TAP_FILE = /^(\S+\.(?:sql|t|pg))\s*\.{2,}/;
const FORMATS = new Set(['.xml', '.tap']);

/** Results of a test run in the JUnit format, which every test runner can write, or as TAP. */
export function readResults(path) {
  if (!existsSync(path))
    throw new Failure(`there are no test results at ${path}`);

  const files = statSync(path).isDirectory() ? readdirSync(path, { recursive: true }).map((name) => join(path, String(name))).filter((name) => FORMATS.has(extname(name))) : [path];
  const cases = files.flatMap((file) => (extname(file) === '.tap' ? tapCases : junitCases)(readFileSync(file, 'utf8')));

  if (cases.length === 0)
    throw new Failure(`${path} has no test case; write the results in the JUnit format or as TAP`);

  return { cases, writtenAt: Math.min(...files.map((file) => statSync(file).mtimeMs)) };
}

/** The cases of one test. A test with parameters has several. */
export function casesOf({ cases }, file, title) {
  const pattern = new RegExp(`(?:^|[^\\p{L}\\p{N}_])${title.split(new RegExp(OPEN, 'g')).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+?')}(?:$|[^\\p{L}\\p{N}_])`, 'u');
  const named = cases.filter(({ name }) => pattern.test(name));
  const stem = basename(file).replace(/\.\w+$/, '');
  const here = named.filter(({ place }) => place.includes(stem));

  return here.length > 0 ? here : named;
}

function junitCases(text) {
  return [...text.matchAll(CASE)].map(([, attributes, body = '']) => ({ ...namesIn(attributes), outcome: outcomeOf(attributes, body) }));
}

/** pg_prove prints the file before its tests. */
function tapCases(text) {
  let place = '';

  return text.split('\n').flatMap((line) => {
    place = TAP_FILE.exec(line)?.[1] ?? place;
    const [found, isNot, name, directive] = TAP_LINE.exec(line) ?? [];

    return found && name ? [{ name, place, outcome: directive ? 'skipped' : isNot ? 'failed' : 'passed' }] : [];
  });
}

function namesIn(attributes) {
  const known = Object.fromEntries([...attributes.matchAll(ATTRIBUTE)].map(([, name, double, single]) => [name, decode(double ?? single)]));

  return { name: known.name ?? '', place: `${known.file ?? ''} ${known.classname ?? ''}` };
}

function outcomeOf(attributes, body) {
  if (/<(?:failure|error)\b/.test(body))
    return 'failed';

  return /<skipped\b/.test(body) || /\bstatus\s*=\s*["'](?:skipped|disabled|notrun)/i.test(attributes) ? 'skipped' : 'passed';
}

function decode(text) {
  return text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (whole, hex, decimal, name) => ENTITIES.get(name) ?? (hex || decimal ? String.fromCodePoint(parseInt(hex ?? decimal, hex ? 16 : 10)) : whole));
}
