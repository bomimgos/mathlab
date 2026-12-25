/**
 * Scalar fields f(x, y, z) and vector fields F(x, y, z), with exact first derivatives.
 *
 * Everything local about a vector field is in its Jacobian J, the 3 x 3 matrix whose row i holds the
 * derivatives of component i. Near a point, F(p + h) = F(p) + J h: the first term carries a small drop of
 * fluid along, and J alone decides how the drop changes shape. Its trace is the divergence, and its
 * antisymmetric part is the curl.
 */
import { Program } from './program.js';
import { differentiate, fieldFormulas, fromTree } from './symbolic.js';

export const VARIABLES = ['x', 'y', 'z'];
const HESSIAN_ROWS = [[4, 5, 6], [5, 7, 8], [6, 8, 9]]; // where jets of three variables keep f_ij
const FORMULA_LIMIT = 600; // characters of source, beyond which derivatives are too long to read

const formulaCache = new WeakMap();
/** Formulas contain parameter names and not their numbers, so they last as long as the program does. */
function cached(program, trees, build) {
  if (!formulaCache.has(program)) {
    const readable = trees.every((tree) => tree.end - tree.start <= FORMULA_LIMIT);
    formulaCache.set(program, readable ? build(trees.map(fromTree)) : null);
  }
  return formulaCache.get(program);
}

function compile(target, trees, parameters, program) {
  const names = Object.keys(parameters);
  target.trees = trees;
  target.program = program ?? new Program(trees, VARIABLES, names);
  target.values = names.map((name) => parameters[name]);
}

export class ScalarField {
  /** @param {object} tree @param {Record<string, number>} parameters @param {Program} [program] */
  constructor(tree, parameters = {}, program) { compile(this, [tree], parameters, program); }

  /** Jets at many points: result[component][point]. */
  sample(xs, ys, zs, order = 0) { return this.program.evaluate([xs, ys, zs], this.values, xs.length, order)[0]; }

  /** @returns {{gradient: object[], laplacian: object} | null} */
  formulas() {
    return cached(this.program, this.trees, ([f]) => {
      const gradient = VARIABLES.map((name) => differentiate(f, name));
      return { gradient, laplacian: fieldFormulas(gradient).div };
    });
  }
}

/** What the rest of the app needs from any vector field. */
class Field {
  /** result[axis][component][point]; components are the value and, for order 1, d/dx, d/dy and d/dz. */
  sample(xs, ys, zs, order = 0) { throw new Error('not implemented'); } // eslint-disable-line no-unused-vars

  /** @returns {{value: object[], div: object, curl: object[]} | null} */
  formulas() { return null; }

  at([x, y, z]) {
    const jets = this.sample([x], [y], [z], 1);
    return { value: jets.map((c) => c[0][0]), jacobian: jets.map((c) => [c[1][0], c[2][0], c[3][0]]) };
  }
}

/** A vector field given by three formulas in x, y and z. */
export class FormulaField extends Field {
  constructor(trees, parameters = {}, program) {
    super();
    compile(this, trees, parameters, program);
  }

  sample(xs, ys, zs, order = 0) { return this.program.evaluate([xs, ys, zs], this.values, xs.length, order); }
  formulas() { return cached(this.program, this.trees, fieldFormulas); }
}

/** The gradient of a scalar field. Its Jacobian is the matrix of second derivatives of f. */
export class GradientField extends Field {
  constructor(source) {
    super();
    this.source = source;
  }

  sample(xs, ys, zs, order = 0) {
    const jet = this.source.sample(xs, ys, zs, order + 1);
    return [0, 1, 2].map((i) => [jet[1 + i], ...(order ? HESSIAN_ROWS[i].map((c) => jet[c]) : [])]);
  }

  formulas() {
    const source = this.source.formulas();
    return source && fieldFormulas(source.gradient);
  }
}

export const divergence = (J) => J[0][0] + J[1][1] + J[2][2];
export const curl = (J) => [J[2][1] - J[1][2], J[0][2] - J[2][0], J[1][0] - J[0][1]];
