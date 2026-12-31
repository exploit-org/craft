import { readdirSync, readFileSync } from 'node:fs';

const DIRECTORY = new URL('../language/', import.meta.url);
const EXTENSION = '.json';
const packs = new Map();

export function supportedLanguages() {
  return readdirSync(DIRECTORY)
    .filter((name) => name.endsWith(EXTENSION))
    .map((name) => name.slice(0, -EXTENSION.length))
    .sort();
}

export function languagePack(language) {
  if (!packs.has(language))
    packs.set(language, JSON.parse(readFileSync(new URL(`${language}${EXTENSION}`, DIRECTORY), 'utf8')));

  return packs.get(language);
}
