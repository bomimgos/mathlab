/**
 * Polyhedra as corners and faces. A face lists its corners anticlockwise, seen from outside.
 *
 * Every edge then appears twice, once in each direction: a to b in one face and b to a in its neighbour. The
 * table of these half-edges answers "which face lies across this edge?" in one step, and walking around a face
 * or a corner is a chain of such steps.
 */
import { convexHull } from './hull.js';
import { add, cross, dot, length, scale, sub } from './vec3.js';

const { PI, cos, sin, sqrt } = Math;

/**
 * @param {number[][]} points @param {number[][]} faces
 * @param {number[]} [kinds] a number per face that says which ones belong together; the number of sides if left out
 */
export function polyhedron(points, faces, kinds = faces.map((face) => face.length)) {
  const across = new Map(), edges = [], sides = [];
  faces.forEach((face, f) => face.forEach((a, i) => {
    const b = face[(i + 1) % face.length];
    if (across.has(a * points.length + b)) throw new Error('Two faces run along an edge in the same direction');
    across.set(a * points.length + b, f);
    const other = across.get(b * points.length + a);
    if (other !== undefined) { edges.push([b, a]); sides.push([other, f]); }
  }));
  if (across.size !== 2 * edges.length) throw new Error('The faces do not close up');
  return {
    points, edges, faces, kinds, sides, names: points.map((_, i) => String(i + 1)), weights: null,
    normals: faces.map((face) => normalOf(points, face)),
    /** The face that runs along the edge from a to b. */
    faceAt: (a, b) => across.get(a * points.length + b),
  };
}

/** Newell's formula: the sum of p x q over the sides is twice the area, pointing outwards. */
function normalOf(points, face) {
  let sum = [0, 0, 0];
  const start = points[face[0]];
  for (let i = 1; i + 1 < face.length; i++) sum = add(sum, cross(sub(points[face[i]], start), sub(points[face[i + 1]], start)));
  return scale(sum, 1 / length(sum));
}

const middle = (points) => scale(points.reduce(add, [0, 0, 0]), 1 / points.length);

/** Throws for anything without faces, because objects of the same kind may be plain graphs. */
export function requireFaces(complex) {
  if (!complex.faces.length) throw Object.assign(new Error('This is a graph without faces. Choose a polyhedron'), { prop: 'source' });
  return complex;
}

export function isConvex({ points, faces, normals }) {
  const size = Math.max(...points.map((p) => length(sub(p, points[0]))));
  return faces.every((face, f) => points.every((p) => dot(normals[f], sub(p, points[face[0]])) <= 1e-7 * size));
}

/**
 * Counts, area, volume, and the angle missing at each corner.
 *
 * Cut the paper model open at a corner and press it flat. The gap that opens is the missing angle. It is the
 * polyhedron's curvature: all of it sits in the corners, and by the Gauss-Bonnet theorem it adds up to 2 pi chi.
 */
export function measure({ points, edges, faces, normals }) {
  const missing = points.map(() => 2 * PI);
  let area = 0, volume = 0;
  faces.forEach((face, f) => {
    face.forEach((corner, i) => {
      const p = points[corner], a = sub(points[face[(i + 1) % face.length]], p), b = sub(points[face.at(i - 1)], p);
      // Angle from a to b, turning about the normal; above pi in a corner that points inwards.
      const angle = Math.atan2(dot(cross(a, b), normals[f]), dot(a, b));
      missing[corner] -= angle < 0 ? angle + 2 * PI : angle;
      if (i > 0 && i + 1 < face.length) {
        const s = points[face[0]], q = points[face[i + 1]];
        area += dot(cross(sub(p, s), sub(q, s)), normals[f]) / 2;
        volume += dot(s, cross(p, q)) / 6;
      }
    });
  });
  return {
    vertices: points.length, edges: edges.length, faces: faces.length, chi: points.length - edges.length + faces.length,
    area, volume, missing, total: missing.reduce((sum, x) => sum + x, 0),
  };
}

const scaled = (points, radius) => {
  const center = middle(points), most = Math.max(...points.map((p) => length(sub(p, center))));
  return points.map((p) => scale(sub(p, center), radius / most));
};
const signs = (n) => Array.from({ length: 2 ** n }, (_, bits) => Array.from({ length: n }, (_, i) => ((bits >> i) & 1 ? -1 : 1)));
const PHI = (1 + sqrt(5)) / 2; // the golden ratio: the diagonal of a regular pentagon with side 1
const turned = (list) => list.flatMap(([x, y, z]) => [[x, y, z], [y, z, x], [z, x, y]]);
const ring = (n, radius, z, shift = 0) => Array.from({ length: n }, (_, i) => [radius * cos((2 * PI * (i + shift)) / n), radius * sin((2 * PI * (i + shift)) / n), z]);
const cube = signs(3);

/** Corners only. The hull finds the faces, so nobody has to type them in, or can get them wrong. */
const CORNERS = {
  tetrahedron: () => cube.filter(([x, y, z]) => x * y * z > 0),
  cube: () => cube,
  octahedron: () => turned([[1, 0, 0], [-1, 0, 0]]),
  dodecahedron: () => [...cube, ...turned(signs(2).map(([s, t]) => [0, s / PHI, t * PHI]))],
  icosahedron: () => turned(signs(2).map(([s, t]) => [0, s, t * PHI])),
  football: () => { // cut each edge of an icosahedron into three equal parts
    const { points, edges } = solid('icosahedron', 1);
    return edges.flatMap(([a, b]) => [[a, b], [b, a]].map(([p, q]) => add(scale(points[p], 2 / 3), scale(points[q], 1 / 3))));
  },
  // Prisms and antiprisms get the height that makes all edges equally long.
  prism: (n) => { const h = sin(PI / n); return [...ring(n, 1, h), ...ring(n, 1, -h)]; },
  antiprism: (n) => { const h = sqrt(cos(PI / n) - cos((2 * PI) / n)) / sqrt(2); return [...ring(n, 1, h), ...ring(n, 1, -h, 0.5)]; },
  pyramid: (n) => [...ring(n, 1, 0), [0, 0, 1]],
};

/** @param {string} shape @param {number} radius distance of the farthest corner from the centre @param {number} [n] sides, where it applies */
export function solid(shape, radius, n = 5) {
  if (shape === 'ring') return frame(radius, n);
  const { points, faces } = convexHull(scaled(CORNERS[shape](n), radius));
  return polyhedron(points, faces);
}

/** A picture frame with n sides: a polyhedron with a hole, so its Euler characteristic is 0. */
function frame(radius, n) {
  const h = radius * 0.22, inner = radius * 0.5;
  const loops = [[radius, -1], [radius, 1], [inner, 1], [inner, -1]].map(([r, z]) => ring(n, r, z * h));
  const faces = [];
  for (let k = 0; k < 4; k++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, l = (k + 1) % 4;
    faces.push([k * n + i, k * n + j, l * n + j, l * n + i]);
  }
  return polyhedron(loops.flat(), faces);
}

/** The hull of points as a polyhedron. */
export function hullOf(points) {
  const { points: corners, faces, origin } = convexHull(points);
  return { ...polyhedron(corners, faces), origin };
}

/** Faces around a corner, anticlockwise seen from outside: cross the edge that enters the corner, again and again. */
export function facesAround({ faces, faceAt }, corner, start) {
  const list = [];
  let f = start;
  do {
    list.push(f);
    const face = faces[f];
    f = faceAt(corner, face.at(face.indexOf(corner) - 1));
  } while (f !== start);
  return list;
}

/**
 * Cut the corners of a convex polyhedron off, deeper and deeper, until only its dual is left.
 *
 * The cut at corner v is the plane v . x = c, at a right angle to the line from the centre to v. When c has
 * fallen far enough, the old faces have shrunk to points, one new face stands for each old corner, and one new
 * corner for each old face. That is the dual, so a cube turns into an octahedron.
 *
 * METHOD. Everything that satisfies n . x <= d for a list of planes is again a hull, seen through the polar map
 * that sends the plane n . x = d to the point n / d. Planes become points, the hull of those points has a face
 * for every corner where planes meet, and mapping back gives the polyhedron.
 *
 * @param {number} amount from 0, the polyhedron itself, to 1, its dual
 */
export function cutCorners(source, amount) {
  if (!isConvex(source)) throw Object.assign(new Error('Only a convex polyhedron has a dual of this kind'), { prop: 'source' });
  const center = middle(source.points);
  const points = source.points.map((p) => sub(p, center));
  const depth = source.faces.map((face, f) => dot(source.normals[f], points[face[0]]));
  const last = Math.min(...depth) ** 2; // with this c for every corner, the dual just fits inside
  const planes = [
    ...source.normals.map((n, f) => scale(n, 1 / depth[f])),
    ...points.map((v) => {
      const first = Math.max(...points.map((w) => dot(v, w))); // the plane that only just touches
      return scale(v, 1 / (first + amount * (last - first)));
    }),
  ];
  const polar = hullOf(planes);
  const corners = polar.faces.map((face, f) => {
    const n = polar.normals[f];
    return add(center, scale(n, 1 / dot(n, polar.points[face[0]])));
  });
  const startAt = new Array(polar.points.length);
  polar.faces.forEach((face, f) => { for (const i of face) startAt[i] ??= f; });
  const faces = polar.points.map((_, i) => facesAround(polar, i, startAt[i]));
  // Kind 0 is what is left of an old face, and kind 1 is a cut.
  return polyhedron(corners, faces, polar.origin.map((i) => (i < source.faces.length ? 0 : 1)));
}

/**
 * Unfold a polyhedron. Keep one face still, let each other face hang on the neighbour through which a breadth-
 * first search reached it, and open all these hinges together.
 *
 * The F - 1 hinges form a tree on the faces. All other edges are cut. If the polyhedron has no holes, the cuts
 * form a tree on the corners, with V - 1 edges: a loop of cuts would make a piece fall off, and a corner that
 * no cut reaches could not be pressed flat. So E = (F - 1) + (V - 1), which is Euler's formula.
 *
 * @param {number} amount from 0, closed, to 1, flat
 * @returns {{faces: number[][][], hinges: number[], cuts: number[]}} corner positions per face, and numbers of edges
 */
export function unfold(source, amount) {
  const { points, faces, normals, sides, edges } = source;
  const up = normals.map((n) => n[2]);
  const root = up.indexOf(Math.min(...up));
  const at = new Array(faces.length); // how each face moves
  at[root] = levelling(normals[root]);
  const touching = faces.map(() => []);
  sides.forEach(([f, g], e) => { touching[f].push([g, e]); touching[g].push([f, e]); });
  const order = [root], hinges = [];
  for (const f of order) {
    for (const [g, e] of touching[f]) {
      if (at[g]) continue;
      const forward = source.faceAt(...edges[e]) === f;
      const [a, b] = (forward ? edges[e] : [...edges[e]].reverse()).map((i) => points[i]);
      const axis = scale(sub(b, a), 1 / length(sub(b, a)));
      const angle = amount * Math.atan2(dot(cross(normals[g], normals[f]), axis), dot(normals[g], normals[f]));
      const parent = at[f];
      at[g] = (p) => parent(add(a, rotate(sub(p, a), axis, angle)));
      order.push(g);
      hinges.push(e);
    }
  }
  const folded = new Set(hinges);
  return { faces: faces.map((face, f) => face.map((i) => at[f](points[i]))), hinges, cuts: edges.map((_, e) => e).filter((e) => !folded.has(e)) };
}

/** The rotation that makes a face with this normal look straight down, so that the net lies level. */
function levelling(normal) {
  const axis = cross(normal, [0, 0, -1]), sine = length(axis);
  if (sine < 1e-12) return normal[2] < 0 ? (p) => p : ([x, y, z]) => [x, -y, -z];
  return (p) => rotate(p, scale(axis, 1 / sine), Math.atan2(sine, -normal[2]));
}

/** Rodrigues' formula: the part along the axis stays, and the rest turns in its plane. */
function rotate(p, axis, angle) {
  const c = cos(angle), s = sin(angle);
  return add(add(scale(p, c), scale(cross(axis, p), s)), scale(axis, dot(axis, p) * (1 - c)));
}
