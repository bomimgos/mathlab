/**
 * Derivative formulas: differentiate a syntax tree and simplify the result enough to read.
 *
 * The app never computes numbers from these formulas; jets in program.js do that. The two methods share
 * no derivative code, so the tests use each to check the other.
 *
 * Differentiation itself is a handful of rules. The work is in simplification, because applying the
 * rules literally gives results such as 0*cos(u) + 1*(-sin(u)). Expressions are therefore kept in a
 * normal form in which equal things look equal:
 *
 *   { kind: 'num', n, d }          the number n/d
 *   { kind: 'sym', name }
 *   { kind: 'fn',  name, arg }
 *   { kind: 'pow', base, exp }     roots are powers of 1/2, quotients are powers of -1
 *   { kind: 'prod', c, factors }   c is a number; no factor is a number or product; bases are distinct
 *   { kind: 'sum', terms }         no term is a sum; terms differ in more than their number
 *
 * Only the functions sum, prod, pow and fn below create these, and each returns a simplified result when
 * given simplified parts. Every node has a `key`, a text that is equal exactly when the nodes are.
 */

const node = (kind, key, fields) => ({ kind, key, ...fields });

function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return Math.abs(a);
}

/** Fractions stay exact while both parts are whole. Decimals typed by a person stay decimals. */
export function num(n, d = 1) {
  if (d < 0) [n, d] = [-n, -d];
  if (Number.isSafeInteger(n) && Number.isSafeInteger(d) && d !== 0) {
    const common = gcd(n, d) || 1;
    [n, d] = [n / common, d / common];
  } else [n, d] = [n / d, 1];
  if (n === 0) n = 0; // no negative zero
  return node('num', `${n}/${d}`, { n, d });
}
const ZERO = num(0), ONE = num(1), TWO = num(2), MINUS = num(-1), HALF = num(1, 2);
const times = (a, b) => num(a.n * b.n, a.d * b.d);
const plus = (a, b) => num(a.n * b.d + b.n * a.d, a.d * b.d);
const isNumber = (x, n) => x.kind === 'num' && (n === undefined || (x.n === n && x.d === 1));
const isWhole = (x) => x.kind === 'num' && x.d === 1 && Number.isInteger(x.n);

export const sym = (name) => node('sym', name, { name });

/** Split a term into its number and the rest: 3*u*v -> [3, u*v]. */
export function split(term) {
  if (term.kind === 'num') return [term, ONE];
  if (term.kind !== 'prod') return [ONE, term];
  return [term.c, product(ONE, term.factors)];
}

function product(c, factors) {
  if (isNumber(c, 0)) return ZERO;
  if (!factors.length) return c;
  if (isNumber(c, 1) && factors.length === 1) return factors[0];
  return node('prod', `(${c.key}*${factors.map((x) => x.key).join('*')})`, { c, factors });
}

/** Reading order inside a product: constants, letters, brackets, then functions. */
const rank = (x) => {
  const base = x.kind === 'pow' ? x.base : x;
  if (base.kind === 'sym') return base.name === 'pi' ? 0 : 1;
  return base.kind === 'sum' ? 2 : 3;
};
const byRank = (a, b) => rank(a) - rank(b) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

export function prod(...items) {
  let c = ONE;
  const powers = new Map(); // base key -> [base, exponents]
  const visit = (x) => {
    if (x.kind === 'num') c = times(c, x);
    else if (x.kind === 'prod') { c = times(c, x.c); x.factors.forEach(visit); }
    else {
      const [base, exp] = x.kind === 'pow' ? [x.base, x.exp] : x.kind === 'fn' && x.name === 'exp' ? [E, x.arg] : [x, ONE];
      if (!powers.has(base.key)) powers.set(base.key, [base, []]);
      powers.get(base.key)[1].push(exp);
    }
  };
  items.forEach(visit);
  if (isNumber(c, 0)) return ZERO;
  const factors = [];
  let again = false;
  for (const [base, exps] of powers.values()) {
    const x = pow(base, sum(...exps));
    if (x.kind === 'num' || x.kind === 'prod') again = true;
    if (!isNumber(x, 1)) factors.push(x);
  }
  if (again) return prod(c, ...factors);
  return product(c, factors.sort(byRank));
}

export function sum(...items) {
  const terms = new Map(); // key without the number -> [number, rest]
  const visit = (x) => {
    if (x.kind === 'sum') return x.terms.forEach(visit);
    const [c, rest] = split(x);
    // -(u + v) inside a sum is spread out, so that it can cancel against other terms.
    if (rest.kind === 'sum') return rest.terms.forEach((term) => visit(prod(c, term)));
    const old = terms.get(rest.key);
    terms.set(rest.key, [old ? plus(old[0], c) : c, rest]);
  };
  items.forEach(visit);
  for (const [key, [c]] of terms) if (isNumber(c, 0)) terms.delete(key);
  if (joinSquares(terms)) return sum(...[...terms.values()].map(([c, rest]) => prod(c, rest)));

  const list = [...terms.values()].map(([c, rest]) => prod(c, rest));
  if (!list.length) return ZERO;
  if (list.length === 1) return list[0];
  return node('sum', `(${list.map((x) => x.key).sort().join('+')})`, { terms: list });
}

/** Use sin^2 + cos^2 = 1 and cosh^2 - sinh^2 = 1 on two terms that agree in everything else. */
function joinSquares(terms) {
  for (const [key, [c, rest]] of terms) {
    for (const factor of rest.kind === 'prod' ? rest.factors : [rest]) {
      const square = factor.kind === 'pow' && isNumber(factor.exp, 2) && factor.base.kind === 'fn' && factor.base;
      if (!square || (square.name !== 'sin' && square.name !== 'sinh')) continue;
      const [partner, sign] = square.name === 'sin' ? ['cos', ONE] : ['cosh', MINUS];
      const others = prod(rest, pow(square, num(-2)));
      const match = prod(others, pow(fn(partner, square.arg), TWO));
      const found = terms.get(match.key);
      // c*sin^2 + c*cos^2 = c, and c*sinh^2 - c*cosh^2 = -c.
      if (!found || times(found[0], sign).key !== c.key) continue;
      terms.delete(key);
      terms.delete(match.key);
      const joined = split(others);
      const value = times(times(c, sign), joined[0]);
      const old = terms.get(joined[1].key);
      terms.set(joined[1].key, [old ? plus(old[0], value) : value, joined[1]]);
      return true;
    }
  }
  return false;
}

export function pow(base, exp) {
  if (isNumber(exp, 0)) return ONE;
  if (isNumber(exp, 1)) return base;
  if (base.key === 'e') return fn('exp', exp);
  if (isNumber(base, 1)) return ONE;
  if (base.kind === 'num' && isWhole(exp) && Math.abs(exp.n) <= 20 && base.n !== 0) {
    const size = Math.abs(exp.n), result = [base.n ** size, base.d ** size];
    if (result.every((x) => Number.isSafeInteger(x) || !Number.isInteger(base.n))) return exp.n > 0 ? num(...result) : num(result[1], result[0]);
  }
  // (x^a)^b = x^(ab) and (xy)^b = x^b y^b hold for every x and y only when b is whole.
  if (isWhole(exp)) {
    if (base.kind === 'pow') return pow(base.base, prod(base.exp, exp));
    if (base.kind === 'fn' && base.name === 'exp') return fn('exp', prod(base.arg, exp));
    if (base.kind === 'prod') return prod(pow(base.c, exp), ...base.factors.map((x) => pow(x, exp)));
  }
  return node('pow', `${base.key}^${exp.key}`, { base, exp });
}

const ODD = new Set(['sin', 'tan', 'asin', 'atan', 'sinh', 'tanh']);
const EVEN = new Set(['cos', 'cosh', 'abs']);
const AT_ZERO = { sin: ZERO, tan: ZERO, asin: ZERO, atan: ZERO, sinh: ZERO, tanh: ZERO, cos: ONE, cosh: ONE, exp: ONE, abs: ZERO };

export function fn(name, arg) {
  if (name === 'sqrt') return pow(arg, HALF);
  if (isNumber(arg, 0) && AT_ZERO[name]) return AT_ZERO[name];
  if (name === 'log' && isNumber(arg, 1)) return ZERO;
  if (name === 'log' && arg.key === 'e') return ONE;
  if (name === 'exp' && isNumber(arg, 1)) return E;
  // Take a minus sign out: sin(-x) = -sin(x), cos(-x) = cos(x).
  if ((ODD.has(name) || EVEN.has(name)) && split(arg)[0].n < 0) {
    const flipped = fn(name, prod(MINUS, arg));
    return ODD.has(name) ? prod(MINUS, flipped) : flipped;
  }
  return node('fn', `${name}(${arg.key})`, { name, arg });
}
const E = sym('e');

const reciprocal = (x) => pow(x, MINUS);
const negative = (x) => prod(MINUS, x);

/** Syntax tree from parser.js -> normal form. */
export function fromTree(tree) {
  const args = tree.args?.map(fromTree);
  switch (tree.op) {
    case 'num': return num(tree.value);
    case 'var': return sym(tree.name);
    case 'neg': return negative(args[0]);
    case 'add': return sum(...args);
    case 'sub': return sum(args[0], negative(args[1]));
    case 'mul': return prod(...args);
    case 'div': return prod(args[0], reciprocal(args[1]));
    case 'pow': return pow(...args);
    case 'call': return fn(tree.name, args[0]);
    default: throw new Error(`Unknown syntax node ${tree.op}`);
  }
}

/** Derivatives of the one-variable functions, as formulas in their argument x. */
const RULES = {
  sin: (x) => fn('cos', x),
  cos: (x) => negative(fn('sin', x)),
  tan: (x) => pow(fn('cos', x), num(-2)),
  asin: (x) => pow(sum(ONE, negative(pow(x, TWO))), num(-1, 2)),
  acos: (x) => negative(pow(sum(ONE, negative(pow(x, TWO))), num(-1, 2))),
  atan: (x) => reciprocal(sum(ONE, pow(x, TWO))),
  sinh: (x) => fn('cosh', x),
  cosh: (x) => fn('sinh', x),
  tanh: (x) => pow(fn('cosh', x), num(-2)),
  exp: (x) => fn('exp', x),
  log: (x) => reciprocal(x),
  abs: (x) => prod(x, reciprocal(fn('abs', x))),
  floor: () => ZERO, ceil: () => ZERO, round: () => ZERO, sign: () => ZERO, // wherever they have a derivative at all
};

export function differentiate(x, name) {
  switch (x.kind) {
    case 'num': return ZERO;
    case 'sym': return x.name === name ? ONE : ZERO;
    case 'sum': return sum(...x.terms.map((term) => differentiate(term, name)));
    case 'prod': // each factor changes in turn while the others hold still
      return sum(...x.factors.map((factor, i) => prod(x.c, differentiate(factor, name), ...x.factors.filter((_, j) => j !== i))));
    case 'fn': { // chain rule
      const inner = differentiate(x.arg, name);
      if (isNumber(inner, 0)) return ZERO;
      if (!RULES[x.name]) throw new Error(`There is no formula for the derivative of ${x.name} here`);
      return prod(RULES[x.name](x.arg), inner);
    }
    case 'pow': {
      const { base, exp } = x;
      const db = differentiate(base, name), de = differentiate(exp, name);
      const fromBase = isNumber(db, 0) ? ZERO : prod(exp, pow(base, sum(exp, MINUS)), db);
      const fromExp = isNumber(de, 0) ? ZERO : prod(x, fn('log', base), de);
      return sum(fromBase, fromExp);
    }
    default: throw new Error(`Unknown node ${x.kind}`);
  }
}

/** Number of parts, for deciding whether a formula is short enough to be worth showing. */
export function formulaSize(x) {
  const children = { sum: x.terms, prod: x.factors, fn: [x.arg], pow: [x.base, x.exp] }[x.kind] ?? [];
  return 1 + children.reduce((total, child) => total + formulaSize(child), 0);
}

/** Normal form -> syntax tree, so that a formula can be evaluated. */
export function toTree(x) {
  const chain = (op, list) => list.reduce((a, b) => ({ op, args: [a, b] }));
  switch (x.kind) {
    case 'num': return x.d === 1 ? { op: 'num', value: x.n } : { op: 'div', args: [{ op: 'num', value: x.n }, { op: 'num', value: x.d }] };
    case 'sym': return { op: 'var', name: x.name };
    case 'fn': return { op: 'call', name: x.name, args: [toTree(x.arg)] };
    case 'pow': return { op: 'pow', args: [toTree(x.base), toTree(x.exp)] };
    case 'prod': return chain('mul', [toTree(x.c), ...x.factors.map(toTree)]);
    case 'sum': return chain('add', x.terms.map(toTree));
    default: throw new Error(`Unknown node ${x.kind}`);
  }
}

/** Formulas for r_u, r_v, r_u x r_v and the first fundamental form of a surface. */
export function surfaceFormulas(trees) {
  const r = trees.map(fromTree);
  const ru = r.map((x) => differentiate(x, 'u')), rv = r.map((x) => differentiate(x, 'v'));
  const dot = (a, b) => sum(...a.map((x, i) => prod(x, b[i])));
  const minor = (i, j) => sum(prod(ru[i], rv[j]), negative(prod(ru[j], rv[i])));
  return { ru, rv, normal: [minor(1, 2), minor(2, 0), minor(0, 1)], E: dot(ru, ru), F: dot(ru, rv), G: dot(rv, rv) };
}

/** Divergence and curl of a vector field, given its three components in normal form. */
export function fieldFormulas(value) {
  const d = (i, name) => differentiate(value[i], name);
  const minus = (a, b) => sum(a, negative(b));
  return {
    value,
    div: sum(d(0, 'x'), d(1, 'y'), d(2, 'z')),
    curl: [minus(d(2, 'y'), d(1, 'z')), minus(d(0, 'z'), d(2, 'x')), minus(d(1, 'x'), d(0, 'y'))],
  };
}
