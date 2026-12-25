import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse } from '../src/math/parser.js';
import { hessianIndex, jetSize, Program } from '../src/math/program.js';
import { close, random } from './helpers.js';

const { sin, cos, exp, PI } = Math;

test('jet sizes and Hessian layout', () => {
  assert.equal(jetSize(2, 2), 6);
  assert.equal(jetSize(3, 2), 10);
  assert.deepEqual([[0, 0], [0, 1], [0, 2], [1, 1], [1, 2], [2, 2], [2, 1]].map(([i, j]) => hessianIndex(3, i, j)), [4, 5, 6, 7, 8, 9, 8]);
});

test('derivatives of a product and composition match the hand calculation', () => {
  const program = new Program([parse('exp(u*v)*sin(u)')], ['u', 'v']);
  const u = 0.7, v = -0.4, E = exp(u * v);
  const [f] = program.at([u, v], [], 2);
  close(f[0], E * sin(u));
  close(f[1], E * (v * sin(u) + cos(u)));
  close(f[2], u * E * sin(u));
  close(f[3], E * (v * v * sin(u) + 2 * v * cos(u) - sin(u)));
  close(f[4], E * (sin(u) + u * v * sin(u) + u * cos(u)));
  close(f[5], u * u * E * sin(u));
});

/** Central differences with Richardson extrapolation: an independent check that shares no code with jets. */
function derivative(f, x, h = 0.02) {
  const table = [];
  for (let i = 0; i < 5; i++, h /= 2) {
    const row = [(f(x + h) - f(x - h)) / (2 * h)];
    for (let k = 1; k <= i; k++) row.push(row[k - 1] + (row[k - 1] - table[i - 1][k - 1]) / (4 ** k - 1));
    table.push(row);
  }
  return table[4][4];
}

test('every function rule agrees with extrapolated finite differences', () => {
  const points = { asin: 0.3, acos: 0.3, log: 1.7, sqrt: 1.7 };
  for (const name of ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'exp', 'log', 'sqrt', 'abs']) {
    const program = new Program([parse(`${name}(t)`)], ['t']);
    const x = points[name] ?? 0.6;
    const [jet] = program.at([x], [], 2);
    close(jet[0], Math[name](x), 1e-15, name);
    close(jet[1], derivative((t) => program.at([t], [])[0][0], x), 1e-9, `${name}'`);
    close(jet[2], derivative((t) => program.at([t], [], 1)[0][1], x), 1e-9, `${name}''`);
  }
});

test('random formulas in three variables agree with finite differences', () => {
  const next = random(20261225);
  const pick = (list) => list[Math.floor(next() * list.length)];
  // Every generated formula is smooth on the whole space, so any point is a fair test.
  const formula = (depth) => {
    if (depth === 0) return pick(['x', 'y', 'z', 'a', '0.5', '1.3']);
    const a = formula(depth - 1), b = formula(depth - 1);
    return pick([`(${a}+${b})`, `(${a}-${b})`, `(${a}*${b})`, `(${a}/(2+(${b})^2))`, `sin(${a})`, `cos(${a})`,
      `atan(${a})`, `tanh(${a})`, `sqrt(1+(${a})^2)`, `(2+cos(${a}))^(sin(${b}))`, `(-(${a}))^3`]);
  };
  for (let i = 0; i < 150; i++) {
    const source = formula(3);
    const program = new Program([parse(source)], ['x', 'y', 'z'], ['a']);
    const point = [next(), next(), next()], values = [next()];
    const [jet] = program.at(point, values, 2);
    for (let j = 0; j < 3; j++) {
      const along = (component, order) => (t) => program.at(point.with(j, t), values, order)[0][component];
      close(jet[1 + j], derivative(along(0, 0), point[j]), 1e-7, `${source} d${j}`);
      for (let k = 0; k < 3; k++) {
        close(jet[hessianIndex(3, j, k)], derivative(along(1 + k, 1), point[j]), 1e-7, `${source} d${j}${k}`);
      }
    }
  }
});

test('grid evaluation is identical to point-by-point evaluation', () => {
  const trees = ['cos(u)*sin(v)+a', 'u', 'v^2', 'a', 'exp(u*v)', 'u^v'].map(parse);
  const program = new Program(trees, ['u', 'v'], ['a']);
  const us = Float64Array.from({ length: 301 }, (_, i) => 0.1 + i / 100);
  const vs = Float64Array.from({ length: 7 }, (_, i) => i / 3 - 1);
  const grid = program.evaluateGrid(us, vs, [0.3], 2);
  const points = [us, vs].map((_, axis) => Float64Array.from({ length: 301 * 7 }, (__, i) => (axis ? vs[Math.floor(i / 301)] : us[i % 301])));
  assert.deepEqual(grid, program.evaluate(points, [0.3], 301 * 7, 2));
});

test('repeated subexpressions share one instruction', () => {
  const program = new Program(['cos(u)*sin(v)', 'cos(u)*cos(v)', 'cos(u)+v*u+u*v'].map(parse), ['u', 'v']);
  assert.equal(program.code.filter((step) => step.op === 'cos').length, 2);
  assert.equal(program.code.filter((step) => step.op === 'var').length, 2);
  assert.equal(program.code.filter((step) => step.op === 'mul').length, 3);
});

test('polynomials are smooth at zero, corners and gaps are reported as NaN', () => {
  const at0 = (source, order = 2) => [...new Program([parse(source)], ['t']).at([0], [], order)[0]];
  assert.deepEqual(at0('t^2'), [0, 0, 2]);
  assert.deepEqual(at0('t^1'), [0, 1, 0]);
  assert.deepEqual(at0('sqrt(0)+t'), [0, 1, 0]);
  assert.equal(at0('abs(t)')[0], 0);
  assert.ok(Number.isNaN(at0('abs(t)')[1]));
  const log = new Program([parse('log(t)')], ['t']).at([-1], [], 1)[0];
  assert.ok(Number.isNaN(log[0]) && Number.isNaN(log[1]));
  close(new Program([parse('(-8)^t')], [], ['t']).at([], [3])[0][0], -512);
  close(new Program([parse('t/2')], ['t']).at([PI], [])[0][0], PI / 2);
});
