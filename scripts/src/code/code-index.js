import { posix } from 'node:path';
import { elementTypeName, simpleTypeName } from '../util/type-name.js';
import { declaredArity } from '../util/arity.js';
import { parseChain } from '../util/expression.js';
import { lambdaParameters } from '../util/lambda.js';
import { importedNames } from '../util/import-names.js';
import { languagePack } from './language-registry.js';
import { structuralId } from './scanner.js';

/** Code of these can call each other. */
const FAMILY = new Map([['tsx', 'typescript'], ['javascript', 'typescript']]);

/** Declarations and calls of the scanned source, with the scope that owns each of them. */
export class CodeIndex {
  constructor(matches, languages) {
    this.typesByName = new Map();
    this.subtypes = new Map();
    this.functionsByName = new Map();
    this.extensionsByName = new Map();
    this.constantsByName = new Map();
    this.files = new Map();

    const collect = (category) => languages.flatMap((language) => (languagePack(language)[category] ?? [])
      .flatMap((_, index) => (matches.get(structuralId(language, category, index)) ?? [])
        .map((match) => ({ ...match, language: FAMILY.get(language) ?? language }))));

    collect('import').forEach((match) => this.#addImports(match));
    collect('type').forEach((match) => this.#addType(match));
    this.#nestTypes();
    collect('supertype').forEach((match) => this.#addSupertype(match));
    collect('function').forEach((match) => this.#addFunction(match));
    collect('unnamed').forEach((match) => this.#addUnnamed(match));
    this.#nestFunctions();
    collect('extension').forEach((match) => this.#addExtension(match));
    this.#registerFunctions();
    collect('binding').forEach((match) => this.#addBinding(match));
    collect('loop').forEach((match) => this.#addLoop(match));
    collect('constant').forEach((match) => this.#addConstant(match));

    this.calls = [
      ...collect('call').map((match) => toCall(match, false)),
      ...collect('reference').map((match) => toCall(match, true)),
    ];
    this.callsByFile = Map.groupBy(this.calls, ({ file: path }) => path);
    this.lambdasByFile = Map.groupBy(this.calls.filter(({ lambda, chain }) => lambda.length > 0 && chain?.length > 1), ({ file: path }) => path);
  }

  lambdasIn(file) {
    return this.lambdasByFile.get(file) ?? [];
  }

  callsWithin({ file, start, end }) {
    return (this.callsByFile.get(file) ?? []).filter((call) => call.start >= start && call.end <= end);
  }

  callsIn(file) {
    return this.callsByFile.get(file) ?? [];
  }

  /** An accessor calls nothing, so there is nothing below it to open. */
  callsAnything(fn) {
    return this.callsWithin(fn).length > 0;
  }

  file(path) {
    if (!this.files.has(path))
      this.files.set(path, { types: [], functions: [], imports: new Map(), globals: new Map() });

    return this.files.get(path);
  }

  /** Code inside the profile roots wins over equal names elsewhere in the repository. */
  typesNamed(name) {
    return inScopeFirst(this.typesByName.get(name));
  }

  functionsNamed(name) {
    return inScopeFirst(this.functionsByName.get(name));
  }

  extensionsNamed(name) {
    return inScopeFirst(this.extensionsByName.get(name));
  }

  libraryPath(path, name) {
    return this.file(path).imports.get(name) ?? null;
  }

  /** `const emitter = new Emitter()` in this file, or in the file that it is imported from. */
  globalOf(path, name) {
    const own = this.files.get(path)?.globals.get(name)?.[0];

    if (own)
      return own;

    const source = this.libraryPath(path, name);
    const from = typeof source === 'string' ? this.#moduleFile(path, source) : null;

    return from && from !== path ? this.files.get(from).globals.get(name)?.[0] ?? null : null;
  }

  /** The file of the project behind an import, or null for a library. */
  #moduleFile(path, source) {
    this.modules ??= new Map([...this.files.keys()].map((file) => [file.replace(/(?:\/index|\/__init__)?\.\w+$/, ''), file]));
    const [module] = source.split('#');

    if (module.startsWith('.') && module.includes('/'))
      return this.modules.get(posix.join(posix.dirname(path), module).replace(/(?:\/index)?\.\w+$/, '').replace(/\/index$/, '')) ?? null;

    const parts = module.split('.').slice(0, -1).join('/');

    return parts.includes('/') ? [...this.modules].find(([known]) => known.endsWith(parts))?.[1] ?? null : null;
  }

  enclosingTypes(path, offset) {
    return innermostFirst(this.file(path).types, offset);
  }

  enclosingFunctions(path, offset) {
    return innermostFirst(this.file(path).functions, offset);
  }

  /** The type and everything it inherits inside the repository. */
  lineage(type) {
    const seen = new Set();
    const queue = [type];

    while (queue.length > 0) {
      const current = queue.shift();

      if (seen.has(current))
        continue;

      seen.add(current);
      current.supertypes.forEach((name) => queue.push(...this.typesNamed(name)));
    }

    return [...seen];
  }

  descendants(type) {
    const seen = new Set();
    const queue = [...(this.subtypes.get(type.name) ?? [])];

    while (queue.length > 0) {
      const current = queue.shift();

      if (seen.has(current))
        continue;

      seen.add(current);
      queue.push(...(this.subtypes.get(current.name) ?? []));
    }

    return [...seen];
  }

  #addImports(match) {
    const { imports } = this.file(match.file);
    importedNames(match.language, match.captured.IMPORT.text).forEach(([name, path]) => imports.set(name, path));
  }

  #addType(match) {
    const type = {
      ...located(match),
      name: match.captured.NAME.text,
      outer: null,
      supertypes: [],
      methods: new Map(),
      fields: new Map(),
      constants: new Map(),
      isContract: /^[^{(]*\binterface\b/.test(match.text),
    };
    this.file(match.file).types.push(type);
    append(this.typesByName, type.name, type);
  }

  #nestTypes() {
    for (const [path, { types }] of this.files)
      for (const type of types)
        type.outer = innermostFirst(types, type.start).find((other) => other !== type && encloses(other, type)) ?? null;
  }

  #addSupertype(match) {
    const [owner] = this.enclosingTypes(match.file, match.start);
    const name = simpleTypeName(match.captured.TYPE.text.replace(/\(.*$/s, ''));

    if (!owner || !name)
      return;

    owner.supertypes.push(name);
    append(this.subtypes, name, owner);
  }

  #addFunction(match) {
    const { NAME, RETURN } = match.captured;
    const encoded = Buffer.from(match.text);
    const { bodyText, ...arity } = declaredArity(encoded.subarray(NAME.end - match.start).toString());
    const file = this.file(match.file);

    if (file.functions.some((known) => known.start === match.start && known.name === NAME.text))
      return;

    file.functions.push({
      ...located(match),
      name: NAME.text,
      owner: null,
      parent: null,
      receiver: null,
      arity,
      hasBody: match.language === 'python' || /[{=]/.test(bodyText),
      returns: RETURN ? simpleTypeName(RETURN.text) : null,
      returnsElement: RETURN ? elementTypeName(RETURN.text) : null,
      locals: [],
    });
  }

  /** A handler written in place, such as `router.get('/', async (req) => ...)`. Its line is its name. */
  #addUnnamed(match) {
    const { functions } = this.file(match.file);

    if (functions.some(({ start, end }) => start <= match.start && match.end <= end))
      return;

    functions.push({
      ...located(match), name: `unnamed_${match.line}`, owner: null, parent: null, receiver: null, arity: { min: 0, max: Infinity },
      hasBody: true, isUnnamed: true, returns: null, returnsElement: null, locals: [],
    });
  }

  #nestFunctions() {
    for (const [path, { functions }] of this.files) {
      for (const fn of functions) {
        const [type] = this.enclosingTypes(path, fn.start);
        fn.parent = innermostFirst(functions, fn.start).find((other) => other !== fn && encloses(other, fn)) ?? null;
        fn.owner = type && !(fn.parent && encloses(type, fn.parent)) ? type : null;
      }
    }
  }

  #addExtension(match) {
    const receiver = simpleTypeName(match.captured.TYPE.text);
    const fn = this.file(match.file).functions
      .find(({ start, name }) => start === match.start && name === match.captured.NAME.text);

    if (!fn || !receiver)
      return;

    const types = (this.typesByName.get(receiver) ?? []).filter(({ language }) => language === match.language);
    const methodDeclaredOutside = match.language === 'go' && types.length > 0;

    if (methodDeclaredOutside)
      fn.owner = types.find(({ file }) => directory(file) === directory(match.file)) ?? types[0];
    else
      fn.receiver = receiver;
  }

  #registerFunctions() {
    for (const { functions } of this.files.values()) {
      for (const fn of functions) {
        append(this.functionsByName, fn.name, fn);

        if (fn.receiver)
          append(this.extensionsByName, fn.name, fn);
        else if (fn.owner)
          append(fn.owner.methods, fn.name, fn);
      }
    }
  }

  #addBinding(match) {
    const { NAME, TYPE, INIT } = match.captured;
    const binding = {
      name: NAME.text.replace(/^(?:this|self)\./, ''),
      start: match.start,
      file: match.file,
      type: TYPE ? simpleTypeName(TYPE.text) : null,
      element: TYPE ? elementTypeName(TYPE.text) : null,
      initializer: INIT ? parseChain(mainOperand(INIT.text)) : null,
      source: INIT ? INIT.text.replace(/\s+/g, ' ') : null,
    };
    const [fn] = this.enclosingFunctions(match.file, match.start);
    const [type] = this.enclosingTypes(match.file, match.start);
    const ownedByType = type && (!fn || encloses(fn, type));

    if (fn && !ownedByType)
      fn.locals.push(binding);

    if (!fn && !type)
      append(this.file(match.file).globals, binding.name, binding);

    const assignsField = fn && languagePack(match.language).constructorNames.includes(fn.name);

    if (type && (ownedByType || assignsField))
      append(type.fields, binding.name, binding);
  }

  #addLoop(match) {
    const [fn] = this.enclosingFunctions(match.file, match.start);

    fn?.locals.push({
      name: match.captured.NAME.text,
      start: match.start,
      file: match.file,
      type: null,
      element: null,
      initializer: null,
      collection: parseChain(match.captured.COLLECTION.text),
    });
  }

  #addConstant(match) {
    const [type] = this.enclosingTypes(match.file, match.start);
    const constant = {
      name: match.captured.NAME.text,
      value: match.captured.VALUE.text,
      file: match.file,
      start: match.start,
      type: type ?? null,
    };
    append(this.constantsByName, constant.name, constant);
  }
}

export function functionLabel(fn) {
  const owner = fn.owner?.name ?? fn.receiver;

  return owner ? `${owner}.${fn.name}` : fn.name;
}

/** `load() ?: fail()` and `load() as Item` take their value from the first operand. */
function mainOperand(text) {
  return text.split(/\s*\?:\s*|\s+as\??\s+/)[0];
}

function toCall(match, reference) {
  const { RECEIVER, CALLEE } = match.captured;
  const callee = RECEIVER ? `${RECEIVER.text}.${CALLEE.text}` : CALLEE.text;
  const rest = Buffer.from(match.text).subarray(CALLEE.end - match.start).toString();

  return { ...located(match), callee, chain: parseChain(callee), rest, reference, lambda: reference ? [] : lambdaParameters(rest) };
}

function located({ file, start, end, line, language, inScope, text }) {
  return { file, start, end, line, lastLine: line + text.split('\n').length - 1, language, inScope };
}

function inScopeFirst(declarations = []) {
  const own = declarations.filter(({ inScope }) => inScope);

  return own.length > 0 ? own : declarations;
}

function encloses(outer, inner) {
  return outer.start <= inner.start && outer.end >= inner.end;
}

function innermostFirst(ranges, offset) {
  return ranges.filter(({ start, end }) => start <= offset && offset < end)
    .sort((a, b) => (a.end - a.start) - (b.end - b.start));
}

function directory(path) {
  return path.slice(0, path.lastIndexOf('/') + 1);
}

function append(map, key, value) {
  const values = map.get(key);

  if (values)
    values.push(value);
  else
    map.set(key, [value]);
}
