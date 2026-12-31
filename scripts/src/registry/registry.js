import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { Failure } from '../failure.js';

export const REGISTRY = 'GUARANTEES.yaml';

export function readRegistry(root) {
  const path = join(root, REGISTRY);

  if (!existsSync(path))
    throw new Failure(`${root} has no ${REGISTRY}`);

  try {
    const entries = parse(readFileSync(path, 'utf8')) ?? [];

    if (!Array.isArray(entries))
      throw new Error('it has to be a list of guarantees');

    return entries;
  } catch (cause) {
    throw new Failure(`${REGISTRY} cannot be read: ${cause.message}`);
  }
}
