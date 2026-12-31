const PARTS = /\*\*\/|\*\*|\*|\?|[^*?]+/g;
const MEANING = new Map([['**/', '(?:.*/)?'], ['**', '.*'], ['*', '[^/]*'], ['?', '[^/]']]);

/** `src/payment/**` as a test for paths. */
export function matcherOf(pattern) {
  const source = String(pattern).match(PARTS)?.map((part) => MEANING.get(part) ?? part.replace(/[.+^${}()|[\]\\]/g, '\\$&')).join('') ?? '';
  const known = new RegExp(`^${source}$`);

  return (path) => known.test(path);
}
