import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse } from '../src/math/parser.js';
import { Program } from '../src/math/program.js';
import { differentiate, fromTree, surfaceFormulas, toTree } from '../src/math/symbolic.js';
import { close, random } from './helpers.js';

const normal = (source) => fromTree(parse(source));
const same = (a, b) => assert.equal(a.key, normal(b).key);
const d = (source, name = 'u') => differentiate(normal(source), name);

test('derivatives simplify to what one would write by hand', () => {
  same(d('u^3'), '3u^2');
  same(d('sin(2u)'), '2cos(2u)');
  same(d('u*exp(u)'), 'exp(u)+u*exp(u)');
  same(d('sqrt(u)'), '1/(2sqrt(u))');
  same(d('u/2'), '1/2');
  same(d('a*v'), '0');
  same(d('e^(2u)'), '2exp(2u)');
  same(d('ln(u)'), '1/u');
  same(d('cos(-u)'), '-sin(u)');
});

test('like terms, powers and squares are combined', () => {
  same(normal('u*v+v*u'), '2u*v');
  same(normal('(u+v)-(v+u)'), '0');
  same(normal('a^2*sin(v)^2+cos(v)^2*a^2'), 'a^2');
  same(normal('3cosh(v)^2-3sinh(v)^2'), '3');
  same(normal('u^2*u^-2'), '1');
  assert.notEqual(normal('sqrt(u^2)').key, normal('u').key); // false for negative u
});

test('the fundamental form of a torus and a sphere comes out in its textbook form', () => {
  const torus = surfaceFormulas(['(R+a*cos(v))*cos(u)', '(R+a*cos(v))*sin(u)', 'a*sin(v)'].map(parse));
  same(torus.E, '(R+a*cos(v))^2');
  same(torus.F, '0');
  same(torus.G, 'a^2');
  same(torus.ru[0], '-(R+a*cos(v))*sin(u)');
  same(torus.normal[2], 'a*(R+a*cos(v))*sin(v)');
  const sphere = surfaceFormulas(['R*cos(v)*cos(u)', 'R*cos(v)*sin(u)', 'R*sin(v)'].map(parse));
  same(sphere.E, 'R^2*cos(v)^2');
  same(sphere.G, 'R^2');
});

test('formulas agree with jets on random expressions', () => {
  const next = random(99);
  const pick = (list) => list[Math.floor(next() * list.length)];
  const formula = (depth) => {
    if (depth === 0) return pick(['u', 'v', 'a', '2', '0.7', 'u']);
    const p = formula(depth - 1), q = formula(depth - 1);
    return pick([`(${p}+${q})`, `(${p}-${q})`, `(${p}*${q})`, `(${p}/(2+(${q})^2))`, `sin(${p})`, `cos(${p})`, `tanh(${p})`,
      `sinh(sin(${p}))`, `atan(${p})`, `exp(sin(${p}))`, `ln(2+cos(${p}))`, `sqrt(1+(${p})^2)`, `(2+cos(${p}))^(${q})`,
      `(${p})^3`, `asin(sin(${p})/2)`, `acos(cos(${p})/2)`, `tan(sin(${p}))`, `abs(3+sin(${p}))`, `(-(${p}))^2`]);
  };
  for (let i = 0; i < 600; i++) {
    const source = formula(3);
    const point = [0.2 + next(), 0.2 + next()], values = [0.3 + next()];
    const [jet] = new Program([parse(source)], ['u', 'v'], ['a']).at(point, values, 2);
    if (![...jet].every((x) => Math.abs(x) < 1e6)) continue;
    const x = normal(source);
    const check = [x, differentiate(x, 'u'), differentiate(x, 'v'), differentiate(differentiate(x, 'u'), 'v')];
    const numbers = new Program(check.map(toTree), ['u', 'v'], ['a']).at(point, values).map((y) => y[0]);
    [jet[0], jet[1], jet[2], jet[4]].forEach((expected, k) => close(numbers[k], expected, 1e-8, `${source} [${k}]`));
  }
});
