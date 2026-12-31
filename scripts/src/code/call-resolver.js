import { MAX_GUESSED_TARGETS, MAX_TYPE_STEPS } from './limits.js';
import { accepts, passedArity } from '../util/arity.js';
import { collectionSteps, lambdaOwner } from './element-type.js';

const SELF = new Set(['this', 'self', 'super', 'cls']);
const TYPE_PARAMETER = /^[A-Z]\d?$/;

export const Link = Object.freeze({
  RESOLVED: 'resolved',
  AMBIGUOUS: 'ambiguous',
  DYNAMIC: 'dynamic',
  EXTERNAL: 'external',
});

/** How a target was chosen, from the strongest evidence to the weakest. */
export const Basis = Object.freeze({
  SINGLE: 2,
  DISPATCH: 1,
  NAME_ONLY: 0,
});

const EXTERNAL_TYPE = /^\p{Lu}[\p{L}\p{N}_]*\p{Ll}/u;
const LAST_NAME = /([\p{L}\p{N}_$]+)$/u;

/** Finds the functions a call can reach. */
export class CallResolver {
  #index;
  #cache = new Map();

  constructor(index) {
    this.#index = index;
  }

  resolve(call) {
    if (!this.#cache.has(call))
      this.#cache.set(call, this.#resolve(call));

    return this.#cache.get(call);
  }

  resolveName(name) {
    const [typeName, methodName] = name.includes('.') ? name.split('.') : [null, name];
    const candidates = this.#index.functionsNamed(methodName);

    return typeName ? candidates.filter((fn) => (fn.owner?.name ?? fn.receiver) === typeName) : candidates;
  }

  /** The declared or inferred type of a selector chain at a place in the source. */
  typeOf(chain, context) {
    return this.#typeOf(chain, context, 0);
  }

  bindingOf(context, name) {
    return this.#binding(context, name);
  }

  #resolve(call) {
    const passed = call.reference ? null : passedArity(call.rest);

    if (!call.chain)
      return this.#guess(LAST_NAME.exec(call.callee)?.[1], passed);

    if (call.chain[0].name === 'super' && call.chain.length === 2)
      return this.#superCall(call, call.chain[1].name, passed);

    const chain = SELF.has(call.chain[0].name) && call.chain.length > 1 ? call.chain.slice(1) : call.chain;

    if (chain.length === 1)
      return this.#bareCall(call, chain[0].name, passed, call.chain.length > 1);

    return this.#memberCall(call, chain, passed);
  }

  #bareCall(call, name, passed, onSelf) {
    for (const type of this.#index.enclosingTypes(call.file, call.start)) {
      const methods = this.#methods(type, name, passed);

      if (methods.length > 0)
        return linked(methods);
    }

    if (onSelf)
      return this.#guess(name, passed);

    if (this.#binding(call, name))
      return outcome(Link.DYNAMIC);

    const functions = this.#topLevel(name, passed, call);

    if (functions.length > 0)
      return linked(functions);

    const types = this.#index.typesNamed(name);

    if (types.length > 0)
      return this.#construct(types, passed);

    return this.#guess(name, passed, this.#index.libraryPath(call.file, name));
  }

  /** `super.run()` selects the nearest inherited body, never the caller itself. */
  #superCall(call, name, passed) {
    const [type] = this.#index.enclosingTypes(call.file, call.start);
    const inherited = (type ? this.#index.lineage(type).slice(1) : [])
      .map((owner) => this.#accepting(owner.methods.get(name), passed).filter((fn) => fn.hasBody))
      .find((methods) => methods.length > 0);

    return inherited ? linked(inherited) : outcome(Link.EXTERNAL);
  }

  #memberCall(call, chain, passed) {
    const name = chain.at(-1).name;
    const receiver = this.#typeOf(chain.slice(0, -1), call, 0);

    if (receiver?.types.length > 0) {
      const methods = unique(receiver.types.flatMap((type) => this.#methods(type, name, passed)));

      if (methods.length > 0)
        return linked(methods);
    }

    if (receiver?.derived)
      return this.#guess(name, passed, `${receiver.library}: ${name}`);

    if (receiver)
      return this.#extensionCall(receiver, name, passed);

    const library = this.#index.libraryPath(call.file, chain[0].name);

    return this.#moduleCall(call, chain, passed) ?? this.#guess(name, passed, library && `${library}: ${name}`);
  }

  #extensionCall(receiver, name, passed) {
    const extensions = this.#accepting(this.#index.extensionsNamed(name), passed);
    const names = new Set([receiver.name, ...receiver.types.flatMap((type) => this.#index.lineage(type)).map((type) => type.name)]);
    const matching = extensions.filter((fn) => names.has(fn.receiver));

    if (matching.length > 0)
      return linked(matching);

    const generic = extensions.filter((fn) => TYPE_PARAMETER.test(fn.receiver));

    return generic.length > 0 ? linked(generic, Basis.NAME_ONLY) : outcome(Link.EXTERNAL, receiver.library && `${receiver.library}: ${name}`);
  }

  /** `orders.load()` where `orders` is an imported module or package. */
  #moduleCall(call, chain, passed) {
    if (chain.length !== 2)
      return null;

    const functions = this.#accepting(this.#index.functionsNamed(chain[1].name), passed)
      .filter((fn) => !fn.owner && fn.language === call.language)
      .filter((fn) => (call.language === 'go' ? isPackage(fn.file, this.#index.libraryPath(call.file, chain[0].name)) : moduleNames(fn.file).includes(chain[0].name)));

    return functions.length > 0 ? linked(functions) : null;
  }

  #construct(types, passed) {
    const constructors = types.flatMap((type) => [type.name, 'constructor', '__init__']
      .flatMap((name) => type.methods.get(name) ?? []));
    const accepting = this.#accepting(constructors, passed);

    return accepting.length > 0 ? linked(accepting) : outcome(Link.EXTERNAL);
  }

  #guess(name, passed, library = null) {
    const candidates = this.#accepting(this.#index.functionsNamed(name), passed).filter((fn) => fn.hasBody);

    if (candidates.length === 0)
      return outcome(Link.EXTERNAL, library);

    const { targets } = linked(candidates, Basis.NAME_ONLY);

    return { link: candidates.length <= MAX_GUESSED_TARGETS ? Link.RESOLVED : Link.AMBIGUOUS, targets };
  }

  /** Declared and inherited methods, plus overrides that dynamic dispatch can select. */
  #methods(type, name, passed) {
    const inherited = this.#index.lineage(type)
      .map((owner) => this.#accepting(owner.methods.get(name), passed))
      .find((methods) => methods.length > 0) ?? [];
    const overrides = this.#index.descendants(type)
      .flatMap((owner) => this.#accepting(owner.methods.get(name), passed));
    const candidates = unique([...inherited, ...overrides]);
    const implemented = candidates.filter((fn) => fn.hasBody);

    return implemented.length > 0 ? implemented : candidates;
  }

  #topLevel(name, passed, call) {
    const functions = this.#accepting(this.#index.functionsNamed(name), passed)
      .filter((fn) => !fn.owner && !fn.receiver && fn.language === call.language);
    const local = functions.filter((fn) => fn.file === call.file);

    return local.length > 0 ? local : functions.filter((fn) => !fn.parent);
  }

  #typeOf(steps, context, depth) {
    if (depth > MAX_TYPE_STEPS || !steps)
      return null;

    let current = this.#firstType(steps, context, depth);

    for (const step of steps.slice(1)) {
      if (!current || step.index)
        return null;

      current = this.#nextType(current, step, depth);
    }

    return current;
  }

  #firstType(steps, context, depth) {
    const [first] = steps;

    if (first.index)
      return null;

    if (SELF.has(first.name)) {
      const [type] = this.#index.enclosingTypes(context.file, context.start);
      return type ? { name: type.name, types: [type] } : null;
    }

    const binding = first.call ? null : this.#binding(context, first.name);

    if (binding)
      return this.#bindingType(binding, depth);

    if (this.#index.typesNamed(first.name).length > 0)
      return this.#named(first.name, context.file);

    const element = first.call ? null : this.#elementType(first.name, context, depth);

    if (element)
      return element;

    const returned = first.call
      ? this.#returned(this.#bareCall({ ...context, chain: [first] }, first.name, null, false))
      : null;

    return returned ?? (EXTERNAL_TYPE.test(first.name) ? this.#named(first.name, context.file) : null);
  }

  /** The item type behind `it`, a named lambda parameter or a loop variable. */
  #elementType(name, context, depth) {
    const owner = lambdaOwner(this.#index, context, name);
    const steps = owner ? collectionSteps(owner.chain) : null;

    return steps ? this.#itemOf(steps, { file: owner.file, start: owner.start }, depth) : null;
  }

  /** Follows a chain until a declared collection. Later steps such as `filter` keep its items. */
  #itemOf(steps, context, depth) {
    if (depth > MAX_TYPE_STEPS)
      return null;

    for (let length = 1; length <= steps.length; length++) {
      const path = steps.slice(0, length);
      const item = path.at(-1).call ? this.#returnedItem(path, context, depth) : this.#fieldAt(path, context, depth);

      if (item?.element)
        return this.#named(item.element, item.file);

      if (item?.initializer)
        return this.#itemOf(item.initializer, { file: item.file, start: item.start }, depth + 1);
    }

    return null;
  }

  /** `active(operation).forEach { it.run() }` takes its items from the declared result. */
  #returnedItem(path, context, depth) {
    const name = path.at(-1).name;
    const { targets } = path.length === 1
      ? this.#bareCall({ ...context, chain: path }, name, null, false)
      : { targets: this.#typeOf(path.slice(0, -1), context, depth + 1)?.types.flatMap((type) => linked(this.#methods(type, name, null)).targets) ?? [] };
    const [target] = targets;
    const known = targets.length > 0 && targets.every(({ fn, basis }) => basis !== Basis.NAME_ONLY && fn.returnsElement === target.fn.returnsElement);

    return known ? { element: target.fn.returnsElement, file: target.fn.file } : null;
  }

  #fieldAt(steps, context, depth) {
    const path = SELF.has(steps[0].name) && steps.length > 1 ? steps.slice(1) : steps;

    if (path.length === 1)
      return path[0].call ? null : this.#binding(context, path[0].name);

    const owner = this.#typeOf(path.slice(0, -1), context, depth + 1);

    return owner?.types.flatMap((type) => this.#index.lineage(type))
      .map((type) => type.fields.get(path.at(-1).name)?.[0])
      .find(Boolean) ?? null;
  }

  #nextType(current, step, depth) {
    if (step.call) {
      const methods = current.types.flatMap((type) => this.#methods(type, step.name, null));
      const target = methods.length > 0
        ? linked(methods)
        : this.#extensionCall(current, step.name, null);

      return this.#returned(target) ?? derivedFrom(current);
    }

    const field = current.types.flatMap((type) => this.#index.lineage(type))
      .map((type) => type.fields.get(step.name)?.[0])
      .find(Boolean);

    if (field)
      return this.#bindingType(field, depth);

    const nested = this.#index.typesNamed(step.name).filter((type) => current.types.includes(type.outer));

    return nested.length > 0 ? { name: step.name, types: nested } : derivedFrom(current);
  }

  #bindingType(binding, depth) {
    if (binding.collection)
      return this.#itemOf(binding.collection, { file: binding.file, start: binding.start }, depth + 1);

    if (binding.type)
      return this.#named(binding.type, binding.file);

    const context = { file: binding.file, start: binding.start };

    return this.#typeOf(binding.initializer, context, depth + 1);
  }

  #returned({ targets }) {
    const names = new Set(targets.map(({ fn }) => fn.returns));

    const inferred = targets.some(({ basis }) => basis === Basis.NAME_ONLY);

    return names.size === 1 && !names.has(null) && !inferred ? this.#named([...names][0]) : null;
  }

  #named(name, file = null) {
    const types = this.#meantIn(file, name, this.#index.typesNamed(name));
    const library = types.length === 0 && file ? this.#index.libraryPath(file, name) : null;

    return { name, types, library, derived: false };
  }

  /** Two modules can use one name. The import decides, then the neighbouring files. */
  #meantIn(file, name, types) {
    if (!file || types.length < 2)
      return types;

    const imported = this.#index.libraryPath(file, name)?.split('#')[0].replace(new RegExp(`[./]${name}$`), '').replace(/^[./@]+/, '').replaceAll('.', '/');
    const byImport = imported ? types.filter((type) => type.file.includes(imported)) : [];

    if (byImport.length > 0)
      return byImport;

    const nearby = types.filter((type) => directoryOf(type.file) === directoryOf(file));

    return nearby.length > 0 ? nearby : types;
  }

  #binding(context, name) {
    for (const fn of this.#index.enclosingFunctions(context.file, context.start)) {
      const local = fn.locals.filter((binding) => binding.name === name && binding.start !== context.start)
        .sort((a, b) => Number(Boolean(b.type)) - Number(Boolean(a.type)))[0];

      if (local)
        return local;
    }

    for (const type of this.#index.enclosingTypes(context.file, context.start)) {
      const field = this.#index.lineage(type)
        .map((owner) => owner.fields.get(name)?.find((binding) => binding.start !== context.start))
        .find(Boolean);

      if (field)
        return field;
    }

    const shared = this.#index.globalOf(context.file, name);

    return shared && shared.start !== context.start ? shared : null;
  }

  #accepting(functions, passed) {
    return (functions ?? []).filter((fn) => accepts(fn.arity, passed));
  }
}

/** The value a library returned. Its type is unknown, but it still comes from that library. */
function derivedFrom({ name, library }) {
  return library ? { name, types: [], library, derived: true } : null;
}

function directoryOf(path) {
  return path.slice(0, path.lastIndexOf('/') + 1);
}

/** In Go an import names a directory, whatever short name it gets. */
function isPackage(path, imported) {
  return typeof imported === 'string' && `/${imported}/`.endsWith(`/${directoryOf(path)}`);
}

function moduleNames(path) {
  const parts = path.split('/');

  return [parts.at(-1).replace(/\.[^.]+$/, ''), parts.at(-2)];
}

function linked(functions, basis = functions.length === 1 ? Basis.SINGLE : Basis.DISPATCH) {
  return { link: Link.RESOLVED, targets: unique(functions).map((fn) => ({ fn, basis })) };
}

function outcome(link, library = null) {
  return { link, targets: [], library };
}

function unique(values) {
  return [...new Set(values)];
}
