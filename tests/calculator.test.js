import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readProblem } from '../src/algebra/problem.js';
import { parse } from '../src/math/parser.js';
import { toTex, toText } from '../src/math/notation.js';

const read = (text, chosen, functions) => {
  const { problem, shown, variable } = readProblem(text, chosen, functions);
  return [problem.do, variable, toText(shown)];
};

test('the shape of the text decides what to do', () => {
  assert.deepEqual(read('2x + 3x'), ['simplify', 'x', '2x + 3x']);
  assert.deepEqual(read('x^2 = 4'), ['solve', 'x', 'x^2 = 4']);
  assert.deepEqual(read('a <= 3'), ['solve', 'a', 'a ≤ 3']);
  assert.deepEqual(read('x + y = 5, x - y = 1'), ['solve', 'x', 'x + y = 5, x - y = 1']);
});

test('instructions can be typed', () => {
  assert.deepEqual(read('int 2xdx'), ['integrate', 'x', 'int 2x dx']);
  assert.deepEqual(read('int from 0 to pi of sin(t) dt'), ['integrate', 't', 'int sin(t) dt from 0 to pi']);
  assert.deepEqual(read('∫_{-1}^{2} x dx'), ['integrate', 'x', 'int x dx from -1 to 2']);
  assert.deepEqual(read('d^2/dx^2 (x^3)')[0], 'diff');
  assert.equal(readProblem('d^2/dx^2 (x^3)').problem.order, 2);
  assert.deepEqual(read('lim x->infinity of 1/x'), ['limit', 'x', 'limit of 1/x for x to infinity']);
  assert.deepEqual(read('solve a x = b for a'), ['solve', 'a', 'a x = b']);
  assert.deepEqual(read('factor x^2 - 1'), ['factor', 'x', 'x^2 - 1']);
});

test('the buttons decide when the text does not', () => {
  assert.deepEqual(read('x^2', { operation: 'diff', order: '3' }), ['diff', 'x', 'd/dx (x^2)']);
  assert.deepEqual(read('x^2', { operation: 'integrate', from: '0', to: '1' }), ['integrate', 'x', 'int x^2 dx from 0 to 1']);
  assert.deepEqual(read('x^2 - 1', { operation: 'solve' }), ['solve', 'x', 'x^2 - 1 = 0']);
  assert.deepEqual(read('int x dx', { operation: 'factor' })[0], 'integrate');
});

test('functions from the 2D calculator are put in', () => {
  const f = { f: { inputs: ['x'], tree: parse('x^2 + 1') } };
  assert.deepEqual(read('f(3)', {}, f), ['simplify', 'x', '3^2 + 1']);
});

test('mistakes are explained', () => {
  for (const [text, chosen, message] of [['', {}, /Type a problem/], ['= 3', {}, /missing/], ['3 = 4', {}, /no letter/], ['x = 1', { operation: 'factor' }, /equation/], ['x', { operation: 'integrate', from: '1' }, /both limits/]]) {
    assert.throws(() => readProblem(text, chosen), message);
  }
});

test('text of a formula can be read again', () => {
  const at = (tree, x) => { const e = Math.E; return new Function('x', 'e', `const {sin, cos, sqrt, log, abs} = Math; return ${js(tree)}`)(x, e); };
  const js = (t) => ({ num: () => String(t.value), var: () => t.name, neg: () => `(-${js(t.args[0])})`, add: () => two(t, '+'), sub: () => two(t, '-'), mul: () => two(t, '*'), div: () => two(t, '/'), pow: () => `((${js(t.args[0])})**(${js(t.args[1])}))`, call: () => `${t.name}(${js(t.args[0])})` })[t.op]();
  const two = (t, sign) => `(${js(t.args[0])}${sign}${js(t.args[1])})`;
  for (const source of ['3x^2 cos(3x) + 2x sin(3x)', '2*3^x', 'x*(x+1)', '(x+1)/(x*2)', '-(x+1)^2', '2^(x+1)*3', 'x/2*3', 'x/(2/x)', '3e^x', '2*e*x', '(1/2)x', '1-(x-2)', '(-x)^2', '2*(-x)', '(x^2)^3']) {
    const tree = parse(source, { known: new Set() });
    const again = parse(toText(tree), { known: new Set() });
    assert.ok(Math.abs(at(tree, 1.3) - at(again, 1.3)) < 1e-9, `${source} became ${toText(tree)}`);
  }
});

test('LaTeX', () => {
  const tex = (source) => toTex(parse(source, { shorthands: true, known: new Set() }));
  assert.equal(tex('sin(x)^2/2'), '\\frac{\\sin^{2}(x)}{2}');
  assert.equal(tex('2*3x'), '2\\cdot 3 x');
  assert.equal(tex('sqrt(x+1)'), '\\sqrt{x+1}');
});
