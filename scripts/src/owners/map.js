import { Basis } from '../code/call-resolver.js';

const CODE_NAME = /\b[A-Z]\w*(?=\.[a-zA-Z_])/g;

/** For each owner: what it alone may call, who calls it, and which promises rest on it. */
export function mapOwners({ index, resolver, code }, marks, entries) {
  const files = new Set(code);
  const names = [...new Set(marks.flatMap(({ owners }) => owners))];

  return names.map((name) => {
    const short = name.split('.').at(-1);
    const types = new Set(index.typesNamed(short));
    const callers = index.calls.filter(({ file, chain }) => chain && files.has(file)).flatMap((call) => callersOf(index, resolver, call, types));

    return {
      name,
      guards: marks.filter(({ owners }) => owners.includes(name)).map(({ label, type, name: method, problems }) => ({ label, variants: type ? index.descendants(type).filter(({ methods }) => methods.has(method)).map((variant) => variant.name) : [], bypasses: problems.length })),
      callers: [...new Map(callers.map((caller) => [`${caller.from} ${caller.to}`, caller])).values()],
      promises: entries.filter(({ enforcement }) => (String(enforcement ?? '').match(CODE_NAME) ?? []).includes(short)),
    };
  });
}

function callersOf(index, resolver, call, types) {
  const targets = resolver.resolve(call).targets.filter(({ basis, fn }) => basis !== Basis.NAME_ONLY && types.has(fn.owner));
  const [type] = index.enclosingTypes(call.file, call.start);
  const fn = index.enclosingFunctions(call.file, call.start).find(({ isUnnamed }) => !isUnnamed);

  if (targets.length === 0 || types.has(type) || types.has(fn?.owner))
    return [];

  const owner = fn?.owner?.name ?? type?.name;
  const from = [owner, fn?.name].filter(Boolean).join('.') || `${call.file}:${call.line}`;

  return targets.map(({ fn: target }) => ({ from, to: target.name }));
}
