import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after } from 'node:test';
import { run } from '../src/cli.js';

const base = realpathSync(mkdtempSync(join(tmpdir(), 'craft-')));
let count = 0;

after(() => rmSync(base, { recursive: true }));

/** A project from its files. */
export function projectOf(files) {
  const root = join(base, `project-${count += 1}`);
  mkdirSync(root);
  Object.entries(files).forEach(([name, text]) => write(root, name, text));

  return root;
}

export function write(root, name, text) {
  mkdirSync(dirname(join(root, name)), { recursive: true });
  writeFileSync(join(root, name), text);
}

export const check = (root, ...options) => run(['check', root, ...options]);
export const checkFiles = (files, ...options) => check(projectOf(files), ...options);
