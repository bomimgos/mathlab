/**
 * Formula parser: text -> syntax tree (AST).
 *
 * This is a precedence-climbing ("Pratt") parser. Each binary operator has a binding power; parsing an
 * operand and then greedily absorbing operators that bind at least as tightly reproduces the usual rules
 * of arithmetic without one grammar rule per precedence level.
 *
 * Every node keeps `start`/`end` offsets into the source, so an error can point at the exact character
 * and a rename can rewrite identifiers without disturbing the rest of what the person typed.
 *
 * Node shapes:
 *   { op: 'num',  value }
 *   { op: 'var',  name }
 *   { op: 'neg',  args: [x] }
 *   { op: 'add' | 'sub' | 'mul' | 'div' | 'pow', args: [x, y] }
 *   { op: 'call', name, args: [x] }
 *   { op: 'apply', name, args, primes }   a function that a person defined; core/evaluator.js puts its formula here
 */

export class FormulaError extends Error {
  /** @param {string} message @param {number} [position] offset into the source text */
  constructor(message, position) {
    super(message);
    this.name = 'FormulaError';
    this.position = position;
  }
}

export const CONSTANTS = Object.freeze({ pi: Math.PI, tau: 2 * Math.PI, e: Math.E });

/** Functions of one variable. Their derivatives live beside their evaluation in program.js. */
export const FUNCTIONS = Object.freeze([
  'sin', 'cos', 'tan', 'asin', 'acos', 'atan',
  'sinh', 'cosh', 'tanh', 'exp', 'log', 'sqrt', 'abs',
  'floor', 'ceil', 'round', 'sign', 'factorial',
]);

const number = (value) => ({ op: 'num', value });
const node = (op, ...args) => ({ op, args });
const call = (name, ...args) => ({ op: 'call', name, args });
const over = (name) => (x) => node('div', number(1), call(name, x));
/** (a + b ± |a - b|) / 2 is the larger or the smaller of two numbers. */
const extreme = (op) => (...list) => list.reduce((a, b) => node('div', node(op, node('add', a, b), call('abs', node('sub', a, b))), number(2)));

/**
 * Functions that are short for a formula in the ones above. Rewriting them while reading means that evaluation,
 * derivatives and everything else need to know nothing about them. Each has the number of arguments it takes.
 */
const SHORTHANDS = {
  sec: [1, over('cos')],
  csc: [1, over('sin')],
  cot: [1, (x) => node('div', call('cos', x), call('sin', x))],
  log10: [1, (x) => node('div', call('log', x), call('log', number(10)))],
  log2: [1, (x) => node('div', call('log', x), call('log', number(2)))],
  // An odd root has a value for negative numbers too, which x^(1/3) has not.
  cbrt: [1, (x) => node('mul', call('sign', x), node('pow', call('abs', x), node('div', number(1), number(3))))],
  mod: [2, (a, b) => node('sub', a, node('mul', b, call('floor', node('div', a, b))))],
  nCr: [2, (n, k) => node('div', call('factorial', n), node('mul', call('factorial', k), call('factorial', node('sub', n, k))))],
  min: [Infinity, extreme('sub')],
  max: [Infinity, extreme('add')],
};

const ALIASES = { ln: 'log', arcsin: 'asin', arccos: 'acos', arctan: 'atan', sgn: 'sign' };
const functionName = (name) => {
  const canonical = Object.hasOwn(ALIASES, name) ? ALIASES[name] : name;
  return FUNCTIONS.includes(canonical) || Object.hasOwn(SHORTHANDS, canonical) ? canonical : null;
};

/** True when a name already means something in the formula language. */
export const isBuiltinName = (name) => Object.hasOwn(CONSTANTS, name) || functionName(name) !== null;

const TOKEN = /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|([A-Za-z_][A-Za-z_0-9]*|π|τ|θ)|(\*\*|[-+*/^(),·×−÷|!'’]))/y;
const SYMBOLS = { '**': '^', '·': '*', '×': '*', '−': '-', '÷': '/', '’': "'" };
const LETTERS = { π: 'pi', τ: 'tau', θ: 'theta' };
const MAX_LENGTH = 4000;
const MAX_DEPTH = 200;

export function tokenize(source) {
  if (source.length > MAX_LENGTH) throw new FormulaError(`Formula is longer than ${MAX_LENGTH} characters`, MAX_LENGTH);
  const tokens = [];
  let at = 0;
  while (at < source.length) {
    TOKEN.lastIndex = at;
    const match = TOKEN.exec(source);
    if (!match) {
      const bad = at + source.slice(at).search(/\S/);
      if (bad < at) break; // only trailing whitespace is left
      throw new FormulaError(`Unexpected character “${String.fromCodePoint(source.codePointAt(bad))}”`, bad);
    }
    const [, number, name, symbol] = match;
    const end = TOKEN.lastIndex;
    const text = number ?? name ?? symbol;
    const start = end - text.length;
    if (number !== undefined) tokens.push({ kind: 'number', value: Number(number), start, end });
    else if (name !== undefined) tokens.push({ kind: 'name', value: Object.hasOwn(LETTERS, name) ? LETTERS[name] : name, start, end });
    else tokens.push({ kind: 'symbol', value: SYMBOLS[symbol] ?? symbol, start, end });
    at = end;
  }
  tokens.push({ kind: 'end', value: '', start: source.length, end: source.length });
  return tokens;
}

/** Split letters written together: xy is x, y and 2pix is 2, pi, x, but a name that somebody defined stays whole. */
export function splitName(name, known, functions = NONE) {
  const means = (text) => isBuiltinName(text) || text === 'theta' || known.has(text) || functions.has(text);
  const pieces = [];
  for (let rest = name; rest;) {
    let length = rest.length;
    while (length > 1 && !means(rest.slice(0, length))) length--;
    // A single letter keeps the index after it, as in x_1 and x1.
    const piece = length > 1 ? rest.slice(0, length) : /^.(?:_[A-Za-z0-9]+|\d+)?/.exec(rest)[0];
    pieces.push(piece);
    rest = rest.slice(piece.length);
  }
  return pieces;
}

function separate(token, known, functions) {
  if (token.end - token.start !== token.value.length) return [token]; // a Greek letter typed as one
  let at = token.start;
  return splitName(token.value, known, functions).map((value) => ({ kind: 'name', value, start: at, end: (at += value.length) }));
}

/**
 * Binding powers. Unary minus sits between multiplication and power, so -x^2 means -(x^2), the usual
 * convention. Power is right-associative: 2^3^2 = 2^(3^2).
 */
const BINARY = {
  '+': { op: 'add', left: 10, right: 11 },
  '-': { op: 'sub', left: 10, right: 11 },
  '*': { op: 'mul', left: 20, right: 21 },
  '/': { op: 'div', left: 20, right: 21 },
  '^': { op: 'pow', left: 40, right: 39 },
};
const UNARY_POWER = 30;
const NONE = new Set();
const IMPLICIT = BINARY['*']; // 2u, 3sin(v), (a+b)(a-b)

/**
 * @param {string} source
 * @param {{functions?: Set<string>, shorthands?: boolean}} [options] `functions` holds the names a person has defined as
 *   functions: f(x) is a value of f when f is one of them, and f times x otherwise. With `shorthands` set, functions
 *   such as sec stay in the tree, for showing a formula as it was typed. With `known` set, xy means x times y unless
 *   there is something called xy; `known` holds the longer names that people have defined.
 */
export function parse(source, { functions = NONE, shorthands = false, known = null } = {}) {
  const typed = tokenize(source);
  const tokens = known ? typed.flatMap((token) => (token.kind === 'name' ? separate(token, known, functions) : [token])) : typed;
  let index = 0;
  let depth = 0;
  let bars = 0; // how many |…| are open
  const peek = () => tokens[index];
  const next = () => tokens[index++];
  const isSymbol = (token, value) => token.kind === 'symbol' && token.value === value;

  function closeParenthesis(open) {
    if (!isSymbol(peek(), ')')) {
      if (peek().kind === 'end') throw new FormulaError('This parenthesis is never closed', open.start);
      throw new FormulaError('Expected “)”', peek().start);
    }
    return next();
  }

  /** Arguments up to the closing parenthesis. */
  function listOf(open) {
    const outer = bars;
    bars = 0;
    const args = [expression(0)];
    while (isSymbol(peek(), ',')) { next(); args.push(expression(0)); }
    const close = closeParenthesis(open);
    bars = outer;
    return { args, end: close.end };
  }

  function builtin(name, token) {
    const open = peek();
    if (!isSymbol(open, '(')) throw new FormulaError(`Write ${token.value}(…) with parentheses`, token.end);
    next();
    const { args, end } = listOf(open);
    const [count, expand] = Object.hasOwn(SHORTHANDS, name) ? SHORTHANDS[name] : [1];
    if (count === Infinity ? args.length < 2 : args.length !== count) {
      throw new FormulaError(`${token.value} takes ${{ 1: 'one argument', 2: 'two arguments' }[count] ?? 'two or more arguments'}`, args[1]?.start ?? end - 1);
    }
    return { ...(expand && !shorthands ? expand(...args) : { op: 'call', name, args }), start: token.start, end };
  }

  /** f(x), f(x, y) and f'(x) for a function that a person defined. */
  function application(token) {
    let primes = 0;
    while (isSymbol(peek(), "'")) { next(); primes++; }
    const open = peek();
    if (!isSymbol(open, '(')) throw new FormulaError(`${token.value} is a function, so write ${token.value}(…)`, token.end);
    next();
    const { args, end } = listOf(open);
    return { op: 'apply', name: token.value, primes, args, start: token.start, end };
  }

  function prefix() {
    let left = operand();
    while (isSymbol(peek(), '!')) left = { op: 'call', name: 'factorial', args: [left], start: left.start, end: next().end };
    return left;
  }

  function operand() {
    const token = next();
    if (token.kind === 'number') return { op: 'num', value: token.value, start: token.start, end: token.end };
    if (token.kind === 'name') {
      const fn = functionName(token.value);
      if (fn) return builtin(fn, token);
      if (functions.has(token.value)) return application(token);
      return { op: 'var', name: token.value, start: token.start, end: token.end };
    }
    if (isSymbol(token, '(')) {
      const outer = bars;
      bars = 0;
      const inner = expression(0);
      const close = closeParenthesis(token);
      bars = outer;
      return { ...inner, start: token.start, end: close.end };
    }
    if (isSymbol(token, '|')) {
      bars++;
      const inner = expression(0);
      if (!isSymbol(peek(), '|')) throw new FormulaError(peek().kind === 'end' ? 'This | is never closed' : 'Expected “|”', peek().kind === 'end' ? token.start : peek().start);
      bars--;
      return { op: 'call', name: 'abs', args: [inner], start: token.start, end: next().end };
    }
    if (isSymbol(token, '-')) {
      const operand = expression(UNARY_POWER);
      return { op: 'neg', args: [operand], start: token.start, end: operand.end };
    }
    if (isSymbol(token, '+')) return expression(UNARY_POWER);
    if (token.kind === 'end') throw new FormulaError(tokens.length === 1 ? 'Enter a formula' : 'The formula is incomplete', token.start);
    throw new FormulaError(`Unexpected “${token.value}”`, token.start);
  }

  function expression(minimum) {
    if (++depth > MAX_DEPTH) throw new FormulaError('The formula is nested too deeply', peek().start);
    let left = prefix();
    for (;;) {
      const token = peek();
      let rule = token.kind === 'symbol' ? BINARY[token.value] : undefined;
      const juxtaposed = token.kind === 'number' || token.kind === 'name' || isSymbol(token, '(') || (bars === 0 && isSymbol(token, '|'));
      if (!rule && !juxtaposed) break;
      rule ??= IMPLICIT;
      if (rule.left < minimum) break;
      if (!juxtaposed) next();
      const right = expression(rule.right);
      left = { op: rule.op, args: [left, right], start: left.start, end: right.end };
    }
    depth--;
    return left;
  }

  const tree = expression(0);
  const rest = peek();
  if (rest.kind !== 'end') {
    throw new FormulaError(isSymbol(rest, ')') ? 'This parenthesis was never opened' : `Unexpected “${rest.value}”`, rest.start);
  }
  return tree;
}

/** Names in a tree that are neither constants nor listed in `locals`, in order of appearance. */
export function freeNames(tree, locals = []) {
  const found = new Set();
  (function visit(node) {
    if (node.op === 'var') {
      if (!Object.hasOwn(CONSTANTS, node.name) && !locals.includes(node.name)) found.add(node.name);
    } else {
      if (node.op === 'apply') found.add(node.name);
      node.args?.forEach(visit);
    }
  })(tree);
  return [...found];
}

/** Rename an identifier inside formula text, keeping spacing and everything else as typed. */
export function renameInSource(source, from, to) {
  let result = '';
  let copied = 0;
  for (const token of tokenize(source)) {
    if (token.kind !== 'name' || token.value !== from) continue;
    result += source.slice(copied, token.start) + to;
    copied = token.end;
  }
  return result + source.slice(copied);
}
