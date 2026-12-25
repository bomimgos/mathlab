/**
 * Formula programs: syntax trees -> a flat instruction tape, evaluated on batches of points with exact
 * derivatives.
 *
 * DERIVATIVES. Each register holds a jet: a value plus its partial derivatives up to order 2. This is
 * forward-mode automatic differentiation. A smooth function near a point is
 *     f(p + h) = f + sum f_i h_i + 1/2 sum f_ij h_i h_j + ...
 * and multiplying or composing such expansions while dropping terms above degree 2 gives the exact
 * derivatives of the product or composition. No step size is involved, so nothing is approximated
 * beyond ordinary floating-point rounding.
 *
 * LAYOUT. With n variables, component 0 is the value, 1..n are first derivatives and the rest are the
 * upper triangle of the Hessian, row by row. For n = 2: f, f_u, f_v, f_uu, f_uv, f_vv.
 *
 * SPEED. Two ideas matter:
 *   1. Hash-consing. Every instruction gets a key built from its operator and operands. Asking for the
 *      same key returns the existing register, so cos(u) is computed once however often it appears.
 *   2. Batching. Each instruction runs over a whole block of points before the next one starts. The
 *      cost of dispatching on the opcode is paid once per block rather than once per point, and the
 *      inner loops are plain arithmetic on typed arrays, which JavaScript engines compile well.
 *
 *   3. Grid structure. On a (u, v) grid, cos(u) has one value per column, not one per point. Each
 *      instruction records which variables it depends on, and `evaluateGrid` repeats only what changes
 *      from row to row. A torus on a 128 x 128 grid then needs 129 cosines of u instead of 16,641.
 *
 * Nothing here generates code from strings, so it also works under a strict content security policy.
 */
import { CONSTANTS, FormulaError } from './parser.js';

const BLOCK = 256;

export const jetSize = (n, order) => 1 + (order >= 1 ? n : 0) + (order >= 2 ? (n * (n + 1)) / 2 : 0);

/** Index of the second derivative with respect to variables i and j. */
export function hessianIndex(n, i, j) {
  if (i > j) [i, j] = [j, i];
  return 1 + n + i * n - (i * (i - 1)) / 2 + (j - i);
}

/**
 * phi(x) for the less common operations, writing phi, phi' and phi'' into d. The chain rule in `unary` below
 * needs nothing else.
 */
const UNARY = {
  tan: (x, d) => { const t = Math.tan(x); d[0] = t; d[1] = 1 + t * t; d[2] = 2 * t * d[1]; },
  asin: (x, d) => { const s = 1 - x * x; d[0] = Math.asin(x); d[1] = 1 / Math.sqrt(s); d[2] = (x * d[1]) / s; },
  acos: (x, d) => { const s = 1 - x * x; d[0] = Math.acos(x); d[1] = -1 / Math.sqrt(s); d[2] = (x * d[1]) / s; },
  atan: (x, d) => { d[0] = Math.atan(x); d[1] = 1 / (1 + x * x); d[2] = -2 * x * d[1] * d[1]; },
  sinh: (x, d) => { d[0] = Math.sinh(x); d[1] = Math.cosh(x); d[2] = d[0]; },
  cosh: (x, d) => { d[0] = Math.cosh(x); d[1] = Math.sinh(x); d[2] = d[0]; },
  tanh: (x, d) => { const t = Math.tanh(x); d[0] = t; d[1] = 1 - t * t; d[2] = -2 * t * d[1]; },
  log: (x, d) => { d[0] = Math.log(x); d[1] = x > 0 ? 1 / x : NaN; d[2] = -d[1] * d[1]; },
  // |x| has a corner at 0: the value exists there, the derivative does not.
  abs: (x, d) => { d[0] = Math.abs(x); d[1] = x > 0 ? 1 : x < 0 ? -1 : NaN; d[2] = x === 0 ? NaN : 0; },
};

/**
 * The same rules for whole batches, for the operations that take most of the time. A loop with the function
 * written into it runs several times faster than one that calls a rule for each number, and it computes no
 * derivative that was not asked for. Each writes phi, phi' and phi'' into f, d and e.
 */
const BATCH = {
  sin(x, f, d, e, count, order) {
    for (let i = 0; i < count; i++) f[i] = Math.sin(x[i]);
    if (order > 0) for (let i = 0; i < count; i++) d[i] = Math.cos(x[i]);
    if (order > 1) for (let i = 0; i < count; i++) e[i] = -f[i];
  },
  cos(x, f, d, e, count, order) {
    for (let i = 0; i < count; i++) f[i] = Math.cos(x[i]);
    if (order > 0) for (let i = 0; i < count; i++) d[i] = -Math.sin(x[i]);
    if (order > 1) for (let i = 0; i < count; i++) e[i] = -f[i];
  },
  exp(x, f, d, e, count, order) {
    for (let i = 0; i < count; i++) f[i] = Math.exp(x[i]);
    if (order > 0) for (let i = 0; i < count; i++) d[i] = e[i] = f[i];
  },
  sqrt(x, f, d, e, count, order) {
    for (let i = 0; i < count; i++) f[i] = Math.sqrt(x[i]);
    if (order > 0) for (let i = 0; i < count; i++) { d[i] = 0.5 / f[i]; e[i] = (-0.5 * d[i]) / x[i]; }
  },
  reciprocal(x, f, d, e, count, order) {
    for (let i = 0; i < count; i++) f[i] = 1 / x[i];
    if (order > 0) for (let i = 0; i < count; i++) { d[i] = -f[i] * f[i]; e[i] = 2 * f[i] * f[i] * f[i]; }
  },
};

/** Powers that need no logarithm: x^2, x^3, and x^1.5, which every inverse-square law contains. */
const POWERS = {
  2: (x, f, count) => { for (let i = 0; i < count; i++) f[i] = x[i] * x[i]; },
  3: (x, f, count) => { for (let i = 0; i < count; i++) f[i] = x[i] * x[i] * x[i]; },
  1.5: (x, f, count) => { for (let i = 0; i < count; i++) f[i] = x[i] * Math.sqrt(x[i]); },
};

/** x^p for a power p that does not vary. Coefficients that vanish are kept at exactly 0, so x^1 and x^2 are smooth at 0. */
const powerRule = (p) => (x, f, d, e, count, order) => {
  if (POWERS[p]) POWERS[p](x, f, count);
  else for (let i = 0; i < count; i++) f[i] = Math.pow(x[i], p);
  if (order < 1) return;
  for (let i = 0; i < count; i++) {
    if (x[i] !== 0) { // one division costs far less than another call to pow
      d[i] = (p * f[i]) / x[i];
      e[i] = ((p - 1) * d[i]) / x[i];
    } else {
      d[i] = p === 0 ? 0 : p * Math.pow(0, p - 1);
      e[i] = p === 0 || p === 1 ? 0 : p * (p - 1) * Math.pow(0, p - 2);
    }
  }
};

/** Any other operation: call its rule for each number. */
const oneByOne = (rule) => (x, f, d, e, count) => {
  for (let i = 0; i < count; i++) {
    rule(x[i], scratch);
    f[i] = scratch[0]; d[i] = scratch[1]; e[i] = scratch[2];
  }
};
const RULES = { ...BATCH, ...Object.fromEntries(Object.entries(UNARY).map(([name, rule]) => [name, oneByOne(rule)])) };

class TapeBuilder {
  constructor(variables, parameters) {
    this.variables = variables;
    this.parameters = parameters;
    this.code = [];
    this.known = new Map();
  }

  emit(op, a = -1, b = -1, extra = null) {
    const key = `${op}|${a}|${b}|${extra}`;
    let register = this.known.get(key);
    if (register === undefined) {
      register = this.code.length;
      // Bit i is set when the instruction depends on variable i.
      const mask = op === 'var' ? 1 << extra : (a >= 0 ? this.code[a].mask : 0) | (b >= 0 ? this.code[b].mask : 0);
      this.code.push({ op, a, b, extra, mask });
      this.known.set(key, register);
    }
    return register;
  }

  build(node) {
    switch (node.op) {
      case 'num': return this.emit('const', -1, -1, node.value);
      case 'var': {
        const variable = this.variables.indexOf(node.name);
        if (variable >= 0) return this.emit('var', -1, -1, variable);
        if (Object.hasOwn(CONSTANTS, node.name)) return this.emit('const', -1, -1, CONSTANTS[node.name]);
        const parameter = this.parameters.indexOf(node.name);
        if (parameter >= 0) return this.emit('param', -1, -1, parameter);
        throw new FormulaError(`Unknown name “${node.name}”`, node.start);
      }
      case 'neg': return this.emit('neg', this.build(node.args[0]));
      case 'call': return this.emit(node.name, this.build(node.args[0]));
      case 'div': return this.emit('mul', this.build(node.args[0]), this.emit('reciprocal', this.build(node.args[1])));
      case 'pow': return this.power(this.build(node.args[0]), this.build(node.args[1]));
      case 'add': case 'mul': {
        // Commutative, so order the operands: a+b and b+a then share one register.
        const [a, b] = node.args.map((x) => this.build(x)).sort((x, y) => x - y);
        return this.emit(node.op, a, b);
      }
      case 'sub': return this.emit('sub', this.build(node.args[0]), this.build(node.args[1]));
      default: throw new Error(`Unknown syntax node ${node.op}`);
    }
  }

  power(base, exponent) {
    // A fixed exponent allows negative bases, as in (-2)^3. A varying one is defined as exp(b log a).
    if (this.code[exponent].mask === 0) return this.emit('powc', base, exponent);
    return this.emit('exp', this.emit('mul', ...[exponent, this.emit('log', base)].sort((x, y) => x - y)));
  }
}

export class Program {
  /**
   * @param {object[]} trees one tree per output
   * @param {string[]} variables names that are differentiated against, in jet order
   * @param {string[]} parameters names held constant during a call
   */
  constructor(trees, variables, parameters = []) {
    const builder = new TapeBuilder(variables, parameters);
    this.outputs = trees.map((tree) => builder.build(tree));
    this.code = builder.code;
    this.variables = variables;
    this.parameters = parameters;
    this.workspaces = new Map();
  }

  /**
   * Evaluate at `count` points.
   * @param {ArrayLike<number>[]} inputs one array of coordinates per variable
   * @param {ArrayLike<number>} values parameter values, in the order given at construction
   * @param {number} count
   * @param {0|1|2} order highest derivative wanted
   * @returns {Float64Array[][]} result[output][component][point]
   */
  evaluate(inputs, values, count, order = 0) {
    const n = this.variables.length;
    const size = jetSize(n, order);
    const result = this.outputs.map(() => Array.from({ length: size }, () => new Float64Array(count)));
    // Following a flow line asks for a few points at a time, so do not fill a whole block for them.
    const block = Math.min(BLOCK, 2 ** Math.ceil(Math.log2(count || 1)));
    const registers = this.#workspace(size, block);

    // Constants, parameters and anything built only from them are the same at every point: do them once.
    for (let start = 0; start < count; start += block) {
      const length = Math.min(block, count - start);
      for (let i = 0; i < this.code.length; i++) {
        const step = this.code[i];
        if (start > 0 && step.mask === 0) continue;
        execute(step, registers, i, step.mask === 0 ? block : length, inputs, values, start, n, order, size);
      }
      this.outputs.forEach((register, output) => {
        for (let c = 0; c < size; c++) {
          const source = registers[register][c];
          result[output][c].set(length === block ? source : source.subarray(0, length), start);
        }
      });
    }
    return result;
  }

  /**
   * Evaluate a two-variable program on the grid us x vs, stored row by row (first variable fastest).
   * Gives the same numbers as `evaluate` on the expanded grid.
   */
  evaluateGrid(us, vs, values, order = 0) {
    const width = us.length;
    const count = width * vs.length;
    const size = jetSize(2, order);
    const result = this.outputs.map(() => Array.from({ length: size }, () => new Float64Array(count)));
    const registers = this.#workspace(size, width);
    const inputs = [us, null];

    for (let row = 0; row < vs.length; row++) {
      inputs[1] = [vs[row]];
      for (let i = 0; i < this.code.length; i++) {
        const step = this.code[i];
        if (step.mask < 2) { // constant, or a function of u alone: the same in every row
          if (row === 0) execute(step, registers, i, width, inputs, values, 0, 2, order, size);
        } else if (step.mask === 2) { // a function of v alone: one value for the whole row
          execute(step, registers, i, 1, inputs, values, 0, 2, order, size);
          for (const component of registers[i]) component.fill(component[0]);
        } else execute(step, registers, i, width, inputs, values, 0, 2, order, size);
      }
      this.outputs.forEach((register, output) => {
        for (let c = 0; c < size; c++) result[output][c].set(registers[register][c], row * width);
      });
    }
    return result;
  }

  /** Evaluate at one point. Returns one jet (Float64Array) per output. */
  at(point, values, order = 0) {
    const jets = this.evaluate(point.map((x) => [x]), values, 1, order);
    return jets.map((components) => Float64Array.from(components, (column) => column[0]));
  }

  /** Registers are kept between calls, so dragging a slider does not allocate them again. */
  #workspace(size, width) {
    const key = `${size}/${width}`;
    let registers = this.workspaces.get(key);
    if (!registers) {
      if (this.workspaces.size >= 24) this.workspaces.clear();
      registers = this.code.map(() => Array.from({ length: size }, () => new Float64Array(width)));
      this.workspaces.set(key, registers);
    }
    return registers;
  }
}

const scratch = new Float64Array(3);

function execute({ op, a, b, extra, mask }, registers, target, count, inputs, values, start, n, order, size) {
  const out = registers[target];
  const A = registers[a];
  const B = registers[b];
  switch (op) {
    case 'const': case 'param': {
      out[0].fill(op === 'const' ? extra : values[extra]);
      for (let c = 1; c < size; c++) out[c].fill(0);
      return;
    }
    case 'var': {
      const source = inputs[extra];
      for (let p = 0; p < count; p++) out[0][p] = source[start + p];
      for (let c = 1; c < size; c++) out[c].fill(c === 1 + extra ? 1 : 0);
      return;
    }
    case 'neg':
      for (let c = 0; c < size; c++) { const x = A[c], z = out[c]; for (let p = 0; p < count; p++) z[p] = -x[p]; }
      return;
    case 'add':
      for (let c = 0; c < size; c++) { const x = A[c], y = B[c], z = out[c]; for (let p = 0; p < count; p++) z[p] = x[p] + y[p]; }
      return;
    case 'sub':
      for (let c = 0; c < size; c++) { const x = A[c], y = B[c], z = out[c]; for (let p = 0; p < count; p++) z[p] = x[p] - y[p]; }
      return;
    case 'mul': return multiply(A, B, out, count, n, order);
    case 'powc': return unary(powerRule(B[0][0]), A, out, count, mask ? n : 0, mask ? order : 0, size);
    default: return unary(RULES[op], A, out, count, mask ? n : 0, mask ? order : 0, size);
  }
}

/** Product rule: (fg)_i = f_i g + f g_i and (fg)_ij = f_ij g + f_i g_j + f_j g_i + f g_ij. */
function multiply(A, B, out, count, n, order) {
  const f = A[0], g = B[0], value = out[0];
  for (let p = 0; p < count; p++) value[p] = f[p] * g[p];
  if (order < 1) return;
  for (let i = 1; i <= n; i++) {
    const fi = A[i], gi = B[i], z = out[i];
    for (let p = 0; p < count; p++) z[p] = fi[p] * g[p] + f[p] * gi[p];
  }
  if (order < 2) return;
  let c = n + 1;
  for (let i = 1; i <= n; i++) {
    for (let j = i; j <= n; j++, c++) {
      const fi = A[i], fj = A[j], gi = B[i], gj = B[j], fij = A[c], gij = B[c], z = out[c];
      for (let p = 0; p < count; p++) z[p] = fij[p] * g[p] + fi[p] * gj[p] + fj[p] * gi[p] + f[p] * gij[p];
    }
  }
}

let first = new Float64Array(BLOCK);
let second = new Float64Array(BLOCK);

/** Chain rule: phi(f)_i = phi' f_i and phi(f)_ij = phi'' f_i f_j + phi' f_ij. */
function unary(rule, A, out, count, n, order, size) {
  if (count > first.length) { first = new Float64Array(count); second = new Float64Array(count); }
  rule(A[0], out[0], first, second, count, order);
  // A constant argument has zero derivatives even where phi' is undefined, such as sqrt(0).
  if (n === 0) { for (let c = 1; c < size; c++) out[c].fill(0); return; }
  if (order < 1) return;
  for (let i = 1; i <= n; i++) {
    const fi = A[i], z = out[i];
    for (let p = 0; p < count; p++) z[p] = first[p] * fi[p];
  }
  if (order < 2) return;
  let c = n + 1;
  for (let i = 1; i <= n; i++) {
    for (let j = i; j <= n; j++, c++) {
      const fi = A[i], fj = A[j], fij = A[c], z = out[c];
      for (let p = 0; p < count; p++) z[p] = second[p] * fi[p] * fj[p] + first[p] * fij[p];
    }
  }
}
