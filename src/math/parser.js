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
]);

const ALIASES = { ln: 'log', arcsin: 'asin', arccos: 'acos', arctan: 'atan' };
const functionName = (name) => {
  const canonical = Object.hasOwn(ALIASES, name) ? ALIASES[name] : name;
  return FUNCTIONS.includes(canonical) ? canonical : null;
};

/** True when a name already means something in the formula language. */
export const isBuiltinName = (name) => Object.hasOwn(CONSTANTS, name) || functionName(name) !== null;

const TOKEN = /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|([A-Za-z_][A-Za-z_0-9]*|π|τ)|(\*\*|[-+*/^(),·×−÷]))/y;
const SYMBOLS = { '**': '^', '·': '*', '×': '*', '−': '-', '÷': '/' };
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
    else if (name !== undefined) tokens.push({ kind: 'name', value: name === 'π' ? 'pi' : name === 'τ' ? 'tau' : name, start, end });
    else tokens.push({ kind: 'symbol', value: SYMBOLS[symbol] ?? symbol, start, end });
    at = end;
  }
  tokens.push({ kind: 'end', value: '', start: source.length, end: source.length });
  return tokens;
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
const IMPLICIT = BINARY['*']; // 2u, 3sin(v), (a+b)(a-b)

export function parse(source) {
  const tokens = tokenize(source);
  let index = 0;
  let depth = 0;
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

  function prefix() {
    const token = next();
    if (token.kind === 'number') return { op: 'num', value: token.value, start: token.start, end: token.end };
    if (token.kind === 'name') {
      const fn = functionName(token.value);
      if (!fn) return { op: 'var', name: token.value, start: token.start, end: token.end };
      const open = peek();
      if (!isSymbol(open, '(')) throw new FormulaError(`Write ${token.value}(…) with parentheses`, token.end);
      next();
      const argument = expression(0);
      if (isSymbol(peek(), ',')) throw new FormulaError(`${token.value} takes one argument`, peek().start);
      const close = closeParenthesis(open);
      return { op: 'call', name: fn, args: [argument], start: token.start, end: close.end };
    }
    if (isSymbol(token, '(')) {
      const inner = expression(0);
      const close = closeParenthesis(token);
      return { ...inner, start: token.start, end: close.end };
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
      const juxtaposed = token.kind === 'number' || token.kind === 'name' || isSymbol(token, '(');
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
    } else node.args?.forEach(visit);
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
