const WRAPPERS = new Set(['Lazy', 'Provider', 'Supplier', 'Optional', 'Promise', 'Awaited', 'Readonly', 'Annotated']);

/** Reduces a declared type to the simple name that owns its members. */
export function simpleTypeName(source) {
  const text = source.replace(/^:\s*/, '')
    .replace(/^[*&\s]+|[?!\s]+$/g, '')
    .trim();
  const match = /^([\p{L}\p{N}_$.]+)\s*(?:[<[](.*)[>\]])?$/su.exec(text);

  if (!match)
    return null;

  const name = match[1].split('.').at(-1);

  if (match[2] && WRAPPERS.has(name))
    return simpleTypeName(match[2].split(',')[0]);

  return text.endsWith('[]') ? null : name;
}

const COLLECTIONS = /^(?:(?:Mutable)?(?:List|Set|Collection|Iterable|Sequence)|Array(?:List)?|Instance|Stream|ReadonlyArray|list|set|tuple|Sequence|Iterable)$/;

/** The type of one item when the declared type is a collection. */
export function elementTypeName(source) {
  const text = source.replace(/^:\s*/, '').trim().replace(/\?$/, '');

  if (text.endsWith('[]') || text.startsWith('[]'))
    return simpleTypeName(text.replace(/^\[\]|\[\]$/g, ''));

  const match = /^([\p{L}\p{N}_$.]+)\s*[<[](.+)[>\]]$/su.exec(text);

  if (!match || !COLLECTIONS.test(match[1].split('.').at(-1)))
    return null;

  return simpleTypeName(match[2].replace(/^\s*(?:out|in|\? extends)\s+/, '').replace(/@\w+\s+/g, ''));
}
