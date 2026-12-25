/**
 * Polytopes in any number of dimensions: segments, polygons, polyhedra, and what comes after them.
 *
 * A polytope is described by its vertices and by the outward directions of its facets, the pieces of highest dimension
 * on its boundary. The vertices farthest along such a direction are the corners of that facet. All smaller faces
 * follow from this, because every face is where some facets meet:
 *     the facets of a face F are the largest sets among F n G, where G runs over the other facets.
 * Applied again and again, this finds the cells, polygons and edges, without a rule for each family.
 */
const { abs, cos, hypot, PI, sin, sqrt } = Math;

const range = (n) => Array.from({ length: n }, (_, i) => i);
const inner = (a, b) => { let sum = 0; for (let i = 0; i < a.length; i++) sum += a[i] * b[i]; return sum; };
const signs = (n) => range(2 ** n).map((bits) => range(n).map((i) => ((bits >> i) & 1 ? 1 : -1)));
const units = (n) => range(n).flatMap((i) => [1, -1].map((s) => range(n).map((j) => (i === j ? s : 0))));
const minus = (points) => points.map((p) => p.map((x) => -x));
const unit = (p) => { const size = hypot(...p); return p.map((x) => x / size); };

/** n + 1 points at equal distances: put them on the axes of a space with one more dimension, and look straight at them. */
function simplex(n) {
  // Column k of this basis is at a right angle to (1, ..., 1) and to all the others.
  return range(n + 1).map((i) => range(n).map((k) => (i <= k ? 1 : i === k + 1 ? -(k + 1) : 0) / sqrt((k + 1) * (k + 2))));
}

const PHI = (1 + sqrt(5)) / 2;
const EVEN = range(4).flatMap((a) => range(4).flatMap((b) => range(4).flatMap((c) => range(4).map((d) => [a, b, c, d]))))
  .filter((p) => new Set(p).size === 4 && p.flatMap((x, i) => p.slice(i + 1).filter((y) => y < x)).length % 2 === 0);

/** 120 corners: those of a 16-cell and of a 4-cube, and 96 more from the golden ratio. */
const sixHundred = () => [
  ...units(4), ...signs(4).map((p) => p.map((x) => x / 2)),
  ...EVEN.flatMap((order) => signs(3).map(([a, b, c]) => { const p = [(a * PHI) / 2, b / 2, c / (2 * PHI), 0]; return order.map((i) => p[i]); })),
];

/** The middles of the 600 tetrahedra: each is four corners that are all neighbours of each other. */
function hundredTwenty() {
  const points = sixHundred(), near = PHI / 2 - 1e-6; // cosine of the angle between neighbours
  const next = points.map((p) => range(points.length).filter((j) => { const c = inner(p, points[j]); return c > near && c < 1 - 1e-6; }));
  const joined = next.map((list) => new Set(list));
  const middles = [];
  points.forEach((_, a) => {
    for (const b of next[a]) if (b > a) for (const c of next[b]) if (c > b && joined[a].has(c)) for (const d of next[c]) {
      if (d > c && joined[a].has(d) && joined[b].has(d)) middles.push(unit(range(4).map((i) => points[a][i] + points[b][i] + points[c][i] + points[d][i])));
    }
  });
  return middles;
}

/** [corners, directions of facets]. The dual of a polytope exchanges the two. */
const FAMILIES = {
  simplex: (n) => [simplex(n), minus(simplex(n))],
  cube: (n) => [signs(n), units(n)],
  cross: (n) => [units(n), signs(n)],
  cell24: () => [units(4).concat(signs(4).map((p) => p.map((x) => x / 2))), range(4).flatMap((i) => range(i).flatMap((j) => signs(2).map(([s, t]) => range(4).map((k) => (k === i ? s : k === j ? t : 0)))))],
  cell600: () => [sixHundred(), hundredTwenty()],
  cell120: () => [hundredTwenty(), sixHundred()],
  /** All pairs of a point of one polygon and a point of another. */
  duoprism(_, p, q) {
    const corner = (n, i) => [cos((2 * PI * i) / n), sin((2 * PI * i) / n)], normal = (n, i) => corner(n, i + 0.5);
    return [
      range(p).flatMap((i) => range(q).map((j) => [...corner(p, i), ...corner(q, j)])),
      [...range(p).map((i) => [...normal(p, i), 0, 0]), ...range(q).map((j) => [0, 0, ...normal(q, j)])],
    ];
  },
};

export const ALWAYS_FOUR = new Set(['cell24', 'cell600', 'cell120', 'duoprism']);
const built = new Map();

/**
 * @returns {{dimension: number, points: number[][], faces: number[][][]}} corners at distance 1 from the centre;
 *   faces[k] lists the k-dimensional faces, each as the increasing numbers of its corners
 */
export function polytope(name, n, p, q) {
  const key = [name, ALWAYS_FOUR.has(name) ? 4 : n, ...(name === 'duoprism' ? [p, q] : [])].join();
  if (!built.has(key)) {
    const [corners, normals] = FAMILIES[name](n, p, q), points = corners.map(unit);
    if (built.size > 40) built.clear();
    built.set(key, { dimension: points[0].length, points, faces: allFaces(points, normals) });
  }
  return built.get(key);
}

function allFaces(points, normals) {
  const n = points[0].length, faces = new Array(n);
  faces[n - 1] = normals.map((normal) => {
    const heights = points.map((p) => inner(normal, p)), top = Math.max(...heights);
    return range(points.length).filter((i) => heights[i] > top - 1e-9);
  });
  const facetsAt = points.map(() => []);
  faces[n - 1].forEach((facet, f) => facet.forEach((i) => facetsAt[i].push(f)));
  for (let k = n - 1; k > 1; k--) {
    const found = new Map();
    for (const face of faces[k]) {
      const shared = new Map();
      for (const i of face) for (const f of facetsAt[i]) if (shared.has(f)) shared.get(f).push(i); else shared.set(f, [i]);
      // A face of dimension k - 1 has at least k corners. The whole face is what it shares with facets that contain it.
      const parts = new Map([...shared.values()].filter((part) => part.length >= k && part.length < face.length).map((part) => [part.join(), part]));
      const largest = [];
      for (const [id, part] of [...parts].sort(([, a], [, b]) => b.length - a.length)) {
        if (largest.some((other) => part.every((i) => other.has(i)))) continue;
        largest.push(new Set(part));
        found.set(id, part);
      }
    }
    faces[k - 1] = [...found.values()];
  }
  faces[0] = points.map((_, i) => [i]);
  return faces;
}

/** Corners of a polygon in the order in which its edges join them. */
export function loopOf(polygon, edges) {
  const inside = new Set(polygon), next = new Map(polygon.map((i) => [i, []]));
  for (const [a, b] of edges) if (inside.has(a) && inside.has(b)) { next.get(a).push(b); next.get(b).push(a); }
  const loop = [polygon[0]];
  let before = null;
  while (loop.length < polygon.length) {
    const at = loop.at(-1), to = next.get(at).find((i) => i !== before);
    before = at;
    loop.push(to);
  }
  return loop;
}

/**
 * Turn points in a plane that two axes span. In space one says "about an axis", but that axis is only the one direction
 * that is left over. In four dimensions two are left over, so naming the plane is the only way that still works.
 * @param {[number, number, number][]} turns [axis, axis, angle]: the first moves towards the second
 */
export function turned(points, turns) {
  const used = turns.filter(([, , angle]) => angle !== 0).map(([a, b, angle]) => [a, b, cos(angle), sin(angle)]);
  return points.map((point) => {
    const p = [...point];
    for (const [a, b, c, s] of used) { const x = p[a], y = p[b]; p[a] = c * x - s * y; p[b] = s * x + c * y; }
    return p;
  });
}

/**
 * The shadow in three dimensions. Seen from the distance `eye` along the last axis, a point at height w appears
 * larger by the factor eye / (eye - w). Doing this once for each dimension too many leaves three. Straight edges stay straight.
 * Without a distance the last coordinates are dropped, as for a shadow in sunlight.
 */
export function shadow(points, eye = Infinity) {
  return points.map((point) => {
    let p = point;
    for (let k = point.length - 1; k >= 3; k--) {
      const grow = eye === Infinity ? 1 : eye / (eye - p[k]);
      p = p.slice(0, k).map((x) => x * grow);
    }
    return range(3).map((i) => p[i] ?? 0);
  });
}

/** With corners at distance 1, how far away the eye must be at least so that it is outside in every step. */
export const nearestEye = (dimension) => sqrt(Math.max(0, dimension - 3));

/** The direction from the centre to the middle of the first face of a dimension. */
export function towards({ points, faces }, k) {
  const face = faces[k][0];
  return unit(range(points[0].length).map((axis) => face.reduce((sum, i) => sum + points[i][axis], 0)));
}

/**
 * Where a flat three-dimensional space cuts a four-dimensional polytope: the points on edges that pass through it.
 * They are the corners of the slice, because an edge meets the space in one point.
 * @param {number[]} normal unit vector @param {number} height
 * @returns {number[][]} points in the slice, turned so that `normal` becomes the axis that is dropped
 */
export function slicePoints({ points, faces }, normal, height) {
  const heights = points.map((p) => inner(normal, p) - height), level = 1e-9;
  const cut = points.filter((_, i) => abs(heights[i]) <= level);
  for (const [a, b] of faces[1]) {
    const x = heights[a], y = heights[b];
    if (abs(x) <= level || abs(y) <= level || x * y > 0) continue;
    const t = x / (x - y);
    cut.push(points[a].map((from, i) => from + t * (points[b][i] - from)));
  }
  // The shortest turn that takes `normal` to the last axis e: p -> p - (p.(n+e) / (1 + n.e)) (n+e) + 2 (p.n) e.
  const w = normal.length - 1, sum = normal.map((x, i) => x + (i === w ? 1 : 0)), size = 1 + normal[w];
  return cut.map((p) => (size < 1e-12 ? [p[0], p[1], -p[2]] : range(3).map((i) => p[i] - (inner(p, sum) / size) * sum[i])));
}

/** n over k. */
export function choose(n, k) {
  let result = 1;
  for (let i = 1; i <= k; i++) result = (result * (n - k + i)) / i;
  return result;
}
