/** Polyhedra: ready-made ones, hulls of points, duals by cutting corners, and paper models that unfold. */
import { randomNumbers } from '../../math/graph.js';
import { onSphere } from '../../math/layout.js';
import { cutCorners, hullOf, measure, requireFaces, solid, unfold } from '../../math/polyhedron.js';
import { positive, unlessSame, whole } from './graph-types.js';

const look = {
  angles: { kind: 'bool', label: 'Show missing angles', default: false, display: true, group: 'Appearance' },
  opacity: { kind: 'number', label: 'Opacity', default: 1, min: 0.1, max: 1, step: 0.05, display: true, group: 'Appearance' },
};
const source = { kind: 'ref', label: 'Polyhedron', accepts: 'cellComplex', default: null, group: 'From' };
const WITH_SIDES = new Set(['prism', 'antiprism', 'pyramid', 'ring']);

export const solidType = {
  type: 'graphs.solid',
  title: 'Polyhedron',
  valueKind: 'cellComplex',
  props: {
    shape: {
      kind: 'enum', label: 'Shape', default: 'dodecahedron', group: 'Shape',
      options: [
        ['tetrahedron', 'Tetrahedron'], ['cube', 'Cube'], ['octahedron', 'Octahedron'], ['dodecahedron', 'Dodecahedron'], ['icosahedron', 'Icosahedron'],
        ['football', 'Football'], ['prism', 'Prism'], ['antiprism', 'Antiprism'], ['pyramid', 'Pyramid'], ['ring', 'Ring, with a hole'],
      ],
    },
    n: { kind: 'expr', label: 'Sides', default: '6', group: 'Shape' },
    size: { kind: 'expr', label: 'Radius', default: '2', group: 'Shape' },
    ...look,
  },
  uses: ({ shape }) => ({ n: WITH_SIDES.has(shape) }),
  compute({ shape, n, size }, previous) {
    const sides = WITH_SIDES.has(shape) ? whole(n, 'n', 3, 60) : null, radius = positive(size, 'size');
    return unlessSame(previous, [shape, sides, radius], () => solid(shape, radius, sides));
  },
  readoutTitle: 'This polyhedron',
  readouts: solidReadouts,
};

const MOST_POINTS = 200;
const CLOUDS = {
  ball: (next) => { for (;;) { const p = [next(), next(), next()].map((x) => 2 * x - 1); if (Math.hypot(...p) <= 1) return p; } },
  box: (next) => [next(), next(), next()].map((x) => (2 * x - 1) * 0.8),
  sphere(next) { // equal areas for equal heights, as Archimedes found
    const z = 2 * next() - 1, angle = 2 * Math.PI * next(), r = Math.sqrt(1 - z * z);
    return [r * Math.cos(angle), r * Math.sin(angle), z];
  },
};

export const hullType = {
  type: 'graphs.hull',
  title: 'Convex hull',
  valueKind: 'cellComplex',
  props: {
    cloud: {
      kind: 'enum', label: 'Points', default: 'ball', group: 'Points',
      options: [['ball', 'Random in a ball'], ['box', 'Random in a box'], ['sphere', 'Random on a sphere'], ['even', 'Evenly on a sphere']],
    },
    count: { kind: 'expr', label: 'Number', default: '40', group: 'Points' },
    seed: { kind: 'number', label: 'Random draw', default: 1, min: 1, max: 9999, step: 1, integer: true, group: 'Points' },
    size: { kind: 'expr', label: 'Radius', default: '2', group: 'Points' },
    ...look,
    opacity: { ...look.opacity, default: 0.75 },
  },
  uses: ({ cloud }) => ({ seed: cloud !== 'even' }),
  compute({ cloud, count, seed, size }, previous) {
    const total = whole(count, 'count', 4, MOST_POINTS), radius = positive(size, 'size');
    return unlessSame(previous, [cloud, total, seed, radius], () => {
      const next = randomNumbers(seed);
      // Drawn one after the other, so a larger number keeps the points that were there.
      const unit = cloud === 'even' ? onSphere(total) : Array.from({ length: total }, () => CLOUDS[cloud](next));
      const points = unit.map((p) => p.map((x) => x * radius));
      return { ...hullOf(points), cloud: points };
    });
  },
  readoutTitle: 'This hull',
  readouts(value) {
    const inside = value.cloud.length - value.points.length;
    const { points, faces } = value;
    const rows = [{ label: 'inside', value: inside, note: `Of ${value.cloud.length} points, this many are not corners of the hull` }];
    if (faces.every((face) => face.length === 3)) rows.push({ label: '2V − 4', value: 2 * points.length - 4, note: 'The number of faces, because all are triangles: 3F = 2E, put into Euler’s formula' });
    return [...rows, ...solidReadouts(value)];
  },
};

export const cutType = {
  type: 'graphs.cut',
  title: 'Cut corners and dual',
  valueKind: 'cellComplex',
  props: {
    source,
    amount: { kind: 'expr', label: 'Amount', default: '1', group: 'From itself (0) to its dual (1)' },
    ...look,
  },
  compute({ source: from, amount }) {
    if (!(amount >= 0 && amount <= 1)) throw Object.assign(new Error('Amount must be between 0 and 1'), { prop: 'amount' });
    return cutCorners(requireFaces(from), amount);
  },
  readoutTitle: 'This polyhedron',
  readouts(value) {
    const cuts = value.kinds.filter((kind) => kind === 1).length;
    return [{ label: 'cuts', value: cuts, note: `Orange faces, one for each old corner. ${value.kinds.length - cuts} blue ones are left of the old faces` }, ...solidReadouts(value)];
  },
};

export const netType = {
  type: 'graphs.net',
  title: 'Paper model',
  valueKind: 'net',
  props: {
    source,
    amount: { kind: 'expr', label: 'Unfolded', default: '1', group: 'From closed (0) to flat (1)' },
    opacity: look.opacity,
  },
  compute({ source: from, amount }) {
    if (!(amount >= 0 && amount <= 1)) throw Object.assign(new Error('Must be between 0 and 1'), { prop: 'amount' });
    return { ...unfold(requireFaces(from), amount), source: from };
  },
  readoutTitle: 'Folds and cuts',
  readouts({ hinges, cuts, source: { points, faces, edges } }) {
    const V = points.length, F = faces.length, E = edges.length;
    const rows = [
      { label: 'folds', value: hinges.length, note: `F − 1: each fold hangs one more of the ${F} faces on` },
      { label: 'cuts', value: cuts.length, note: V - E + F === 2 ? 'V − 1: the cuts reach every corner and never form a loop, so they are a tree on the corners' : 'More than V − 1, because of the hole: the cuts must also open the ring' },
      { label: 'E', value: E, note: 'Every edge is a fold or a cut' },
    ];
    if (V - E + F === 2) rows.push({ label: 'V − E + F', value: 2, note: 'Because E = (F − 1) + (V − 1). This is a proof of Euler’s formula' });
    return rows;
  },
};

const degrees = (angle) => `${String(Number(((angle * 180) / Math.PI).toFixed(4))).replace('-', '−')}°`;

function solidReadouts(value) {
  const { vertices, edges, faces, chi, total, area, volume } = measure(value);
  const sizes = [...Map.groupBy(value.faces, (face) => face.length)].sort(([a], [b]) => a - b).map(([sides, list]) => `${list.length} with ${sides} sides`);
  return [
    { label: 'V', value: vertices, note: 'Corners' },
    { label: 'E', value: edges, note: 'Edges' },
    { label: 'F', value: faces, note: `Faces: ${sizes.length > 4 ? `${sizes.length} different sizes` : sizes.join(', ')}` },
    { label: 'V − E + F', value: chi, note: chi === 2 ? 'Euler’s formula: 2 for every polyhedron without holes' : 'Not 2, because there is a hole. Each hole lowers it by 2' },
    { label: 'missing', value: degrees(total), note: `Angle missing at all corners together. Always 360° times V − E + F, which is ${degrees(2 * Math.PI * chi)}` },
    { label: 'area', value: area, note: 'Of the surface' },
    { label: 'volume', value: volume, note: '' },
  ];
}
