import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Failure } from '../failure.js';
import { matcherOf } from './scope.js';

const SAFE_GIT = ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null'];
const TYPE = /\b[A-Z]\w*(?=\.[a-zA-Z_])/g;

/** Files that differ from another commit, with those that are not committed yet. */
export function changedFiles(root, since) {
  const git = (...parameters) => execFileSync('git', [...SAFE_GIT, ...parameters], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).split('\0').filter(Boolean);

  if (String(since).startsWith('-'))
    throw new Failure(`${since} is not a commit`);

  try {
    return [...new Set([...git('diff', '--name-only', '-z', '--relative', since, '--'), ...git('ls-files', '-z', '--others', '--exclude-standard')])].sort();
  } catch (cause) {
    throw new Failure(`git cannot compare with ${since}: ${String(cause.stderr ?? cause.message).trim().split('\n')[0]}`);
  }
}

/** Promises that a change can break: it is in their scope, or it uses the classes that keep them. */
export function touchedBy(root, entries, files) {
  const texts = new Map(files.map((file) => [file, existsSync(join(root, file)) ? readFileSync(join(root, file), 'utf8') : '']));

  return entries.flatMap((entry) => {
    const matchers = (entry.scope ?? []).map(matcherOf);
    const names = [...new Set(String(entry.enforcement ?? '').match(TYPE) ?? [])].map((name) => ({ name, word: new RegExp(`\\b${name}\\b`) }));
    const reasons = files.flatMap((file) => {
      if (matchers.some((matches) => matches(file)))
        return [`${file} is in its scope`];

      const used = names.find(({ word }) => /\.\w+$/.test(file) && word.test(texts.get(file)));

      return used ? [`${file} uses ${used.name}`] : [];
    });

    return reasons.length > 0 ? [{ entry, reasons }] : [];
  });
}
