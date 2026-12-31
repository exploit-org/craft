import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { deserialize, serialize } from 'node:v8';

const FORMAT = 1;
const DIRECTORY = process.env.CRAFT_CACHE ?? join(homedir(), '.cache', 'craft');

/**
 * Keeps the last scan of a repository. It lives in the reader's home, never in the scanned
 * repository: a repository must not supply its own map.
 */
export async function cachedScan(repository, sources, rules, scan) {
  const key = keyOf(repository, sources, rules);
  const path = join(DIRECTORY, `${createHash('sha256').update(repository).digest('hex')}.bin`);
  const known = read(path);

  if (known?.key === key)
    return known.matches;

  const matches = await scan();
  write(path, { key, matches });

  return matches;
}

/** Any change of a path, a size or a time makes a new key. */
function keyOf(repository, sources, rules) {
  const digest = createHash('sha256').update(`${FORMAT}\n${JSON.stringify(rules)}`);

  for (const file of sources) {
    const { size, mtimeMs, ctimeMs } = statSync(join(repository, file));
    digest.update(`\n${file} ${size} ${mtimeMs} ${ctimeMs}`);
  }

  return digest.digest('hex');
}

function read(path) {
  try {
    return deserialize(readFileSync(path));
  } catch {
    return null;
  }
}

function write(path, content) {
  const partial = `${path}.${process.pid}`;

  mkdirSync(DIRECTORY, { recursive: true, mode: 0o700 });
  writeFileSync(partial, serialize(content), { mode: 0o600 });
  renameSync(partial, path);
}
