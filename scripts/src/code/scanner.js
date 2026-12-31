import { globSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEPENDENCY_GLOBS, TEST_GLOBS, TEST_PATH } from './source-path.js';
import { Failure } from '../failure.js';
import { MAX_SCAN_MEMORY_MB, MEMORY_EXIT, spawnGuarded } from './guarded-process.js';
import { listSources } from './inventory.js';
import { languagePack } from './language-registry.js';
import { asGlob, packedFiles } from './packed-files.js';

const HOME = fileURLToPath(new URL('../../', import.meta.url));
const BINARY = resolve(HOME, 'node_modules/.bin/ast-grep');
const CONFIG = resolve(HOME, 'sgconfig.yml');
const LF = 0x0a;
const PROFILE_PREFIX = 'profile/';

/**
 * Runs every structural and profile rule in one pass and groups matches by rule id.
 * Structure is read from the whole repository, so that code outside the profile roots
 * is known to exist. Entrances and marks count only inside the roots.
 */
export async function scan(repository, profile) {
  const rules = scanRules(profile);
  const roots = existingRoots(repository, profile.roots);
  const matches = new Map();
  const testsAreMapped = roots.some((root) => TEST_PATH.test(`${relative(repository, root)}/`));
  const exclude = [...DEPENDENCY_GLOBS, ...(testsAreMapped ? [] : TEST_GLOBS), ...profile.exclude, ...packedFiles(repository, listSources(repository).all).map(asGlob)];

  try {
    for await (const match of runAstGrep(rules, repository, ['.'], exclude)) {
      const found = toMatch(repository, roots, match);
      const relevant = found.inScope || (!TEST_PATH.test(found.file) && !match.ruleId.startsWith(PROFILE_PREFIX));

      if (relevant)
        append(matches, match.ruleId, found);
    }
  } catch (failure) {
    throw await explain(failure, rules);
  }

  return matches;
}

export function scanRules(profile) {
  return [...structuralRules(profile), ...profileRules(profile)];
}

export function structuralId(language, category, index) {
  return `structure/${language}/${category}/${index}`;
}

function structuralRules({ languages }) {
  return languages.flatMap((language) => Object.entries(languagePack(language))
    .filter(([, rules]) => Array.isArray(rules) && typeof rules[0] === 'object')
    .flatMap(([category, rules]) => rules.map((rule, index) => ({
      id: structuralId(language, category, index),
      language,
      rule,
    }))));
}

function profileRules({ entrances, marks }) {
  return [...entrances, ...marks].flatMap((entry) => entry.languages.map((language) => ({
    id: `${PROFILE_PREFIX}${entry.id}/${language}`,
    language,
    rule: entry.rule,
    ...(entry.constraints ? { constraints: entry.constraints } : {}),
    ...(entry.utils ? { utils: entry.utils } : {}),
  })));
}

function existingRoots(repository, roots) {
  const found = roots.flatMap((root) => (root === '.' ? [root] : globSync(root, { cwd: repository })))
    .map((root) => resolve(repository, root))
    .sort();

  if (found.length === 0)
    throw new Failure(`no profile root exists in ${repository}`);

  return found;
}

/** ast-grep reports an invalid rule without its id, so each rule is tried alone. */
async function explain(failure, rules) {
  for (const rule of rules) {
    try {
      for await (const _ of runAstGrep([rule], HOME, [CONFIG], []));
    } catch (cause) {
      return new Failure(`${rule.id}: ${lastCause(cause)}`);
    }
  }

  return failure;
}

function lastCause({ details, message }) {
  return (details ?? message).split('\n')
    .filter((line) => line.startsWith('╰▻'))
    .at(-1)
    ?.slice(2)
    .trim() ?? message;
}

/** The config is always ours: a scanned repository must not configure the scanner. */
async function* runAstGrep(rules, directory, paths, exclude) {
  const inline = rules.map((rule) => JSON.stringify(rule)).join('\n---\n');
  const globs = exclude.flatMap((pattern) => ['--globs', `!${pattern}`]);
  const child = spawnGuarded(BINARY, ['scan', '--config', CONFIG, '--inline-rules', inline, '--json=stream', ...globs, ...paths], { cwd: directory });
  const exit = new Promise((done, fail) => child.once('error', fail).once('close', done));
  let errors = '';
  child.stderr.on('data', (chunk) => { errors += chunk; });

  for await (const line of lines(child.stdout))
    yield JSON.parse(line);

  const code = await exit;

  if (code === MEMORY_EXIT)
    throw new Failure(`the scan was stopped at ${MAX_SCAN_MEMORY_MB} MB of memory; a generated file is probably in the way`);

  const failed = code !== 0 && errors.trim() !== '';

  if (failed)
    throw new Failure(errors.trim());
}

function append(groups, key, value) {
  const group = groups.get(key) ?? [];
  group.push(value);
  groups.set(key, group);
}

/** Splits on LF only: `readline` also splits on U+2028, which scanned source can contain. */
async function* lines(stream) {
  let pending = [];

  for await (const chunk of stream) {
    let start = 0;

    for (let end = chunk.indexOf(LF); end >= 0; end = chunk.indexOf(LF, start)) {
      yield Buffer.concat([...pending, chunk.subarray(start, end)]).toString();
      pending = [];
      start = end + 1;
    }

    pending.push(chunk.subarray(start));
  }

  const rest = Buffer.concat(pending).toString();

  if (rest)
    yield rest;
}

function toMatch(repository, roots, match) {
  const captured = Object.entries(match.metaVariables?.single ?? {})
    .map(([name, node]) => [name, { text: node.text, start: node.range.byteOffset.start, end: node.range.byteOffset.end }]);
  const lists = Object.entries(match.metaVariables?.multi ?? {})
    .map(([name, nodes]) => [name, nodes.map((node) => node.text)]);

  const path = resolve(repository, match.file);

  return {
    file: relative(repository, path),
    inScope: roots.some((root) => path === root || path.startsWith(root + sep)),
    start: match.range.byteOffset.start,
    end: match.range.byteOffset.end,
    line: match.range.start.line + 1,
    text: match.text,
    captured: Object.fromEntries(captured),
    lists: Object.fromEntries(lists),
  };
}
