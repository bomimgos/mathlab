import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse } from '../src/math/parser.js';
import { hullOf, measure } from '../src/math/polyhedron.js';
import { choose, loopOf, nearestEye, polytope, shadow, slicePoints, towards, turned } from '../src/math/polytope.js';
import { ShadowSurface } from '../src/math/surface4.js';
import { quadrature } from '../src/math/integrate.js';
import { close, closeVector, random, surface } from './helpers.js';

const distance = (p, q) => Math.hypot(...p.map((x, i) => x - q[i]));
const counts = (...args) => polytope(...args).faces.map((list) => list.length);
const range = (n) => Array.from({ length: n }, (_, i) => i);

test('numbers of faces match the formulas in every dimension', () => {
  for (let n = 2; n <= 7; n++) {
    assert.deepEqual(counts('cube', n), range(n).map((k) => 2 ** (n - k) * choose(n, k)));
    assert.deepEqual(counts('simplex', n), range(n).map((k) => choose(n + 1, k + 1)));
    assert.deepEqual(counts('cross', n), range(n).map((k) => 2 ** (k + 1) * choose(n, k + 1)));
  }
});

test('the four-dimensional families have their known numbers of faces', () => {
  assert.deepEqual(counts('cell24', 4), [24, 96, 96, 24]);
  assert.deepEqual(counts('cell600', 4), [120, 720, 1200, 600]);
  assert.deepEqual(counts('cell120', 4), [600, 1200, 720, 120]);
  assert.deepEqual(counts('duoprism', 4, 3, 5), [15, 30, 23, 8]);
});

test('regular polytopes have equal edges, and polygons are walked along their edges', () => {
  for (const args of [['simplex', 5], ['cube', 5], ['cross', 5], ['cell24', 4], ['cell600', 4], ['cell120', 4]]) {
    const { points, faces } = polytope(...args), edge = distance(...faces[1][0].map((i) => points[i]));
    for (const p of points) close(Math.hypot(...p), 1);
    for (const [a, b] of faces[1]) close(distance(points[a], points[b]), edge, 1e-12);
    const known = new Set(faces[1].map(String));
    for (const polygon of faces[2].slice(0, 50)) {
      const loop = loopOf(polygon, faces[1]);
      assert.equal(new Set(loop).size, polygon.length);
      loop.forEach((a, i) => { const b = loop[(i + 1) % loop.length]; assert.ok(known.has(String([Math.min(a, b), Math.max(a, b)]))); });
    }
  }
});

test('turning keeps all distances, and moves the first axis towards the second', () => {
  const next = random(4), points = range(12).map(() => range(6).map(() => next() - 0.5));
  const moved = turned(points, [[0, 3, 1.1], [2, 5, -0.4], [1, 3, 2.7], [0, 1, 0.3]]);
  for (const i of range(12)) for (const j of range(i)) close(distance(moved[i], moved[j]), distance(points[i], points[j]));
  closeVector(turned([[1, 0, 0, 0]], [[0, 3, Math.PI / 2]])[0], [0, 0, 0, 1]);
});

test('shadows keep straight lines straight and stay finite from outside', () => {
  const next = random(9);
  for (const n of [4, 5, 7]) {
    const a = range(n).map(() => next() - 0.5), b = range(n).map(() => next() - 0.5), middle = a.map((x, i) => 0.3 * x + 0.7 * b[i]);
    const [p, q, m] = shadow([a, b, middle], 3);
    close(distance(p, m) + distance(m, q), distance(p, q));
    const { points } = polytope('cube', n);
    for (const eye of [nearestEye(n) * 1.01, 10]) assert.ok(shadow(points, eye).flat().every((x) => Number.isFinite(x)));
    // Outside means that no corner ever gets behind the eye: a point on the last axis is the worst case.
    const worst = shadow([[...range(n - 1).map(() => 0), 0.999]], nearestEye(n) * 1.01)[0];
    assert.ok(worst.every((x) => x >= 0));
  }
  assert.deepEqual(shadow([[1, 2, 3, 4]]), [[1, 2, 3]]);
  assert.deepEqual(shadow([[1, 2]], 5), [[1, 2, 0]]);
});

test('slices of a tesseract, corner first and cell first', () => {
  const cube = polytope('cube', 4), corner = towards(cube, 0), cell = towards(cube, 3);
  const shape = (normal, height) => { const { points, faces } = hullOf(slicePoints(cube, normal, height)); return [points.length, faces.length]; };
  assert.deepEqual([0.9, 0.5, 0.3, 0, -0.3, -0.9].map((h) => shape(corner, h)), [[4, 4], [4, 4], [12, 8], [6, 8], [12, 8], [4, 4]]);
  assert.deepEqual([0.4, 0, -0.4].map((h) => shape(cell, h)), [[8, 6], [8, 6], [8, 6]]);
});

test('the volumes of all slices add up to the four-dimensional volume', () => {
  // Radius 1: the cube has edge 1 and so volume 1. The cross-polytope has 2^4 / 4!, and the 24-cell has 2.
  for (const [name, volume] of [['cube', 1], ['cross', 2 / 3], ['cell24', 2]]) {
    const shape = polytope(name, 4);
    for (const k of [0, 1, 2]) {
      const normal = towards(shape, k), heights = shape.points.map((p) => p.reduce((sum, x, i) => sum + x * normal[i], 0));
      // Between the heights of corners the volume is a cubic polynomial, so eight nodes on each stretch are exact.
      const levels = [...new Set(heights.map((h) => Number(h.toFixed(9))))].sort((a, b) => a - b);
      let total = 0;
      levels.slice(1).forEach((high, i) => {
        const { nodes, weights } = quadrature([levels[i], high], 1);
        nodes.forEach((h, j) => { total += weights[j] * measure(hullOf(slicePoints(shape, normal, h))).volume; });
      });
      close(total, volume, 1e-7, `${name}, face ${k}`);
    }
  }
});

test('the shadow of a surface has exact derivatives', () => {
  const domain = { u: [0, 1], v: [0, 1] }, source = ['cos(u)*(2+v)', 'sin(u*v)', 'u^2-v', 'exp(-u)*v'];
  const c = Math.cos(0.7), s = Math.sin(0.7);
  const x = `(${c}*(${source[0]}) - ${s}*(${source[3]}))`, w = `(${s}*(${source[0]}) + ${c}*(${source[3]}))`, grow = `*5/(5 - ${w})`;
  for (const [eye, factor] of [[5, grow], [Infinity, '']]) {
    const shade = new ShadowSurface(source.map(parse), domain, {}, { turns: [[0, 3, 0.7]], eye });
    const direct = surface(x + factor, `(${source[1]})${factor}`, `(${source[2]})${factor}`, [0, 1], [0, 1]);
    for (const [u, v] of [[0.2, 0.9], [0.7, 0.1]]) {
      const a = shade.jet(u, v), b = direct.jet(u, v);
      for (const name of Object.keys(b)) closeVector(a[name], b[name], 1e-12, name);
      close(shade.sampleAt([u], [v]).hidden[0], s * Math.cos(u) * (2 + v) + c * Math.exp(-u) * v);
    }
  }
  const behind = new ShadowSurface(['u', 'v', '0', '9'].map(parse), domain, {}, { turns: [], eye: 5 });
  assert.ok(behind.jet(0.5, 0.5).p.every(Number.isNaN));
});
