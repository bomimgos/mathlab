import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boundary } from '../src/math/boundary.js';
import { curl, divergence, FormulaField, GradientField, ScalarField } from '../src/math/field.js';
import { Flow, traceFlow } from '../src/math/flow.js';
import { fluxIntegrals } from '../src/math/flux.js';
import { levelSurface } from '../src/math/level.js';
import { apply, determinant, exponential } from '../src/math/linear.js';
import { parse } from '../src/math/parser.js';
import { Program } from '../src/math/program.js';
import { TransformedSurface } from '../src/math/surface.js';
import { toTree } from '../src/math/symbolic.js';
import { close, closeVector, random, sphere, surface, torus } from './helpers.js';

const { PI } = Math;
const field = (P, Q, R, parameters) => new FormulaField([P, Q, R].map(parse), parameters);
const scalar = (f, parameters) => new ScalarField(parse(f), parameters);
const charge = (x = 0) => {
  const r = `((x-(${x}))^2+y^2+z^2)^1.5`;
  return field(`(x-(${x}))/${r}`, `y/${r}`, `z/${r}`);
};

/** Unlike the sphere in helpers.js, this one has its normal pointing outwards. */
const ball = (R) => surface('R*cos(v)*cos(u)', 'R*cos(v)*sin(u)', 'R*sin(v)', [0, 2 * PI], [-PI / 2, PI / 2], { R });

test('divergence and curl of known fields, by jets and by formula', () => {
  const F = field('x^2*y', 'sin(z)', 'a*x*z', { a: 3 });
  const { value, jacobian } = F.at([2, 3, 0.5]);
  closeVector(value, [12, Math.sin(0.5), 3]);
  close(divergence(jacobian), 2 * 2 * 3 + 3 * 2);
  closeVector(curl(jacobian), [-Math.cos(0.5), -1.5, -4]);
  const { div, curl: spin } = F.formulas();
  const numbers = new Program([div, ...spin].map(toTree), ['x', 'y', 'z'], ['a']).at([2, 3, 0.5], [3]).map((jet) => jet[0]);
  closeVector(numbers, [divergence(jacobian), ...curl(jacobian)]);
});

test('a gradient has no curl, and its divergence is the Laplacian', () => {
  const f = scalar('exp(x*y)*cos(z)+x^3');
  const F = new GradientField(f);
  const p = [0.4, -0.7, 1.1];
  const { value, jacobian } = F.at(p);
  const h = 1e-5;
  const near = (axis, d) => { const q = p.map((x, i) => (i === axis ? [x + d] : [x])); return f.sample(...q)[0][0]; };
  value.forEach((x, axis) => close(x, (near(axis, h) - near(axis, -h)) / (2 * h), 1e-8));
  closeVector(curl(jacobian), [0, 0, 0]);
  assert.deepEqual(F.formulas().curl.map((x) => x.key), ['0/1', '0/1', '0/1']);
  close(divergence(jacobian), new Program([toTree(f.formulas().laplacian)], ['x', 'y', 'z']).at(p, [])[0][0]);
});

test('Gauss: the flux of a point charge is 4π through any closed surface around it, and 0 otherwise', () => {
  close(fluxIntegrals(ball(2), charge()).flux.value, 4 * PI, 1e-9);
  close(fluxIntegrals(ball(2), charge(1)).flux.value, 4 * PI, 1e-8);
  const outside = fluxIntegrals(ball(1), charge(2));
  close(outside.flux.value, 0, 1e-9);
  const egg = new TransformedSurface(ball(1), [[2, 0.3, 0], [0, 1, 0.2], [0.1, 0, 1.5]]);
  close(fluxIntegrals(egg, charge(0.2)).flux.value, 4 * PI, 1e-7);
  // The divergence is 0 wherever F exists, so here the two sides must differ: F is undefined inside.
  const { flux, div } = fluxIntegrals(ball(1), charge(0.3));
  assert.ok(flux.settled && Math.abs(div.value) < 1e-6);
});

test('divergence theorem on closed surfaces, including one that is not convex', () => {
  const F = field('x*y^2+z', 'exp(x/3)*y', 'z^3+x');
  const twisted = new TransformedSurface(torus(2, 0.7), [[1, 0.4, 0], [0, 1.2, 0], [0.3, 0, 1]]);
  for (const s of [sphere(1.5), torus(2, 0.7), twisted]) {
    const { closed, flux, div, circulation } = fluxIntegrals(s, F);
    assert.ok(closed && circulation === undefined);
    close(flux.value, div.value, 1e-8);
  }
  const { volume, area } = fluxIntegrals(torus(2, 0.7), F);
  close(Math.abs(volume.value), 2 * PI ** 2 * 2 * 0.49, 1e-9);
  close(area.value, 4 * PI ** 2 * 2 * 0.7, 1e-9);
});

test('Stokes on random patches with random fields', () => {
  const next = random(5);
  const c = () => (2 * next() - 1).toFixed(3);
  const poly = () => `${c()}*x*y+${c()}*y^2*z+${c()}*sin(x+${c()}*z)+${c()}*y+${c()}`;
  const patch = () => `${c()}*u+${c()}*v+${c()}*u*v+${c()}*cos(u)*v^2`;
  for (let i = 0; i < 25; i++) {
    const { closed, curl: spin, circulation } = fluxIntegrals(surface(patch(), patch(), patch(), [0, 2], [-1, 1]), field(poly(), poly(), poly()));
    assert.ok(!closed && spin.settled && circulation.settled);
    close(spin.value, circulation.value, 1e-8);
  }
});

test('a field without curl gives exactly 0 on both sides of Stokes', () => {
  const patch = surface('1+u', 'v', '1+u*v', [0, 1], [0, 1]);
  const { curl: spin, circulation } = fluxIntegrals(patch, charge());
  assert.deepEqual([spin.value, spin.settled, circulation.value, circulation.settled], [0, true, 0, true]);
});

test('the edge leaves out glued sides, and one-sided surfaces are recognised', () => {
  const cap = surface('u*cos(v)', 'u*sin(v)', '1-u^2', [0, 1], [0, 2 * PI]);
  const { edges } = boundary(cap);
  assert.deepEqual(edges.map(({ axis, at }) => [axis, at]), [['v', 1]]);
  const { flux, curl: spin, circulation } = fluxIntegrals(cap, field('-y', 'x', '0'));
  close(circulation.value, 2 * PI);
  close(spin.value, 2 * PI);
  close(flux.value, 0);
  const strip = surface('(2+v*cos(u/2))*cos(u)', '(2+v*cos(u/2))*sin(u)', 'v*sin(u/2)', [0, 2 * PI], [-0.5, 0.5]);
  const result = fluxIntegrals(strip, field('0', '0', '1'));
  assert.ok(result.oneSided && !result.closed && result.flux === undefined);
  assert.equal(boundary(surface('u', 'v', '0', [0, 1], [0, 1])).edges.length, 4);
  assert.ok(boundary(torus()).closed && boundary(sphere()).closed);
});

test('integrals that do not converge or do not exist say so', () => {
  assert.equal(fluxIntegrals(sphere(1), charge(1)).flux.settled, false);
  assert.equal(fluxIntegrals(sphere(1), field('sqrt(x)', '0', '0')).flux.value, null);
});

const exact = { tolerance: 1e-10 };

test('flow lines match exact solutions', () => {
  const [turn] = traceFlow(field('-y', 'x', '0.1'), [[1, 0, 0]], 20, exact);
  closeVector(turn.end, [Math.cos(20), Math.sin(20), 2], 1e-7);
  for (let i = 0; i < turn.points.length; i += 3) close(Math.hypot(turn.points[i], turn.points[i + 1]), 1, 1e-4);
  const [back] = traceFlow(field('-y', 'x', '0.1'), [turn.end], -20, exact);
  closeVector(back.end, [1, 0, 0], 1e-6);
  const [grow] = traceFlow(field('x', '0', '0'), [[1, 0, 0]], 3, exact);
  close(grow.end[0], Math.exp(3), 1e-7);
  assert.equal(traceFlow(field('x', '0', '0'), [[1, 0, 0]], 30, { reach: 10 })[0].reason, 'left');
  const [burst] = traceFlow(field('x^2', '0', '0'), [[1, 0, 0]], 3); // x = 1/(1 - t) blows up at t = 1
  assert.equal(burst.reason, 'left');
  close(burst.time, 1, 1e-6);
  assert.equal(traceFlow(field('ln(x)', '0', '0'), [[-1, 0, 0]], 1)[0].reason, 'undefined');
  assert.equal(traceFlow(field('0', '0', '0'), [[1, 2, 3]], 5)[0].reason, 'time');
});

test('continuing or cutting a flow gives the same lines as starting over', () => {
  const lorenz = field('10*(y-x)', 'x*(28-10z)-y', '10*x*y-8/3*z');
  const seeds = [[0.1, 0, 2], [0.2, 0, 2]];
  const flow = new Flow(lorenz, seeds);
  for (const time of [1, 4, 2.5, 0, 4]) {
    const kept = flow.until(time), fresh = traceFlow(lorenz, seeds, time);
    kept.forEach((line, i) => { assert.deepEqual(line.end, fresh[i].end); assert.deepEqual(line.points, fresh[i].points); });
  }
  const [stopped] = new Flow(field('x', '0', '0'), [[1, 0, 0]], { reach: 10 }).until(30);
  assert.ok(stopped.time > Math.log(10) && stopped.time < 4);
});

test('e^M carries a drop as the flow does, and its volume grows by e^trace', () => {
  const next = random(11);
  for (let i = 0; i < 40; i++) {
    const J = [0, 1, 2].map(() => [0, 1, 2].map(() => 4 * next() - 2));
    const E = exponential(J);
    close(Math.log(determinant(E)), divergence(J), 1e-9);
    const linear = field(...J.map((row) => `${row[0]}*x+(${row[1]})*y+(${row[2]})*z`));
    const start = [next(), next(), next()];
    closeVector(traceFlow(linear, [start], 1, exact)[0].end, apply(E, start), 1e-6);
  }
  closeVector(exponential([[0, 0, 0], [0, 0, 0], [0, 0, 0]])[1], [0, 1, 0]);
});

test('level surfaces lie on the level, face uphill and have no gaps', () => {
  const f = scalar('x^2+y^2+z^2');
  const { positions, normals, indices } = levelSurface(f, 1.21, 1.6, 23);
  const edges = new Map();
  let volume = 0;
  for (let i = 0; i < positions.length; i += 3) {
    const p = positions.subarray(i, i + 3);
    close(Math.hypot(...p), 1.1, 1e-6);
    closeVector(normals.subarray(i, i + 3), [...p].map((x) => x / 1.1), 1e-5);
  }
  for (let t = 0; t < indices.length; t += 3) {
    const triangle = [0, 1, 2].map((k) => indices[t + k]);
    triangle.forEach((a, k) => { const b = triangle[(k + 1) % 3]; edges.set(`${a}>${b}`, (edges.get(`${a}>${b}`) ?? 0) + 1); });
    volume += determinant(triangle.map((i) => [...positions.subarray(3 * i, 3 * i + 3)])) / 6;
  }
  for (const [edge, times] of edges) assert.ok(times === 1 && edges.get(edge.split('>').reverse().join('>')) === 1);
  close(volume, (4 / 3) * PI * 1.1 ** 3, 2e-2);
  assert.equal(levelSurface(f, -1, 1.5, 8).indices.length, 0);
});
