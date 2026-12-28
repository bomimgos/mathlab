/** Adding objects: single ones with sensible starting values, and whole examples. */
import { definitionHead, renameInRelation } from '../math/relation.js';
import { renameInSource } from '../math/parser.js';
import { translated } from './appearance.js';
import { COLOR_SETS } from './looks.js';
import { isTaken, nameProblem, nextSymbol, uniqueName } from './naming.js';

/** Colours for new objects, unless the caller brings a set of its own. Examples are written in these. */
const STANDARD = COLOR_SETS[0].objects;

/** Kinds of objects of which there are often several, so that each new one gets the next colour. */
const COLORED = ['surface', 'curve'];

/** Add one object of a type as an undo step. Returns its id. */
export function insertObject({ document, evaluator, selection, colors = STANDARD }, type, { name, props = {} } = {}) {
  const definition = document.registry.get(type);
  const start = { ...definition.initialProps?.({ document, evaluator, selected: selection.id }), ...props };
  if (COLORED.includes(definition.valueKind) && definition.props.color) start.color ??= nextColor(document, definition.valueKind, colors);
  const { symbol } = definition;
  const chosen = name ?? (symbol ? nextSymbol(document) : definition.title);
  const id = document.transact(`Add ${definition.title.toLowerCase()}`, (edit) =>
    edit.add({ type, name: uniqueName(document, chosen, { symbol }), props: start }));
  selection.set(id);
  return id;
}

/** The first colour of the set that is used least, so deleting an object frees its colour. */
function nextColor(document, valueKind, colors) {
  const used = document.all().filter(({ type }) => document.registry.get(type).valueKind === valueKind).map(({ props }) => props.color);
  const count = (color) => used.filter((each) => each === color).length;
  return colors.reduce((best, color) => (count(color) < count(best) ? color : best));
}

/** Everything a tool lists, except shared parameters that an object of another tool still needs. */
export function objectsOf(document, evaluator, home) {
  const { registry } = document;
  const kept = document.all().filter(({ type }) => !registry.belongs(type, home));
  const needed = new Set(kept.map(({ id }) => id));
  for (const id of needed) for (const used of evaluator.result(id)?.dependencies ?? []) needed.add(used); // a Set may grow while it is read
  return document.all().filter(({ id }) => !needed.has(id));
}

/**
 * Replace what a tool shows with an example. One undo brings it back. Other tools keep their objects: when an example
 * uses the name of a parameter that they still need, the example's own parameter gets another name.
 */
export function openExample({ document, evaluator, selection, colors = STANDARD }, example, home = 'space') {
  const ids = new Map();
  const { registry } = document;
  let last = null;
  document.transact(`Open ${example.title}`, (edit) => {
    for (const { id } of objectsOf(document, evaluator, home)) edit.remove(id);
    const renamed = new Map();
    for (const [name, [value, min, max]] of Object.entries(example.parameters)) {
      const free = isTaken(document, name, { symbol: true }) ? uniqueName(document, name, { symbol: true }) : name;
      if (free !== name) renamed.set(name, free);
      edit.add({ type: 'parameters.number', name: free, props: { value: rewrite(value, renamed, renameInSource), min, max } });
    }
    const lines = (example.lines ?? []).map(({ key, ...props }, i) => ({
      key, type: 'plane.expression', name: `Expression${i ? ` ${i + 1}` : ''}`, props: { color: STANDARD[i % STANDARD.length], ...props },
    }));
    for (const { key, type, name, props, visible } of [...lines, ...(example.objects ?? [])]) {
      const specs = registry.get(type).props;
      const resolved = Object.fromEntries(Object.entries(props).map(([prop, given]) => {
        const { kind } = specs[prop];
        if (kind === 'ref') return [prop, ids.get(given.slice(1))];
        if (kind === 'expr') return [prop, rewrite(given, renamed, renameInSource)];
        if (kind === 'relation') return [prop, rewrite(given, renamed, renameInRelation)];
        return [prop, given];
      }));
      const color = specs.color && translated(resolved.color ?? specs.color.default, [STANDARD], colors);
      last = edit.add({ type, name, visible, props: color ? { ...resolved, color } : resolved });
      if (key) ids.set(key, last);
    }
  });
  selection.set(last);
}

const rewrite = (source, renamed, rename) => [...renamed].reduce((text, [from, to]) => rename(text, from, to), source);

/** What a tool shows, by itself: its own objects and every shared parameter that they use. */
export function partOf(document, evaluator, home) {
  const { registry } = document;
  const needed = new Set(document.all().filter(({ type }) => (registry.get(type).home ?? 'space') === home).map(({ id }) => id));
  for (const id of needed) for (const used of evaluator.result(id)?.dependencies ?? []) needed.add(used); // a Set may grow while it is read
  return document.all().filter(({ id }) => needed.has(id));
}

/** Replace what a tool shows with objects from elsewhere, such as a graph in a text. One undo brings the old ones back. */
export function replacePart({ document, evaluator, selection }, objects, home, title) {
  const { registry } = document;
  document.transact(title, (edit) => {
    for (const { id } of objectsOf(document, evaluator, home)) edit.remove(id);
    const ids = new Map(), renamed = new Map(), waiting = [];
    for (const { id, type, name, visible, props } of objects) {
      const { symbol, props: specs } = registry.get(type);
      const same = symbol && document.all().find((object) => object.type === type && object.name === name && JSON.stringify(object.props) === JSON.stringify(props));
      if (same) { ids.set(id, same.id); continue; }
      const free = uniqueName(document, name, { symbol });
      if (symbol && free !== name) renamed.set(name, free);
      const resolved = Object.fromEntries(Object.entries(props).map(([prop, given]) => {
        const { kind } = specs[prop];
        if (kind === 'ref' && given !== null && !ids.has(given)) waiting.push([id, prop, given]); // it comes later in the list
        if (kind === 'ref') return [prop, ids.get(given) ?? given];
        if (kind === 'expr') return [prop, rewrite(given, renamed, renameInSource)];
        if (kind === 'relation') return [prop, rewrite(given, renamed, renameInRelation)];
        return [prop, given];
      }));
      ids.set(id, edit.add({ type, name: free, visible, props: resolved }));
    }
    for (const [id, prop, given] of waiting) edit.setProps(ids.get(id), { [prop]: ids.get(given) ?? null });
  });
  selection.set(null);
}

/**
 * Turn a line such as a = 2 into the parameter a, in its place in the list. Returns the id of the parameter, or null
 * when the line is something else.
 */
export function lineToParameter({ document, evaluator, selection }, id) {
  const { relation } = evaluator.result(id)?.value ?? {};
  if (relation?.kind !== 'assign' || definitionHead(document.get(id).props.line)) return null;
  const problem = nameProblem(document, relation.name, { symbol: true });
  if (problem) throw new Error(problem);
  const index = document.all().findIndex((object) => object.id === id);
  const size = Math.abs(Number(relation.source));
  const limit = size > 5 ? 10 ** Math.ceil(Math.log10(size)) : 5;
  const made = document.transact(`Define ${relation.name}`, (edit) => {
    edit.remove(id);
    return edit.add({ type: 'parameters.number', name: relation.name, props: { value: relation.source, min: -limit, max: limit }, index });
  });
  if (selection.id === null || selection.id === id) selection.set(made);
  return made;
}
