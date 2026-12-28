/**
 * Object types and property kinds.
 *
 * A module adds a kind of mathematical object by registering a type. The rest of the workspace (undo,
 * saving, the inspector, the object list, picking) reads these definitions and never asks which module
 * they came from.
 *
 * @typedef {object} ObjectType
 * @property {string} type        stable id, written into saved files
 * @property {string} title       shown to people
 * @property {string} valueKind   what other objects may ask for: 'scalar', 'surface', 'tangentFrame', ...
 * @property {boolean} [symbol]   true when the object's name can be used inside formulas
 * @property {Record<string, PropertySpec>} props
 * @property {(inputs: object, previous: {inputs: object, value: any} | null) => any} compute
 *   Pure. Throws an Error with a readable message when the mathematics has no answer.
 * @property {(context: object) => object} [createView]  see render/scene-sync.js
 * @property {(context: object) => object[]} [picture]   see plane/scene.js
 * @property {(props: object) => string} [describe]  what to call an object that shows what it is better than a name
 *   would, such as y = x^2; it is not offered a name to edit
 * @property {(props: object) => Record<string, boolean>} [uses]  properties marked false have no effect at
 *   the moment, and the inspector hides them
 * @property {'plane'|'shared'} [home]  the tool that lists it: the 3D scene unless this says otherwise
 * @property {(value: any) => Readout[]} [readouts]
 * @property {string} [readoutTitle]
 *
 * @typedef {object} PropertySpec
 * @property {'expr'|'relation'|'text'|'number'|'bool'|'enum'|'color'|'ref'} kind
 * @property {string} label
 * @property {any} default
 * @property {string} [group]     inspector section
 * @property {number} [columns]   lay this property's group out as a grid without labels, for matrices
 * @property {boolean} [display]  affects drawing only, so changing it never recomputes anything
 * @property {string[]} [locals]  expr: variables of the formula. Without locals it must be one number.
 *   A 'relation' is a line of 2D graphing input, read by math/relation.js; f(x) = ... in one defines a function.
 *   A 'text' reaches compute as it was typed.
 * @property {string} [accepts]   ref: the value kind it needs
 * @property {boolean} [optional] ref: nothing is an answer too, shown as `none`
 * @property {number} [min] @property {number} [max] @property {number} [step] @property {boolean} [integer]
 * @property {[string, string][]} [options]  enum: [value, label] pairs
 *
 * @typedef {{label: string, value?: number | number[] | string | null, formula?: object | object[],
 *   note?: string}} Readout  a value of null means undefined; formula is from math/symbolic.js
 */

/** Names that formulas use for their own variables, so no object may take them. */
export const RESERVED_NAMES = Object.freeze(['u', 'v', 'w', 'x', 'y', 'z', 't']);

/** Each kind returns the value to store, or throws. Used for edits and for files alike. */
const CHECKS = {
  expr(value) {
    if (typeof value !== 'string') throw new Error('must be text');
    return value;
  },
  relation(value) {
    if (typeof value !== 'string') throw new Error('must be text');
    return value;
  },
  text(value) {
    if (typeof value !== 'string') throw new Error('must be text');
    return value;
  },
  number(value, spec) {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('must be a number');
    if (value < (spec.min ?? -Infinity)) throw new Error(`must be at least ${spec.min}`);
    if (value > (spec.max ?? Infinity)) throw new Error(`must be at most ${spec.max}`);
    if (spec.integer && !Number.isInteger(value)) throw new Error('must be a whole number');
    return value;
  },
  bool(value) {
    if (typeof value !== 'boolean') throw new Error('must be true or false');
    return value;
  },
  enum(value, spec) {
    if (!spec.options.some(([option]) => option === value)) throw new Error('is not one of the choices');
    return value;
  },
  color(value) {
    if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) throw new Error('must be a colour such as #6aa9ff');
    return value.toLowerCase();
  },
  ref(value) {
    if (value !== null && typeof value !== 'string') throw new Error('must refer to an object');
    return value;
  },
};

export class Registry {
  #types = new Map();

  register(definition) {
    const { type, title, valueKind, props, compute } = definition;
    if (this.#types.has(type)) throw new Error(`Object type ${type} is already registered`);
    if (!type || !title || !valueKind || !props || !compute) throw new Error(`Object type ${type} is incomplete`);
    for (const [name, spec] of Object.entries(props)) {
      if (!Object.hasOwn(CHECKS, spec.kind)) throw new Error(`${type}.${name} has unknown kind ${spec.kind}`);
    }
    this.#types.set(type, Object.freeze(definition));
  }

  has(type) { return this.#types.has(type); }

  get(type) {
    const definition = this.#types.get(type);
    if (!definition) throw new Error(`Unknown object type ${type}`);
    return definition;
  }

  all() { return [...this.#types.values()]; }

  /** Whether a tool lists objects of this type. Shared types are listed by all tools that have a list. */
  belongs(type, home) { return [home, 'shared'].includes(this.get(type).home ?? 'space'); }

  /** What to call an object in lists. */
  label({ type, name, props }) { return this.get(type).describe?.(props) || name; }

  /** Fill in defaults and check every property. Unknown properties are an error, not silently kept. */
  completeProps(type, given = {}) {
    const { props } = this.get(type);
    for (const name of Object.keys(given)) {
      if (!Object.hasOwn(props, name)) throw new Error(`${type} has no property “${name}”`);
    }
    return Object.fromEntries(Object.entries(props).map(([name, spec]) => {
      const value = Object.hasOwn(given, name) ? given[name] : spec.default;
      return [name, this.checkProp(type, name, value)];
    }));
  }

  checkProp(type, name, value) {
    const { props } = this.get(type);
    if (!Object.hasOwn(props, name)) throw new Error(`${type} has no property “${name}”`);
    const spec = props[name];
    try {
      return CHECKS[spec.kind](value, spec);
    } catch (error) {
      throw new Error(`${spec.label} ${error.message}`);
    }
  }
}
