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
 *   4. Derivatives that are always 0. cos(u) has no derivative along v, and u no second derivative at all. Which
 *      components of a jet can differ from 0 follows from the instructions alone, so it is worked out once. The
 *      others are never computed, added or multiplied. For a product of a function of u and a function of v,
 *      6 multiplications are left out of 15.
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

/** The variables i <= j that component c of a jet is differentiated by, for each second derivative. */
const pairs = new Map();
function secondDerivatives(n) {
  if (!pairs.has(n)) {
    const list = [];
    for (let i = 1; i <= n; i++) for (let j = i; j <= n; j++) list.push([i, j]);
    pairs.set(n, list);
  }
  return pairs.get(n);
}

/**
 * Which components of an instruction's jet can differ from 0, as bits, from those of its operands: the sum,
 * product and chain rules, asking only whether any term is left.
 */
function liveComponents(op, a, b, variable, n) {
  if (op === 'const' || op === 'param') return 1;
  if (op === 'var') return 1 | (1 << (1 + variable));
  if (op === 'neg') return a;
  if (op === 'add' || op === 'sub') return a | b;
  const has = (live, c) => (live >> c) & 1;
  const product = op === 'mul';
  let live = product ? a | b : a; // the value and the first derivatives
  secondDerivatives(n).forEach(([i, j], k) => {
    const c = 1 + n + k;
    const crossed = product ? (has(a, i) & has(b, j)) | (has(a, j) & has(b, i)) : has(a, i) & has(a, j);
    if (crossed) live |= 1 << c;
  });
  return live;
}

const LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];

/** x! for every x that is not a negative whole number, as Γ(x + 1). Whole numbers come out exact. */
export function factorial(x) {
  if (Number.isInteger(x)) {
    if (x < 0) return NaN;
    if (x > 170) return Infinity;
    let product = 1;
    for (let i = 2; i <= x; i++) product *= i;
    return product;
  }
  if (x < -0.5) return Math.PI / (Math.sin(-Math.PI * x) * factorial(-x - 1)); // reflection: x! (-x-1)! = π / sin(-πx)
  const t = x + 7.5;
  const series = LANCZOS.reduce((total, c, i) => (i ? total + c / (x + i) : c));
  return Math.sqrt(2 * Math.PI) * t ** (x + 0.5) * Math.exp(-t) * series;
}

/** The derivative of log Γ, and the derivative of that, from their asymptotic series. */
function digamma(x) {
  let first = 0, second = 0;
  for (; x < 8; x++) { first -= 1 / x; second += 1 / (x * x); }
  const r = 1 / (x * x);
  return [first + Math.log(x) - 0.5 / x - r * (1 / 12 - r * (1 / 120 - r * (1 / 252 - r / 240))),
    second + 1 / x + r / 2 + (r / x) * (1 / 6 - r * (1 / 30 - r * (1 / 42 - r / 30)))];
}

function factorialRule(x, d) {
  const value = factorial(x), [first, second] = digamma(x + 1);
  d[0] = value; d[1] = value * first; d[2] = value * (first * first + second);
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
  // Steps are flat, and have no derivative where they jump.
  floor: (x, d) => { d[0] = Math.floor(x); d[1] = d[2] = x === d[0] ? NaN : 0; },
  ceil: (x, d) => { d[0] = Math.ceil(x); d[1] = d[2] = x === d[0] ? NaN : 0; },
  round: (x, d) => { d[0] = Math.round(x); d[1] = d[2] = x - Math.floor(x) === 0.5 ? NaN : 0; },
  sign: (x, d) => { d[0] = Math.sign(x); d[1] = d[2] = x === 0 ? NaN : 0; },
  factorial: (x, d) => factorialRule(x, d),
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
      const live = liveComponents(op, this.code[a]?.live, this.code[b]?.live, extra, this.variables.length);
      this.code.push({ op, a, b, extra, mask, live });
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
   * @param {Float64Array[][]} [result] an earlier result of this program for the same count and order, to overwrite
   * @returns {Float64Array[][]} result[output][component][point]
   */
  evaluate(inputs, values, count, order = 0, result = this.#result(jetSize(this.variables.length, order), count)) {
    const n = this.variables.length;
    const size = jetSize(n, order);
    // Following a flow line asks for a few points at a time, so do not fill a whole block for them.
    const block = Math.min(BLOCK, 2 ** Math.ceil(Math.log2(count || 1)));
    const registers = this.#workspace(size, block);

    // Constants, parameters and anything built only from them are the same at every point: do them once.
    for (let start = 0; start < count; start += block) {
      const length = Math.min(block, count - start);
      for (let i = 0; i < this.code.length; i++) {
        const step = this.code[i];
        if (start > 0 && step.mask === 0) continue;
        execute(step, this.code, registers, i, step.mask === 0 ? block : length, inputs, values, start, n, order, size);
      }
      this.outputs.forEach((register, output) => {
        const { live } = this.code[register];
        for (let c = 0; c < size; c++) {
          if (!((live >> c) & 1)) continue;
          const source = registers[register][c], target = result[output][c];
          if (length === block) target.set(source, start);
          else for (let p = 0; p < length; p++) target[start + p] = source[p];
        }
      });
    }
    return result;
  }

  /**
   * Evaluate a two-variable program on the grid us x vs, stored row by row (first variable fastest).
   * Gives the same numbers as `evaluate` on the expanded grid, and may overwrite an earlier result in the same way.
   */
  evaluateGrid(us, vs, values, order = 0, result = this.#result(jetSize(2, order), us.length * vs.length)) {
    const width = us.length;
    if (width === 1) return this.evaluate([new Float64Array(vs.length).fill(us[0]), vs], values, vs.length, order, result); // one long batch
    const size = jetSize(2, order);
    const registers = this.#workspace(size, width);
    const inputs = [us, null];

    for (let row = 0; row < vs.length; row++) {
      inputs[1] = [vs[row]];
      for (let i = 0; i < this.code.length; i++) {
        const step = this.code[i];
        if (step.mask < 2) { // constant, or a function of u alone: the same in every row
          if (row === 0) execute(step, this.code, registers, i, width, inputs, values, 0, 2, order, size);
        } else if (step.mask === 2) { // a function of v alone: one value for the whole row
          execute(step, this.code, registers, i, 1, inputs, values, 0, 2, order, size);
          for (let c = 0; c < size; c++) if ((step.live >> c) & 1) registers[i][c].fill(registers[i][c][0]);
        } else execute(step, this.code, registers, i, width, inputs, values, 0, 2, order, size);
      }
      this.outputs.forEach((register, output) => {
        const { live } = this.code[register];
        for (let c = 0; c < size; c++) if ((live >> c) & 1) result[output][c].set(registers[register][c], row * width);
      });
    }
    return result;
  }

  /** Evaluate at one point. Returns one jet (Float64Array) per output. */
  at(point, values, order = 0) {
    const jets = this.evaluate(point.map((x) => [x]), values, 1, order);
    return jets.map((components) => Float64Array.from(components, (column) => column[0]));
  }

  /** New arrays start at 0, which is already right for every component that is always 0. */
  #result(size, count) { return this.outputs.map(() => Array.from({ length: size }, () => new Float64Array(count))); }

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

/** Components that are always 0 are not touched: registers start at 0 and stay so. */
function execute({ op, a, b, extra, live }, code, registers, target, count, inputs, values, start, n, order, size) {
  const out = registers[target];
  const A = registers[a], B = registers[b];
  const inA = a < 0 ? 0 : code[a].live, inB = b < 0 ? 0 : code[b].live;
  switch (op) {
    case 'const': out[0].fill(extra); return;
    case 'param': out[0].fill(values[extra]); return;
    case 'var': {
      const source = inputs[extra], z = out[0];
      for (let p = 0; p < count; p++) z[p] = source[start + p];
      if (order > 0) out[1 + extra].fill(1);
      return;
    }
    case 'neg':
      for (let c = 0; c < size; c++) if ((live >> c) & 1) scaled(-1, A[c], out[c], count);
      return;
    case 'add': case 'sub': {
      const sign = op === 'add' ? 1 : -1;
      for (let c = 0; c < size; c++) {
        const left = (inA >> c) & 1, right = (inB >> c) & 1;
        if (left && right) combined(A[c], sign, B[c], out[c], count);
        else if (left) scaled(1, A[c], out[c], count);
        else if (right) scaled(sign, B[c], out[c], count);
      }
      return;
    }
    case 'mul': return multiply(A, B, inA, inB, live, out, count, n, order);
    default: return unary(op === 'powc' ? powerRule(B[0][0]) : RULES[op], A, inA, live, out, count, n, order);
  }
}

function scaled(factor, x, z, count) { for (let p = 0; p < count; p++) z[p] = factor * x[p]; }
function combined(x, factor, y, z, count) { for (let p = 0; p < count; p++) z[p] = x[p] + factor * y[p]; }
function product(x, y, z, count) { for (let p = 0; p < count; p++) z[p] = x[p] * y[p]; }
function addProduct(x, y, z, count) { for (let p = 0; p < count; p++) z[p] += x[p] * y[p]; }
function twoProducts(x, y, s, t, z, count) { for (let p = 0; p < count; p++) z[p] = x[p] * y[p] + s[p] * t[p]; }

/** Product rule: (fg)_i = f_i g + f g_i and (fg)_ij = f_ij g + f_i g_j + f_j g_i + f g_ij. */
function multiply(A, B, inA, inB, live, out, count, n, order) {
  const f = A[0], g = B[0];
  product(f, g, out[0], count);
  if (order < 1) return;
  for (let i = 1; i <= n; i++) {
    const left = (inA >> i) & 1, right = (inB >> i) & 1;
    if (left && right) twoProducts(A[i], g, f, B[i], out[i], count);
    else if (left) product(A[i], g, out[i], count);
    else if (right) product(f, B[i], out[i], count);
  }
  if (order < 2) return;
  let c = n + 1;
  for (let i = 1; i <= n; i++) {
    for (let j = i; j <= n; j++, c++) {
      if (!((live >> c) & 1)) continue;
      const fi = A[i], fj = A[j], gi = B[i], gj = B[j], fij = A[c], gij = B[c], z = out[c];
      const terms = ((inA >> c) & 1) | (((inA >> i) & (inB >> j) & 1) << 1) | (((inA >> j) & (inB >> i) & 1) << 2) | (((inB >> c) & 1) << 3);
      if (terms === 15) {
        for (let p = 0; p < count; p++) z[p] = fij[p] * g[p] + fi[p] * gj[p] + fj[p] * gi[p] + f[p] * gij[p];
        continue;
      }
      let write = product;
      if (terms & 1) { write(fij, g, z, count); write = addProduct; }
      if (terms & 2) { write(fi, gj, z, count); write = addProduct; }
      if (terms & 4) { write(fj, gi, z, count); write = addProduct; }
      if (terms & 8) write(f, gij, z, count);
    }
  }
}

let first = new Float64Array(BLOCK);
let second = new Float64Array(BLOCK);

/** Chain rule: phi(f)_i = phi' f_i and phi(f)_ij = phi'' f_i f_j + phi' f_ij. */
function unary(rule, A, inA, live, out, count, n, order) {
  if (count > first.length) { first = new Float64Array(count); second = new Float64Array(count); }
  // Without a live derivative the argument is constant. Its derivatives are 0 even where phi' is undefined, as for sqrt(0).
  if (live === 1) order = 0;
  rule(A[0], out[0], first, second, count, order);
  if (order < 1) return;
  for (let i = 1; i <= n; i++) if ((inA >> i) & 1) product(first, A[i], out[i], count);
  if (order < 2) return;
  let c = n + 1;
  for (let i = 1; i <= n; i++) {
    for (let j = i; j <= n; j++, c++) {
      if (!((live >> c) & 1)) continue;
      const fi = A[i], fj = A[j], fij = A[c], z = out[c];
      if (!((inA >> c) & 1)) for (let p = 0; p < count; p++) z[p] = second[p] * fi[p] * fj[p];
      else if (!((inA >> i) & (inA >> j) & 1)) product(first, fij, z, count);
      else for (let p = 0; p < count; p++) z[p] = second[p] * fi[p] * fj[p] + first[p] * fij[p];
    }
  }
}
