import assert from 'node:assert/strict';
import { test } from 'node:test';
import { side } from '../src/math/exact.js';
import { components, family, isBipartite, neighbours, parseEdges, pathTo, run, stepsFrom } from '../src/math/graph.js';
import { convexHull } from '../src/math/hull.js';
import { arrange, spectrum } from '../src/math/layout.js';
import { cutCorners, hullOf, isConvex, measure, solid, unfold } from '../src/math/polyhedron.js';
import { symmetricEigen } from '../src/math/symmetric.js';
import { cross, dot, length, sub } from '../src/math/vec3.js';
import { close, closeVector, random } from './helpers.js';

const { PI } = Math;
const SOLIDS = [['tetrahedron'], ['cube'], ['octahedron'], ['dodecahedron'], ['icosahedron'], ['football'], ['prism', 3], ['prism', 9], ['antiprism', 3], ['antiprism', 8], ['pyramid', 7]];
const counts = ({ points, edges, faces }) => [points.length, edges.length, faces.length];
const spread = (list) => Math.max(...list) - Math.min(...list);
const lengths = ({ points, edges }) => edges.map(([a, b]) => length(sub(points[a], points[b])));

test('the side of a plane is exact where ordinary arithmetic only sees rounding', () => {
  // The plane x + y + z = 0.3 cannot be hit exactly: compare with whole numbers, where the answer is known.
  const a = [2 ** 52, 0, 0], b = [0, 2 ** 52, 0], c = [0, 0, 2 ** 52];
  assert.equal(side(a, b, c, [2 ** 51, 2 ** 51, 0]), 0);
  assert.equal(side(a, b, c, [2 ** 51, 2 ** 51, 2 ** -200]), 1);
  assert.equal(side(a, b, c, [2 ** 51, 2 ** 51, -(2 ** -200)]), -1);
  const next = random(5);
  for (let i = 0; i < 300; i++) {
    // Points within a few rounding steps of a plane: every way to name the plane must give the same answer.
    const [p, q, r] = [0, 1, 2].map(() => [next(), next(), 0].map((x, k) => (k === 2 ? 0 : x)).map((x, k, all) => (k === 2 ? all[0] * 0.1 + all[1] * 0.7 : x)));
    const x = next(), y = next(), s = [x, y, x * 0.1 + y * 0.7];
    const signs = [side(p, q, r, s), side(q, r, p, s), side(r, p, q, s), -side(q, p, r, s), -side(p, q, s, r)];
    assert.ok(signs.every((sign) => sign === signs[0]), String(signs));
  }
});

test('Euler’s formula, and 720° missing in total, for every solid', () => {
  for (const [shape, n] of SOLIDS) {
    const m = measure(solid(shape, 2, n));
    assert.equal(m.chi, 2, shape);
    close(m.total, 4 * PI, 1e-12, shape);
  }
  for (const n of [3, 4, 11]) {
    const m = measure(solid('ring', 2, n));
    assert.equal(m.chi, 0);
    close(m.total, 0, 1e-11);
  }
});

test('counts, volumes and areas of known solids', () => {
  assert.deepEqual(SOLIDS.slice(0, 6).map(([shape]) => counts(solid(shape, 1))), [[4, 6, 4], [8, 12, 6], [6, 12, 8], [20, 30, 12], [12, 30, 20], [60, 90, 32]]);
  const edge = 2 / Math.sqrt(3);
  close(measure(solid('cube', 1)).volume, edge ** 3);
  close(measure(solid('cube', 1)).area, 6 * edge ** 2);
  close(measure(solid('octahedron', 1)).volume, 4 / 3);
  for (const [shape, n] of SOLIDS.slice(0, 10)) assert.ok(spread(lengths(solid(shape, 1, n))) < 1e-12, `${shape} has equal edges`);
  // A ring of n straight pieces: area of the n-gon ring times its height.
  const r = measure(solid('ring', 2, 6));
  close(r.volume, 3 * Math.sin(PI / 3) * (4 - 1) * 0.88);
});

test('a hull contains every point, touches each corner, and ignores duplicates and points in flat faces', () => {
  const next = random(11);
  for (const count of [5, 30, 120]) {
    const cloud = Array.from({ length: count }, () => [next(), next(), next()]);
    const hull = hullOf([...cloud, ...cloud]);
    assert.ok(isConvex(hull) && measure(hull).chi === 2);
    hull.faces.forEach((face, f) => cloud.forEach((p) => assert.ok(dot(hull.normals[f], sub(p, hull.points[face[0]])) < 1e-9)));
  }
  const grid = [];
  for (let i = 0; i < 64; i++) grid.push([(i % 4) * 0.1, ((i >> 2) % 4) * 0.1, (i >> 4) * 0.1]);
  const box = convexHull(grid);
  assert.deepEqual([box.points.length, box.faces.map((face) => face.length)], [8, [4, 4, 4, 4, 4, 4]]);
  assert.throws(() => convexHull([[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0.3, 0.2, 0]]), /one plane/);
});

test('cutting corners passes through the known solids and ends at the dual', () => {
  const cube = solid('cube', 1);
  assert.deepEqual([0, 0.3, 0.5, 0.7, 1].map((t) => counts(cutCorners(cube, t))), [[8, 12, 6], [24, 36, 14], [12, 24, 14], [24, 36, 14], [6, 12, 8]]);
  assert.ok(spread(lengths(cutCorners(cube, 0.5))) < 1e-12, 'the cuboctahedron has equal edges');
  const next = random(3);
  const blob = hullOf(Array.from({ length: 25 }, () => [next(), next(), next() / 2]));
  for (const source of [...SOLIDS.map(([shape, n]) => solid(shape, 1.7, n)), blob]) {
    const [V, E, F] = counts(source), dual = cutCorners(source, 1);
    assert.deepEqual(counts(dual), [F, E, V]);
    const half = cutCorners(source, 0.4);
    assert.ok(isConvex(half) && measure(half).chi === 2);
  }
  // The dual of the dual of a regular solid is the solid again, only smaller.
  const again = cutCorners(cutCorners(cube, 1), 1);
  close(measure(again).volume / measure(cube).volume, 1 / 27, 1e-10);
  assert.throws(() => cutCorners(solid('ring', 2, 5), 0.5), /convex/);
});

test('a paper model keeps its faces, starts closed and ends flat', () => {
  for (const [shape, n] of [...SOLIDS, ['ring', 6]]) {
    const source = solid(shape, 1.3, n);
    const [V, E, F] = counts(source);
    for (const amount of [0, 0.37, 1]) {
      const { faces, hinges, cuts } = unfold(source, amount);
      assert.deepEqual([hinges.length, hinges.length + cuts.length], [F - 1, E]);
      faces.forEach((face, f) => face.forEach((p, i) => close(length(sub(p, face[0])), length(sub(source.points[source.faces[f][i]], source.points[source.faces[f][0]])))));
      if (amount === 1) assert.ok(spread(faces.flat().map((p) => p[2])) < 1e-12, `${shape} lies flat`);
      if (amount === 0) {
        const corner = new Map();
        faces.forEach((face, f) => face.forEach((p, i) => { const k = source.faces[f][i]; if (corner.has(k)) closeVector(p, corner.get(k)); else corner.set(k, p); }));
      }
    }
    if (V - E + F === 2) {
      const { cuts } = unfold(source, 1);
      const tree = { names: source.names, edges: cuts.map((e) => source.edges[e]) };
      assert.deepEqual([cuts.length, components(tree).count], [V - 1, 1], 'the cuts are a spanning tree');
    }
  }
});

test('symmetric matrices of any size: A v = λ v, with perpendicular unit vectors', () => {
  const next = random(8);
  for (const n of [1, 2, 3, 12, 40]) {
    const A = Array.from({ length: n }, () => new Float64Array(n));
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) A[i][j] = A[j][i] = n === 12 ? Math.round(next()) : next() - 0.5;
    const { values, vectors } = symmetricEigen(A);
    const inner = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
    vectors.forEach((v, k) => {
      A.forEach((row, i) => close(inner(row, v), values[k] * v[i], 1e-12));
      vectors.forEach((w, l) => close(inner(v, w), k === l ? 1 : 0, 1e-12));
      if (k) assert.ok(values[k] >= values[k - 1]);
    });
  }
});

test('Laplacian eigenvalues of families with known answers', () => {
  spectrum(family('complete', { n: 7 })).values.slice(1).forEach((x) => close(x, 7));
  const n = 12, cycle = spectrum(family('cycle', { n })).values;
  Array.from({ length: n }, (_, k) => 2 - 2 * Math.cos((2 * PI * k) / n)).sort((a, b) => a - b).forEach((x, i) => close(cycle[i], x));
  // The cube in d dimensions has the eigenvalue 2k as often as one can choose k of its d directions.
  assert.deepEqual(spectrum(family('cube', { n: 4 })).values.map((x) => Math.abs(Math.round(x))), [0, 2, 2, 2, 2, 4, 4, 4, 4, 4, 4, 6, 6, 6, 6, 8]);
  // 0 appears once for each connected piece.
  const pieces = parseEdges('a-b, b-c, d-e, f');
  assert.equal(spectrum(pieces).values.filter((x) => Math.abs(x) < 1e-12).length, components(pieces).count);
});

test('families have the right numbers of vertices and edges', () => {
  const size = (name, sizes) => { const g = family(name, sizes); return [g.names.length, g.edges.length, isBipartite(g)]; };
  assert.deepEqual(size('complete', { n: 6 }), [6, 15, false]);
  assert.deepEqual(size('bipartite', { n: 3, m: 4 }), [7, 12, true]);
  assert.deepEqual(size('cube', { n: 5 }), [32, 80, true]);
  assert.deepEqual(size('grid', { n: 3, m: 4 }), [12, 17, true]);
  assert.deepEqual(size('torus', { n: 3, m: 4 }), [12, 24, false]);
  assert.deepEqual(size('petersen', {}), [10, 15, false]);
  assert.ok(neighbours(family('petersen', {})).every((list) => list.length === 3));
  const thin = family('random', { n: 30, p: 0.1, seed: 4 }), thick = family('random', { n: 30, p: 0.3, seed: 4 });
  const all = new Set(thick.edges.map(String));
  assert.ok(thin.edges.length < thick.edges.length && thin.edges.every((edge) => all.has(String(edge))), 'raising p only adds edges');
  assert.throws(() => family('complete', { n: 201 }), /most is 200/);
});

test('edge lists', () => {
  const g = parseEdges('10-2, 2-1: 3; 7');
  assert.deepEqual([g.names, g.edges, g.weights], [['1', '2', '7', '10'], [[3, 1], [1, 0]], [1, 3]]);
  assert.equal(parseEdges('Köln-Bonn').weights, null);
  for (const [text, position, message] of [['a-b, b-', 5, /Write an edge/], ['a-b, b-a', 5, /already/], ['a-a', 0, /different/], [' ', 0, /Write edges/]]) {
    assert.throws(() => parseEdges(text), (error) => message.test(error.message) && error.position === position && error.prop === 'edges');
  }
});

test('searches agree with a slow but simple method', () => {
  const next = random(21);
  for (let round = 0; round < 12; round++) {
    const g = arrange(family('random', { n: 18, p: 0.16, seed: round + 1 }), 'sphere', 1);
    const w = lengths(g), n = 18;
    // Floyd and Warshall: allow one more vertex as a stop at a time.
    const table = (cost) => {
      const d = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 0 : Infinity)));
      g.edges.forEach(([a, b], e) => { d[a][b] = d[b][a] = cost(e); });
      for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) d[i][j] = Math.min(d[i][j], d[i][k] + d[k][j]);
      return d;
    };
    const start = Math.floor(next() * n), steps = table(() => 1)[start], far = table((e) => w[e])[start];
    assert.deepEqual(stepsFrom(g, start), steps);
    for (const [algorithm, truth] of [['breadth', steps], ['dijkstra', far]]) {
      const trace = run(algorithm, g, start);
      assert.equal(trace.length, truth.filter(Number.isFinite).length);
      trace.forEach(({ vertex, label }, i) => {
        close(label, truth[vertex]);
        if (i) assert.ok(label >= trace[i - 1].label, 'nearest first');
        const path = pathTo(trace, vertex);
        close(path.reduce((sum, e) => sum + (algorithm === 'breadth' ? 1 : w[e]), 0), truth[vertex]);
      });
    }
    const deep = run('depth', g, start);
    assert.equal(deep.length, steps.filter(Number.isFinite).length);
    // In a depth-first tree every other edge joins a vertex to one of its ancestors.
    const parent = new Map(deep.map(({ vertex, from }) => [vertex, from]));
    const above = (a, b) => { for (let i = b; i !== undefined; i = parent.get(i)) if (i === a) return true; return false; };
    for (const [a, b] of g.edges) if (parent.has(a)) assert.ok(above(a, b) || above(b, a));
  }
});

test('Kruskal’s tree is the shortest of all, and greedy colouring is valid', () => {
  const g = arrange(family('complete', { n: 5 }), 'sphere', 1), w = lengths(g);
  const taken = run('spanning', g).filter(({ accepted }) => accepted).map(({ edge }) => edge);
  let best = Infinity, trees = 0;
  for (let bits = 0; bits < 1 << 10; bits++) {
    const some = g.edges.map((_, e) => e).filter((e) => (bits >> e) & 1);
    if (some.length !== 4 || components({ names: g.names, edges: some.map((e) => g.edges[e]) }).count > 1) continue;
    trees++;
    best = Math.min(best, some.reduce((sum, e) => sum + w[e], 0));
  }
  assert.equal(trees, 125, 'Cayley: n^(n-2) labelled trees');
  close(taken.reduce((sum, e) => sum + w[e], 0), best);
  for (const h of [family('petersen', {}), family('random', { n: 40, p: 0.2, seed: 2 }), solid('football', 1)]) {
    const color = [];
    for (const { vertex, label } of run('colouring', h)) color[vertex] = label;
    assert.ok(h.edges.every(([a, b]) => color[a] !== color[b]));
    assert.ok(Math.max(...color) <= 1 + Math.max(...neighbours(h).map((list) => list.length)));
  }
});

test('arranging by steps gives a path its true shape and works for graphs in pieces', () => {
  const path = arrange(family('path', { n: 12 }), 'steps', 2);
  assert.ok(spread(lengths(path)) < 0.02);
  const ends = sub(path.points[11], path.points[0]);
  close(length(ends), lengths(path).reduce((sum, x) => sum + x, 0), 0.05, 'nearly straight');
  for (const layout of ['steps', 'spectral', 'sphere']) {
    for (const g of [parseEdges('a'), parseEdges('a-b'), parseEdges('a-b, c, d-e'), family('tree', { n: 31 })]) {
      const { points } = arrange(g, layout, 2);
      assert.ok(points.flat().every(Number.isFinite), layout);
    }
  }
});
