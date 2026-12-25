/** A polytope in n dimensions, turned and seen as its shadow. */
import { positive, whole } from '../../core/checks.js';
import { ALWAYS_FOUR, choose, loopOf, nearestEye, polytope, shadow, turned } from '../../math/polytope.js';
import { projectionProps, turnProps, turnsOf } from './turning.js';

const MOST = 7;

export const polytopeType = {
  type: 'dimensions.polytope',
  title: 'Polytope',
  valueKind: 'cellComplex',
  props: {
    family: {
      kind: 'enum', label: 'Family', default: 'cube', group: 'Shape',
      options: [
        ['cube', 'Cube'], ['simplex', 'Simplex: triangle, tetrahedron, …'], ['cross', 'Cross-polytope: square, octahedron, …'],
        ['cell24', '24-cell'], ['cell120', '120-cell'], ['cell600', '600-cell'], ['duoprism', 'Polygon times polygon'],
      ],
    },
    n: { kind: 'number', label: 'Dimensions', default: 4, min: 2, max: MOST, step: 1, integer: true, group: 'Shape' },
    p: { kind: 'expr', label: 'Sides of the first', default: '5', group: 'Shape' },
    q: { kind: 'expr', label: 'Sides of the second', default: '7', group: 'Shape' },
    size: { kind: 'expr', label: 'Radius', default: '2', group: 'Shape' },
    ...turnProps,
    ...projectionProps,
    eye: { kind: 'expr', label: 'Distance, in radii', default: '2.5', group: 'Shadow in three dimensions' },
    cell: { kind: 'expr', label: 'Facet to fill, 0 for none', default: '0', group: 'Shadow in three dimensions' },
    names: { kind: 'bool', label: 'Show names', default: false, display: true, group: 'Appearance' },
  },
  uses({ family, n, projection }) {
    const deep = ALWAYS_FOUR.has(family) || n > 3;
    return {
      n: !ALWAYS_FOUR.has(family), p: family === 'duoprism', q: family === 'duoprism',
      xw: deep, yw: deep, zw: deep, projection: deep, eye: deep && projection === 'perspective',
    };
  },

  compute({ family, n, p, q, size, projection, eye, cell, ...angles }) {
    const pair = family === 'duoprism' ? [whole(p, 'p', 3, 30), whole(q, 'q', 3, 30)] : [];
    const shape = polytope(family, n, ...pair), { dimension, faces } = shape, radius = positive(size, 'size');
    const turns = turnsOf(angles).filter(([, b]) => b < dimension);
    const points = turned(shape.points, turns);
    const near = nearestEye(dimension);
    if (projection === 'perspective' && !(eye > near * 1.001)) {
      throw Object.assign(new Error(`The light must be outside: more than ${Number(near.toFixed(2))} radii away`), { prop: 'eye' });
    }
    const facets = faces[dimension - 1], chosen = whole(cell, 'cell', 0, facets.length);
    const facet = chosen ? new Set(facets[chosen - 1]) : null;
    return {
      points: shadow(points, projection === 'perspective' ? eye : Infinity).map((point) => point.map((x) => x * radius)),
      edges: faces[1], faces: [], weights: null, names: points.map((_, i) => String(i + 1)),
      hidden: points.map((point) => (dimension > 3 ? point[3] : 0)),
      filled: facet && dimension > 2 ? faces[2].filter((face) => face.every((i) => facet.has(i))).map((face) => loopOf(face, faces[1])) : [],
      polytope: { family, dimension, points: points.map((point) => point.map((x) => x * radius)), faces },
    };
  },

  readoutTitle: 'Its parts',
  readouts({ polytope: { family, dimension: n, faces } }) {
    const rows = faces.map((list, k) => ({ label: PARTS[k], value: list.length, note: COUNTS[family]?.(n, k) ?? '' }));
    const sum = faces.reduce((total, list, k) => total + (k % 2 ? -list.length : list.length), 0);
    return [
      ...rows,
      { label: 'alternating sum', value: sum, note: `${faces.map((list, k) => `${k ? (k % 2 ? '− ' : '+ ') : ''}${list.length}`).join(' ')}. Euler’s formula: always ${n % 2 ? '2 in an odd number of dimensions' : '0 in an even number of dimensions'}` },
      { label: 'turns', value: choose(n, 2), note: `${n}C2: one plane to turn in for each pair of axes${n === 3 ? '. Only here is that as many as there are axes' : ''}` },
    ];
  },
};

const PARTS = ['vertices', 'edges', 'polygons', 'cells', '4D faces', '5D faces', '6D faces'];
const raised = (n) => [...String(n)].map((digit) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[digit]).join('');
/** Where the numbers come from. */
const COUNTS = {
  cube: (n, k) => `2${raised(n - k)} × ${n}C${k}: choose which ${k} of the ${n} coordinates vary, and one of two ends for each other one`,
  simplex: (n, k) => `${n + 1}C${k + 1}: any ${k + 1} of the ${n + 1} corners`,
  cross: (n, k) => `2${raised(k + 1)} × ${n}C${k + 1}: choose ${k + 1} of the axes, and one of two ends of each`,
};
