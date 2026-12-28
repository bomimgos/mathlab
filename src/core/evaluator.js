/**
 * The dependency graph: keeps every object's computed value up to date.
 *
 * An object depends on the objects its `ref` properties point to, and on the parameters its formulas
 * mention by name. After an edit, objects are visited in topological order (dependencies first) and an
 * object is recomputed only if it changed or something it uses produced a new value. This is how a
 * spreadsheet works, and it is why dragging one slider does not rebuild unrelated surfaces.
 *
 * A line such as f(x) = x^2 + a defines a function. Where another formula uses f(3), the formula of f is put in its place
 * before anything is computed, so nothing further on has to know that functions exist.
 *
 * @typedef {object} Result
 * @property {any} value              null when there is an error
 * @property {{message: string, prop?: string, position?: number, unknownName?: string} | null} error
 * @property {string[]} dependencies  object ids
 * @property {{inputs: string[], tree: object, parameters: object}} [callable]  set for an object that defines a function
 * @property {boolean} [cyclic]       on a cycle, or using something that is; never reused once the cycle is gone
 */
import { FormulaError, freeNames, parse } from '../math/parser.js';
import { Program } from '../math/program.js';
import { applied, isApplied } from '../math/apply.js';
import { definitionHead, mapRelation, parseRelation, relationLocals, relationTrees } from '../math/relation.js';
import { Emitter } from './emitter.js';
import { longNames } from './naming.js';

const PARSE_CACHE_LIMIT = 2000;

export class Evaluator extends Emitter {
  /** @type {Map<string, Result>} */
  results = new Map();
  #plans = new Map(); // id -> { object, trees, needs, error }: what an object asks for, before names are resolved
  #memory = new Map(); // id -> { inputs, value } of the last success, offered to compute() for reuse
  #parsed = new Map();
  #constants = new WeakMap();
  // Names that people have defined change how text is read: f(x) is no product, and nor is a long name such as speed.
  #functions = new Set();
  #known = new Set();
  #applied = new WeakMap(); // tree or relation -> { used, result }, with function formulas put in

  /** @param {import('./document.js').MathDocument} document */
  constructor(document) {
    super();
    this.document = document;
    this.registry = document.registry;
    document.on('change', ({ ids }) => this.update(ids));
  }

  result(id) { return this.results.get(id) ?? null; }

  get functionNames() { return this.#functions; }

  /** What every defined function stands for: name -> { inputs, tree }. */
  callables() {
    const found = {};
    for (const { id } of this.document.all()) {
      const name = this.#plans.get(id)?.defines, callable = this.results.get(id)?.callable;
      if (name && callable) found[name] = callable;
    }
    return found;
  }

  /** @param {Set<string>} edited ids that were added, removed or changed */
  update(edited) {
    const objects = this.document.all();
    this.#findNames(objects);
    const symbols = new Map(); // parameter name -> id; the first of two equal names wins
    for (const object of objects) {
      const name = this.registry.get(object.type).symbol ? object.name : this.#plan(object).defines;
      if (name && !symbols.has(name)) symbols.set(name, object.id);
    }

    const dependencies = new Map();
    for (const object of objects) dependencies.set(object.id, this.#dependencies(this.#plan(object), symbols));
    const { order, stuck } = topologicalOrder(objects.map((object) => object.id), dependencies);

    const changed = new Set();
    for (const id of this.results.keys()) {
      if (this.document.has(id)) continue;
      this.results.delete(id);
      this.#plans.delete(id);
      this.#memory.delete(id);
      changed.add(id);
    }

    for (const id of order) {
      const wanted = dependencies.get(id);
      const old = this.results.get(id);
      const unaffected = old && !old.cyclic && !edited.has(id)
        && old.dependencies.length === wanted.length && old.dependencies.every((d, i) => d === wanted[i])
        && !wanted.some((d) => changed.has(d));
      if (unaffected) continue;
      const next = this.#compute(this.document.get(id), wanted, symbols);
      this.results.set(id, next);
      // Early cut-off: an edit that leaves the value alone stops spreading here.
      if (!old || !Object.is(old.value, next.value) || old.error?.message !== next.error?.message) changed.add(id);
    }
    for (const id of stuck) {
      const message = this.#explainCycle(id, dependencies, stuck);
      if (this.results.get(id)?.error?.message !== message) changed.add(id);
      this.results.set(id, { value: null, error: { message }, dependencies: dependencies.get(id), cyclic: true });
    }
    this.emit('evaluated', { changed, edited });
  }

  /** Objects that directly use the given one. */
  dependents(id) {
    return [...this.results].filter(([, result]) => result.dependencies.includes(id)).map(([other]) => other);
  }

  /** Parse with a cache. Equal text gives the identical tree, which lets compute() reuse compiled programs. */
  #parse(source, read = parse) {
    const key = read === parse ? source : `=${source}`;
    let entry = this.#parsed.get(key);
    if (!entry) {
      try { entry = { tree: read(source, { functions: this.#functions, ...(read !== parse && { known: this.#known }) }) }; } catch (error) { entry = { error }; }
      if (this.#parsed.size >= PARSE_CACHE_LIMIT) this.#parsed.clear();
      this.#parsed.set(key, entry);
    }
    return entry;
  }

  /** Whether f(x) means a function or a product depends on every line at once, so a new name means reading all again. */
  #findNames(objects) {
    const names = new Set();
    for (const { type, props } of objects) {
      for (const [prop, { kind }] of Object.entries(this.registry.get(type).props)) {
        const head = kind === 'relation' && definitionHead(props[prop]);
        if (head) names.add(head.name);
      }
    }
    const known = longNames(this.document);
    const same = (a, b) => a.size === b.size && [...a].every((name) => b.has(name));
    if (same(names, this.#functions) && same(known, this.#known)) return;
    this.#functions = names;
    this.#known = known;
    this.#parsed.clear();
    this.#plans.clear();
  }

  #plan(object) {
    const known = this.#plans.get(object.id);
    if (known?.object === object) return known;
    const plan = { object, trees: {}, names: [], refs: [], defines: null, error: null };
    for (const [prop, spec] of Object.entries(this.registry.get(object.type).props)) {
      if (spec.kind === 'ref' && object.props[prop] !== null) plan.refs.push(object.props[prop]);
      if (spec.kind !== 'expr' && spec.kind !== 'relation') continue;
      const { tree, error } = this.#parse(object.props[prop], spec.kind === 'relation' ? parseRelation : parse);
      if (error) {
        plan.error ??= { message: error.message, prop, position: error.position };
        continue;
      }
      plan.trees[prop] = tree;
      const relation = spec.kind === 'relation';
      const locals = relation ? relationLocals(tree) : spec.locals;
      if (relation && tree.kind === 'define') plan.defines = tree.name;
      for (const each of relation ? relationTrees(tree) : [tree]) {
        for (const name of freeNames(each, locals)) plan.names.push({ name, prop, position: findName(each, name) });
      }
    }
    this.#plans.set(object.id, plan);
    return plan;
  }

  #dependencies(plan, symbols) {
    const ids = plan.names.map(({ name }) => symbols.get(name)).filter((id) => id !== undefined);
    return [...new Set([...plan.refs.filter((id) => this.document.has(id)), ...ids])];
  }

  /** @returns {Result} */
  #compute(object, dependencies, symbols) {
    const definition = this.registry.get(object.type);
    const plan = this.#plans.get(object.id);
    const failure = (error) => ({ value: null, error, dependencies });
    if (plan.error) return failure(plan.error);
    if (plan.defines && symbols.get(plan.defines) !== object.id) return failure({ message: `“${plan.defines}” is already defined` });

    const parameters = {};
    const functions = {};
    for (const { name, prop, position } of plan.names) {
      const id = symbols.get(name);
      if (id === undefined) return failure({ message: `“${name}” is not defined`, prop, position, unknownName: name });
      const { value, error, callable } = this.results.get(id);
      if (error) return failure({ message: `Uses “${name}”, which has an error`, prop, position });
      if (callable) {
        functions[name] = callable;
        Object.assign(parameters, callable.parameters);
      } else parameters[name] = value;
    }

    const inputs = { parameters };
    let current, callable;
    try {
      for (const [prop, spec] of Object.entries(definition.props)) {
        current = prop;
        if (spec.display) continue;
        const stored = object.props[prop];
        if (spec.kind === 'ref') inputs[prop] = this.#reference(stored, spec);
        else if (spec.kind === 'relation') inputs[prop] = this.#apply(plan.trees[prop], functions, mapRelation);
        else if (spec.kind !== 'expr') inputs[prop] = stored;
        else {
          const tree = this.#apply(plan.trees[prop], functions);
          inputs[prop] = spec.locals ? tree : this.#constant(tree, parameters, spec);
        }
        if (plan.defines && spec.kind === 'relation') callable = { inputs: inputs[prop].inputs, tree: inputs[prop].tree, parameters };
      }
      current = undefined;
      const previous = this.#memory.get(object.id) ?? null;
      if (previous && sameInputs(previous.inputs, inputs)) return { value: previous.value, error: null, dependencies, callable };
      const value = definition.compute(inputs, previous);
      this.#memory.set(object.id, { inputs, value });
      return { value, error: null, dependencies, callable };
    } catch (error) {
      return failure({ message: error.message, prop: error.prop ?? current, position: error.position });
    }
  }

  /** Put the formulas of functions in place of their names. The same functions give the identical result again. */
  #apply(tree, functions, map = (each, change) => change(each)) {
    const used = Object.entries(functions);
    if (!used.length) return tree;
    const known = this.#applied.get(tree);
    if (known && known.used.length === used.length && known.used.every(([name, f], i) => used[i][0] === name && f.tree === used[i][1].tree)) return known.result;
    const result = map(tree, (each) => (isApplied(each) ? applied(each, functions) : each));
    this.#applied.set(tree, { used, result });
    return result;
  }

  #reference(id, spec) {
    if (id === null && spec.optional) return null;
    if (id === null) throw new Error(`Choose a ${spec.label.toLowerCase()}`);
    const target = this.document.get(id);
    if (!target) throw new Error(`The ${spec.label.toLowerCase()} it used was deleted`);
    if (this.registry.get(target.type).valueKind !== spec.accepts) throw new Error(`“${target.name}” cannot be used here`);
    const { value, error } = this.results.get(id);
    if (error) throw new Error(`Uses “${target.name}”, which has an error`);
    return value;
  }

  #constant(tree, parameters, spec) {
    const names = freeNames(tree);
    let program = this.#constants.get(tree);
    if (!program) this.#constants.set(tree, (program = new Program([tree], [], names)));
    const value = program.at([], names.map((name) => parameters[name]))[0][0];
    if (!Number.isFinite(value)) throw new FormulaError(`${spec.label} has no finite value here`);
    return value;
  }

  #explainCycle(id, dependencies, stuck) {
    const name = (x) => `“${this.document.get(x).name}”`;
    // Breadth-first search for the shortest way back to the start.
    const from = new Map([[id, null]]);
    const queue = [id];
    for (const at of queue) {
      for (const next of dependencies.get(at)) {
        if (next === id) {
          const path = [];
          for (let step = at; step !== null; step = from.get(step)) path.unshift(name(step));
          return `Circular definition: ${[...path, name(id)].join(' → ')}`;
        }
        if (stuck.has(next) && !from.has(next)) { from.set(next, at); queue.push(next); }
      }
    }
    const culprit = dependencies.get(id).find((d) => stuck.has(d));
    return `Uses ${name(culprit)}, which has an error`;
  }
}

function findName(tree, name) {
  if (tree.op === 'var') return tree.name === name ? tree.start : undefined;
  for (const child of tree.args ?? []) {
    const position = findName(child, name);
    if (position !== undefined) return position;
  }
  return undefined;
}

function sameInputs(a, b) {
  const keys = Object.keys(b);
  if (Object.keys(a).length !== keys.length) return false;
  return keys.every((key) => (key === 'parameters' ? sameNumbers(a[key], b[key]) : Object.is(a[key], b[key])));
}

function sameNumbers(a, b) {
  const keys = Object.keys(b);
  return Object.keys(a).length === keys.length && keys.every((key) => Object.is(a[key], b[key]));
}

/**
 * Kahn's algorithm: repeatedly take an object whose dependencies are all done. Whatever can never be
 * taken is on a cycle or depends on one, so cycles are found as a by-product and cannot cause a hang.
 */
export function topologicalOrder(ids, dependencies) {
  const waiting = new Map(ids.map((id) => [id, dependencies.get(id).length]));
  const users = new Map(ids.map((id) => [id, []]));
  for (const id of ids) for (const dependency of dependencies.get(id)) users.get(dependency).push(id);
  const order = ids.filter((id) => waiting.get(id) === 0);
  for (const id of order) {
    for (const user of users.get(id)) {
      waiting.set(user, waiting.get(user) - 1);
      if (waiting.get(user) === 0) order.push(user);
    }
  }
  const done = new Set(order);
  return { order, stuck: new Set(ids.filter((id) => !done.has(id))) };
}
