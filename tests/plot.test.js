import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crossings, ExplicitCurve, features, PathCurve, Region } from '../src/math/plot.js';
import { parseRelation } from '../src/math/relation.js';
import { close } from './helpers.js';

const window = { x0: -10, x1: 10, y0: -8, y1: 8, width: 1000, height: 800 };
const explicit = (source, parameters) => new ExplicitCurve(parseRelation(source), parameters);
const region = (source, parameters) => new Region(parseRelation(source), parameters);
const pairs = (line) => Array.from({ length: line.length / 2 }, (_, i) => [line[2 * i], line[2 * i + 1]]);
const area = (polygons) => polygons.reduce((total, line) => {
  const points = pairs(line);
  return total + Math.abs(points.reduce((sum, [x, y], i) => { const [X, Y] = points[(i + 1) % points.length]; return sum + x * Y - X * y; }, 0)) / 2;
}, 0);

test('a smooth curve is one line that lies on the curve, also between its points', () => {
  const lines = explicit('y = 3sin(x)').lines(window);
  assert.equal(lines.length, 1);
  const points = pairs(lines[0]);
  assert.ok(points.length < 3000);
  points.slice(1).forEach(([x, y], i) => {
    const [a, b] = points[i];
    assert.ok(Math.abs((y + b) / 2 - 3 * Math.sin((x + a) / 2)) * 50 < 0.3);
  });
});

test('a line is cut at poles and jumps, and ends where the values end', () => {
  assert.equal(explicit('y = 1/x').lines(window).length, 2);
  assert.equal(explicit('tan(x)').lines(window).length, 7);
  assert.equal(explicit('floor(x)').lines(window).length, 20);
  const [root] = explicit('sqrt(x - 1)').lines(window);
  close(root[0], 1, 1e-6);
  const [part] = explicit('y = x {-1 < x < 2}').lines(window);
  close(part[0], -1, 1e-6);
  close(part.at(-2), 2, 1e-6);
});

test('a circle comes out closed and round', () => {
  const { lines } = region('x^2 + y^2 = 9').outline(window);
  assert.equal(lines.length, 1);
  for (const [x, y] of pairs(lines[0])) close(Math.hypot(x, y), 3, 1e-5);
  assert.deepEqual([...lines[0].slice(0, 2)], [...lines[0].slice(-2)]);
});

test('lines that run along the grid are found, and poles are not', () => {
  assert.equal(region('x y = 0').outline(window).lines.length > 0, true);
  assert.equal(region('1/x = 0').outline(window).lines.length, 0);
});

test('areas have the right size', () => {
  close(area(region('x^2 + y^2 < 9').outline(window).areas), 9 * Math.PI, 1e-3);
  close(area(region('1 < x^2 + y^2 < 9').outline(window).areas), 8 * Math.PI, 2e-3);
  close(area(explicit('y < x {0 < x < 4}{y > -9}').areas(window)), 40, 1e-3);
});

test('paths: a circle by t, a rose by θ', () => {
  const circle = parseRelation('(2cos(t), 2sin(t))');
  for (const [x, y] of pairs(new PathCurve(circle, [0, 2 * Math.PI]).lines(window)[0])) close(Math.hypot(x, y), 2, 1e-12);
  const rose = parseRelation('r = 4cos(2θ)');
  assert.equal(new PathCurve({ r: rose.tree, conditions: [] }, [0, 2 * Math.PI]).lines(window).length, 1);
});

test('zeros, turning points and crossings', () => {
  const found = features(explicit('y = x^3 - 3x'), window);
  const of = (kind) => found.filter((each) => each.kind === kind).map(({ x, y }) => [x, y]);
  assert.equal(of('zero').length, 3);
  assert.deepEqual([of('maximum'), of('minimum')], [[[-1, 2]], [[1, -2]]]);
  assert.deepEqual(features(explicit('y = 1/x'), window), []);
  assert.deepEqual(crossings(explicit('y = x + 1'), region('x^2 + y^2 = 25'), window).map(({ x, y }) => [x, y]), [[-4, -3], [3, 4]]);
  assert.deepEqual(crossings(explicit('y = x^2'), explicit('y = 2 - x'), window).map(({ x, y }) => [x, y]), [[-2, 4], [1, 1]]);
});
