/** Object names: keeping them unique, and renaming a parameter everywhere it is used. */
import { freeNames, isBuiltinName, parse, renameInSource } from '../math/parser.js';
import { definitionHead, parseRelation, relationLocals, relationTrees, renameInRelation } from '../math/relation.js';
import { RESERVED_NAMES } from './registry.js';

const IDENTIFIER = /^[A-Za-z_][A-Za-z_0-9]*$/;

/** Returns a readable reason why a name cannot be used, or null when it can. */
export function nameProblem(document, name, { symbol, except } = {}) {
  if (!name.trim()) return 'Enter a name';
  if (name.length > 80) return 'Use at most 80 characters';
  if (symbol) {
    if (!IDENTIFIER.test(name)) return 'Use letters, digits and _, starting with a letter';
    if (isBuiltinName(name)) return `“${name}” already has a meaning in formulas`;
    if (RESERVED_NAMES.includes(name)) return `“${name}” is reserved as a variable`;
  }
  return isTaken(document, name, { symbol, except }) ? `“${name}” is already used` : null;
}

/** Whether an object has a line such as f(x) = …, which gives the name f a meaning. */
const defines = (document, { type, props }, name) => Object.entries(document.registry.get(type).props)
  .some(([prop, { kind }]) => kind === 'relation' && definitionHead(props[prop])?.name === name);

export const isTaken = (document, name, { symbol, except } = {}) =>
  document.all().some((object) => object.id !== except && (object.name === name || (symbol && defines(document, object, name))));

/** `wanted` itself if it is free, otherwise the first free numbered variant. */
export function uniqueName(document, wanted, { symbol = false, also = [] } = {}) {
  const free = (name) => !also.includes(name) && !nameProblem(document, name, { symbol });
  if (free(wanted)) return wanted;
  for (let i = 2; ; i++) {
    const name = symbol ? `${wanted}_${i}` : `${wanted} ${i}`;
    if (free(name)) return name;
  }
}

/** A short unused parameter name: a, b, c, ... */
export function nextSymbol(document) {
  for (const letter of 'abcdfghijklmnopqrs') if (!nameProblem(document, letter, { symbol: true })) return letter;
  return uniqueName(document, 'a', { symbol: true });
}

/** Rename an object. For a parameter, formulas that use it are rewritten in the same undo step. */
export function renameObject(document, id, name) {
  const known = longNames(document);
  const object = document.get(id);
  const { symbol } = document.registry.get(object.type);
  const problem = nameProblem(document, name, { symbol, except: id });
  if (problem) throw new Error(problem);
  document.transact('Rename', (edit) => {
    if (symbol) {
      for (const other of document.all()) {
        const patch = {};
        for (const [prop, spec] of Object.entries(document.registry.get(other.type).props)) {
          if (spec.kind === 'expr' && uses(other.props[prop], object.name, spec.locals)) {
            patch[prop] = renameInSource(other.props[prop], object.name, name);
          } else if (spec.kind === 'relation' && usedInRelation(other.props[prop], object.name, known)) {
            patch[prop] = renameInRelation(other.props[prop], object.name, name, known);
          }
        }
        edit.setProps(other.id, patch);
      }
    }
    edit.setName(id, name);
  });
}

function uses(source, name, locals) {
  try { return freeNames(parse(source), locals).includes(name); } catch { return false; }
}

/** Names of more than one letter, which decide whether letters written together are one name or a product. */
export const longNames = (document) => new Set(document.all().filter(({ type, name }) => name.length > 1 && document.registry.get(type).symbol).map(({ name }) => name));

function usedInRelation(source, name, known) {
  try {
    const relation = parseRelation(source, { known });
    return relationTrees(relation).some((tree) => freeNames(tree, relationLocals(relation)).includes(name));
  } catch { return false; }
}
