import { closeSync, openSync, readSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';

const CODE = new Set(['.go', '.java', '.kt', '.kts', '.py', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);
const SMALL_FILE = 50_000;
const HUGE_FILE = 2_000_000;
const SAMPLE = 32_768;
const LONG_LINE = 400;

/** A bundle is a few endless lines. Nobody wrote it, and a structural scan of it eats all memory. */
export function packedFiles(repository, files) {
  return files.filter((file) => CODE.has(extname(file)) && isPacked(join(repository, file)));
}

function isPacked(path) {
  const { size } = statSync(path);

  return size > HUGE_FILE || (size > SMALL_FILE && SAMPLE / linesInSample(path) > LONG_LINE);
}

function linesInSample(path) {
  const file = openSync(path, 'r');

  try {
    const buffer = Buffer.alloc(SAMPLE);
    const read = readSync(file, buffer, 0, SAMPLE, 0);

    return buffer.subarray(0, read).toString('latin1').split('\n').length;
  } finally {
    closeSync(file);
  }
}

export function asGlob(path) {
  return path.replace(/[[\]{}*?!\\]/g, '\\$&');
}
