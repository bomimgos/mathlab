/**
 * The document: an ordered set of objects, changed only through transactions.
 *
 * Objects are immutable records. An edit replaces a record, so "before" and "after" can both be kept by
 * reference, and undo is the same operation as redo with the two swapped. No edit needs its own
 * hand-written inverse, which is where undo systems usually go wrong.
 *
 * @typedef {{id: string, type: string, name: string, visible: boolean, props: Record<string, any>}} MathObject
 * @typedef {{id: string, before: MathObject | null, after: MathObject | null, index: number}} Change
 */
import { Emitter } from './emitter.js';

const HISTORY_LIMIT = 500;

export class MathDocument extends Emitter {
  #objects = new Map();
  #order = [];
  #undo = [];
  #redo = [];
  #open = null; // changes of the transaction in progress
  #nextId = 1;

  /** @param {import('./registry.js').Registry} registry */
  constructor(registry) {
    super();
    this.registry = registry;
  }

  get(id) { return this.#objects.get(id) ?? null; }
  has(id) { return this.#objects.has(id); }
  all() { return this.#order.map((id) => this.#objects.get(id)); }
  get size() { return this.#order.length; }

  get undoLabel() { return this.#undo.at(-1)?.label ?? null; }
  get redoLabel() { return this.#redo.at(-1)?.label ?? null; }

  /**
   * Make a set of changes as one undo step. If `edit` throws, everything it did is rolled back.
   *
   * Consecutive transactions with the same `merge` key become one undo step. A slider drag produces
   * hundreds of edits, and people expect one undo to reverse the whole drag.
   * @param {string} label
   * @param {(edit: MathDocument['edit']) => any} edit
   * @param {{merge?: string}} [options]
   */
  transact(label, edit, { merge } = {}) {
    if (this.#open) throw new Error('Transactions cannot be nested');
    const changes = (this.#open = []);
    let result;
    try {
      result = edit(this.edit);
    } catch (error) {
      for (const change of changes.toReversed()) this.#put(change.id, change.before, change.index);
      throw error;
    } finally {
      this.#open = null;
    }
    if (!changes.length) return result;

    const last = this.#undo.at(-1);
    if (merge && last?.merge === merge) last.changes.push(...changes);
    else {
      this.#undo.push({ label, merge, changes: [...changes] });
      if (this.#undo.length > HISTORY_LIMIT) this.#undo.shift();
    }
    this.#redo.length = 0;
    this.#announce(changes);
    return result;
  }

  /** The operations available inside a transaction. */
  edit = Object.freeze({
    add: ({ type, name, props, visible = true, id, index = this.#order.length }) => {
      const record = this.#freeze({
        id: id ?? this.#freshId(), type, name, visible, props: this.registry.completeProps(type, props),
      });
      if (this.#objects.has(record.id)) throw new Error(`Object ${record.id} already exists`);
      this.#change(record.id, record, index);
      return record.id;
    },
    remove: (id) => {
      this.#require(id);
      this.#change(id, null, this.#order.indexOf(id));
    },
    setProps: (id, patch) => {
      const object = this.#require(id);
      const checked = Object.entries(patch).map(([name, value]) => [name, this.registry.checkProp(object.type, name, value)]);
      if (checked.every(([name, value]) => Object.is(object.props[name], value))) return;
      this.#change(id, this.#freeze({ ...object, props: { ...object.props, ...Object.fromEntries(checked) } }));
    },
    setName: (id, name) => {
      const object = this.#require(id);
      if (object.name !== name) this.#change(id, this.#freeze({ ...object, name }));
    },
    setVisible: (id, visible) => {
      const object = this.#require(id);
      if (object.visible !== visible) this.#change(id, this.#freeze({ ...object, visible }));
    },
  });

  /** End a run of merged edits, so that the next one starts a new undo step. */
  closeMerge() {
    const last = this.#undo.at(-1);
    if (last) last.merge = undefined;
  }

  undo() {
    const step = this.#undo.pop();
    if (!step) return false;
    step.merge = undefined;
    for (const change of step.changes.toReversed()) this.#put(change.id, change.before, change.index);
    this.#redo.push(step);
    this.closeMerge();
    this.#announce(step.changes);
    return true;
  }

  redo() {
    const step = this.#redo.pop();
    if (!step) return false;
    for (const change of step.changes) this.#put(change.id, change.after, change.index);
    this.#undo.push(step);
    this.#announce(step.changes);
    return true;
  }

  clearHistory() { this.#undo.length = this.#redo.length = 0; }

  /** Replace everything, for opening a file. History starts afresh. */
  load(objects) {
    const next = objects.map((object) => this.#freeze({
      ...object, props: this.registry.completeProps(object.type, object.props),
    }));
    // Announce an empty document first. A file may reuse an id for a different type of object, and this
    // way every listener discards what it kept for the old one without having to think of that case.
    const old = new Set(this.#order);
    this.#objects = new Map();
    this.#order = [];
    this.clearHistory();
    this.emit('change', { ids: old });

    this.#objects = new Map(next.map((object) => [object.id, object]));
    this.#order = next.map((object) => object.id);
    // Never hand out an id that this session has seen, since undo could bring its first owner back.
    for (const id of this.#order) this.#nextId = Math.max(this.#nextId, (Number(/^o(\d+)$/.exec(id)?.[1]) || 0) + 1);
    this.emit('change', { ids: new Set(this.#order) });
  }

  #announce(changes) { this.emit('change', { ids: new Set(changes.map((change) => change.id)) }); }

  #require(id) {
    const object = this.#objects.get(id);
    if (!object) throw new Error(`There is no object ${id}`);
    return object;
  }

  #freeze(object) {
    Object.freeze(object.props);
    return Object.freeze(object);
  }

  #freshId() {
    return `o${this.#nextId++}`;
  }

  #change(id, after, index = this.#order.indexOf(id)) {
    if (!this.#open) throw new Error('Change the document inside transact()');
    this.#open.push({ id, before: this.get(id), after, index });
    this.#put(id, after, index);
  }

  #put(id, object, index) {
    if (object === null) {
      this.#objects.delete(id);
      this.#order.splice(this.#order.indexOf(id), 1);
    } else {
      if (!this.#objects.has(id)) this.#order.splice(index, 0, id);
      this.#objects.set(id, object);
    }
  }
}
