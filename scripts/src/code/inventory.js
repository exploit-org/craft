import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { isBuildOutput, needsOwner } from './source-path.js';

const MAX_LISTING_BYTES = 200_000_000;
const SKIPPED_DIRECTORIES = new Set(['.git', '.gradle', 'node_modules', '.venv']);
/** Settings that would let a scanned repository run a program through git. */
const SAFE_GIT = ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null'];

/** Every file that can take part in execution. Tests and documents are counted, not listed. */
export function listSources(repository) {
  const all = existsSync(join(repository, '.git')) ? trackedFiles(repository) : walk(repository, '');
  const files = all.filter(needsOwner).sort();

  return { files, all };
}

function trackedFiles(repository) {
  const listing = execFileSync('git', [...SAFE_GIT, 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: repository, maxBuffer: MAX_LISTING_BYTES });

  return [...new Set(listing.toString().split('\0').filter(Boolean))].filter((path) => existsSync(join(repository, path)));
}

function walk(repository, directory) {
  const entries = readdirSync(join(repository, directory), { withFileTypes: true });
  const names = entries.map(({ name }) => name);

  return entries.flatMap((entry) => {
    const path = directory ? `${directory}/${entry.name}` : entry.name;

    if (entry.isDirectory())
      return SKIPPED_DIRECTORIES.has(entry.name) || isBuildOutput(entry.name, names) ? [] : walk(repository, path);

    return entry.isFile() ? [path] : [];
  });
}
