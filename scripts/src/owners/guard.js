import { readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { Basis } from '../code/call-resolver.js';
import { withoutComments } from '../code/masked-source.js';
import { readMarks } from './marks.js';

const MIN_REASON = 10;
/** In these a class fits an interface without saying so. */
const SAYS_IMPLEMENTS = new Set(['java', 'kotlin']);

/**
 * Every mention of a protected method ends in one of three ways: the owner calls it, somebody
 * else calls it, or nobody can tell and a person has to look. None is left out in silence.
 */
export function checkOwners(project) {
  return readMarks(project).map((mark) => checkMark(project, mark));
}

function checkMark(project, mark) {
  const { index, resolver } = project;
  const { name, type, owners } = mark;
  const label = type ? `${type.name}.${name}` : name;
  const problems = [];

  if (!name)
    return { ...mark, label: 'nothing', calls: 0, problems: [{ at: `${mark.file}:${mark.line}`, text: 'the owner line stands above no method' }] };

  const allowed = owners.flatMap((owner) => {
    const known = ownersNamed(index, owner, mark.file);

    if (known.length !== 1)
      problems.push({ at: `${mark.file}:${mark.line}`, text: known.length === 0 ? `the owner ${owner} is not in the code` : `${known.length} things are named ${owner}; write the folder in front, such as payment.${owner}` });

    return known;
  });

  if (owners.length === 0)
    problems.push({ at: `${mark.file}:${mark.line}`, text: 'the mark names no owner' });

  const notes = new Notes(project, label);
  const family = familyOf(project, mark, notes);
  family.lookalikes.forEach((fn) => problems.push({ at: `${fn.file}:${fn.line}`, text: `${fn.owner.name}.${name} has the same name as the protected ${label}. If it does the same, declare it: ${fn.owner.name} implements ${type?.name ?? '...'}. If not, rename one of them` }));

  let calls = 0;
  const seen = new Map();

  const code = new Set(project.code);

  for (const call of index.calls.filter(({ chain, file }) => chain?.at(-1).name === name && code.has(file))) {
    const targets = resolver.resolve(call).targets.filter(({ basis }) => basis !== Basis.NAME_ONLY).map(({ fn }) => fn);
    const at = `${call.file}:${call.line}`;
    seen.set(at, (seen.get(at) ?? 0) + 1);

    if (isInside(index, call, allowed)) {
      calls += 1;
      continue;
    }

    /** An interface without an implementation has no function to find, but its name is enough. */
    const isProtected = targets.some((fn) => family.has(fn)) || (targets.length === 0 && call.chain.length > 1 && Boolean(resolver.typeOf(call.chain.slice(0, -1), call)?.types.some((known) => family.types.has(known))));
    const isOther = targets.length > 0 && !isProtected;

    if (isOther || isOwnBody(index, call, name, family) || (!isProtected && notes.explain(call.file, call.line)))
      continue;

    const caller = callerOf(index, call);
    problems.push(isProtected
      ? { at, isBypass: true, text: `${caller} calls ${call.callee}()` }
      : { at, text: `${caller} calls ${call.callee}(), and what stands before .${name} has no known type` });
  }

  return { ...mark, label, calls, problems: [...problems, ...mentions(project, mark, allowed, seen, notes)] };
}

/** The marked method, everything that implements it, and types that only look like it. */
function familyOf({ index }, { name, type, file }, notes) {
  if (!type)
    return { has: (fn) => fn.name === name && !fn.owner && fn.file === file, types: new Set(), lookalikes: [] };

  const types = new Set([type, ...index.descendants(type), ...(type.isContract ? [] : index.lineage(type).filter((parent) => parent.methods.has(name)))]);
  const similar = SAYS_IMPLEMENTS.has(type.language) ? [] : index.functionsNamed(name).filter(({ owner, language, hasBody }) => owner && hasBody && language === type.language && !types.has(owner));

  /** Go has no word for it: with such a method a type fits. */
  if (type.language === 'go' && type.isContract)
    similar.filter((fn) => !notes.explain(fn.file, fn.line)).forEach(({ owner }) => types.add(owner));

  return { has: (fn) => fn.name === name && types.has(fn.owner), types, lookalikes: similar.filter((fn) => !types.has(fn.owner) && !notes.explain(fn.file, fn.line)) };
}

/** `PaymentManager`, or `payment.Manager` when several parts have a Manager. The own folder comes first. */
function ownersNamed(index, owner, home) {
  const name = owner.slice(owner.lastIndexOf('.') + 1);
  const part = owner.includes('.') ? owner.slice(0, owner.lastIndexOf('.')).split('.').at(-1) : null;
  const types = index.typesNamed(name);
  const known = (types.length > 0 ? types : index.functionsNamed(name).filter((fn) => !fn.owner)).filter(({ file }) => !part || posix.basename(posix.dirname(file)) === part);
  const near = known.filter(({ file }) => posix.dirname(file) === posix.dirname(home));

  return known.length > 1 && near.length > 0 ? near : known;
}

function isInside(index, { file, start }, allowed) {
  const around = [...index.enclosingTypes(file, start), ...index.enclosingFunctions(file, start).map((fn) => fn.owner ?? fn)];

  return around.some((one) => allowed.includes(one));
}

/** A wrapper that logs and hands on is reached only through the owner. */
function isOwnBody(index, { file, start }, name, family) {
  return index.enclosingFunctions(file, start).some((fn) => fn.name === name && family.has(fn));
}

function callerOf(index, { file, start }) {
  const fn = index.enclosingFunctions(file, start).find(({ isUnnamed }) => !isUnnamed);

  if (fn)
    return fn.owner ? `${fn.owner.name}.${fn.name}` : fn.name;

  return index.enclosingTypes(file, start)[0]?.name ?? 'a function without a name';
}

/** The name in another form than a call: a method taken as a value, `["charge"]`, `getattr(x, "charge")`. */
function mentions({ root, index, code, unread }, { name, type, file: home, declaredAt }, allowed, seen, notes) {
  const word = name.replaceAll('$', '\\$');
  const forms = new RegExp(type
    ? `(?:\\.|::|->)\\s*${word}(?![\\w$])|["'\`]${word}["'\`]|\\{[^{}\\n]*\\b${word}\\b[^{}\\n]*\\}\\s*=(?!=)`
    : `(?<![\\w$.])${word}(?![\\w$])|["'\`]${word}["'\`]`, 'g');
  const isHarmless = type ? () => false : (line) => /^\s*(?:import|export)\b(?!.*\bas\b)(?!.*[=(])|^\s*from\s.*\bimport\b(?!.*\bas\b)|^\s*[\w$]+\s*,?\s*$/.test(line);

  return [...code, ...unread].flatMap((file) => {
    const text = readFileSync(join(root, file), 'utf8');

    if (!text.includes(name))
      return [];

    const isRead = !unread.includes(file);
    const declared = new Set(isRead ? (index.files.get(file)?.functions ?? []).filter((fn) => fn.name === name).map(({ line }) => line) : []);
    let offset = 0;

    return withoutComments(file, text).split('\n').flatMap((line, position) => {
      const at = `${file}:${position + 1}`;
      const start = offset;
      offset += Buffer.byteLength(text.split('\n')[position]) + 1;
      const isDeclaration = !type && (declared.has(position + 1) || (file === home && position + 1 === declaredAt));
      const found = [...line.matchAll(forms)].length - (seen.get(at) ?? 0) - Number(isDeclaration);

      if (found <= 0 || isHarmless(line) || isInside(index, { file, start: start + line.search(/\S/) }, allowed) || notes.explain(file, position + 1))
        return [];

      return [{ at, text: isRead ? `${name} is mentioned, but not as a plain call: ${line.trim().slice(0, 100)}` : `${name} is mentioned in a language that this check cannot follow: ${line.trim().slice(0, 100)}` }];
    });
  });
}

/** `// not PaymentService.charge: this is the phone charger` on the line or above it. */
class Notes {
  #root;
  #label;
  #lines = new Map();

  constructor({ root }, label) {
    this.#root = root;
    this.#label = label;
  }

  explain(file, line) {
    if (!this.#lines.has(file))
      this.#lines.set(file, readFileSync(join(this.#root, file), 'utf8').split('\n'));

    const lines = this.#lines.get(file);
    const start = `not ${this.#label}:`;

    return [lines[line - 1], lines[line - 2]].some((text = '') => {
      const at = text.search(/\/\/|#/);
      const comment = at < 0 ? '' : text.slice(at).replace(/^(?:\/\/|#)\s*/, '');

      return comment.startsWith(start) && comment.slice(start.length).trim().length >= MIN_REASON;
    });
  }
}
