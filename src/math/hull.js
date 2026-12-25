/**
 * The convex hull: the shape of a skin stretched around points.
 *
 * METHOD. Start with a tetrahedron and add the points one at a time. A new point either lies inside, or it
 * sees some of the faces. Those are removed. The hole has one closed rim, the horizon, and joining the point
 * to each edge of the rim closes it again. The signs come from exact.js, so the hull is always closed.
 *
 * This gives triangles. A square side of a cube arrives as two of them, so neighbours in a common plane are
 * merged afterwards.
 */
import { side } from './exact.js';
import { cross, dot, length, scale, sub } from './vec3.js';

const SAME = 1e-9; // points closer than this share of the size count as one
const FLAT = 1e-8; // and points this close to a plane count as lying in it

/**
 * @param {number[][]} given
 * @returns {{points: number[][], faces: number[][], origin: number[]}} faces run anticlockwise seen from
 *   outside; `origin[i]` is the place of corner i in the given list
 */
export function convexHull(given) {
  const size = given.reduce((most, p) => Math.max(most, length(sub(p, given[0]))), 0);
  const kept = [];
  given.forEach((p, i) => { if (kept.every((j) => length(sub(p, given[j])) > SAME * size)) kept.push(i); });
  const triangles = triangulate(given, kept, size);
  const faces = merge(given, triangles, size);

  // A point along an edge touches only two faces. It is not a corner.
  const touching = new Map();
  for (const face of faces) for (const i of face) touching.set(i, (touching.get(i) ?? 0) + 1);
  const origin = [...touching.keys()].filter((i) => touching.get(i) > 2).sort((a, b) => a - b);
  const place = new Map(origin.map((i, k) => [i, k]));
  return { points: origin.map((i) => given[i]), faces: faces.map((face) => face.filter((i) => place.has(i)).map((i) => place.get(i))), origin };
}

/** The point with the largest value, and that value. */
function farthest(list, measure) {
  let best = -1, most = -Infinity;
  for (const i of list) { const value = measure(i); if (value > most) { most = value; best = i; } }
  return [best, most];
}

function triangulate(points, kept, size) {
  const flat = () => { throw new Error('The points lie in one plane, so they enclose no volume'); };
  if (kept.length < 4) flat();
  const a = kept[0];
  const [b] = farthest(kept, (i) => length(sub(points[i], points[a])));
  const along = sub(points[b], points[a]);
  const [c, width] = farthest(kept, (i) => length(cross(along, sub(points[i], points[a]))) / length(along));
  if (!(width > FLAT * size)) flat();
  const normal = cross(along, sub(points[c], points[a]));
  const [d, height] = farthest(kept, (i) => Math.abs(dot(normal, sub(points[i], points[a]))) / length(normal));
  if (!(height > FLAT * size)) flat();

  const start = side(points[a], points[b], points[c], points[d]) < 0 ? [a, b, c] : [a, c, b];
  const [p, q, r] = start;
  let faces = [start, [q, p, d], [r, q, d], [p, r, d]];
  const count = points.length;
  for (const i of kept) {
    if (i === a || i === b || i === c || i === d) continue;
    const seen = [], hidden = [];
    for (const face of faces) (side(points[face[0]], points[face[1]], points[face[2]], points[i]) > 0 ? seen : hidden).push(face);
    if (!seen.length) continue;
    const edges = new Set(seen.flatMap(([x, y, z]) => [x * count + y, y * count + z, z * count + x]));
    for (const edge of edges) {
      const from = Math.floor(edge / count), to = edge % count;
      if (!edges.has(to * count + from)) hidden.push([from, to, i]); // the face behind this edge stays: horizon
    }
    faces = hidden;
  }
  return faces;
}

/** Join triangles that lie in one plane into polygons. */
function merge(points, triangles, size) {
  const count = points.length;
  const owner = new Map();
  triangles.forEach((face, t) => face.forEach((from, k) => owner.set(from * count + face[(k + 1) % 3], t)));
  const normals = triangles.map(([a, b, c]) => cross(sub(points[b], points[a]), sub(points[c], points[a])));
  // Large triangles know their plane best, and thin ones hardly at all, so the large ones choose first.
  const order = triangles.map((_, t) => t).sort((s, t) => length(normals[t]) - length(normals[s]));
  const region = new Array(triangles.length).fill(-1);
  const faces = [];
  for (const seed of order) {
    if (region[seed] >= 0) continue;
    const normal = scale(normals[seed], 1 / length(normals[seed])), at = points[triangles[seed][0]];
    const inPlane = (t) => triangles[t].every((i) => Math.abs(dot(normal, sub(points[i], at))) <= FLAT * size);
    const members = [seed], next = new Map();
    region[seed] = seed;
    for (const t of members) {
      triangles[t].forEach((from, k) => {
        const to = triangles[t][(k + 1) % 3], across = owner.get(to * count + from);
        if (region[across] < 0 && inPlane(across)) { region[across] = seed; members.push(across); }
      });
    }
    for (const t of members) {
      triangles[t].forEach((from, k) => {
        const to = triangles[t][(k + 1) % 3];
        if (region[owner.get(to * count + from)] !== seed) next.set(from, to);
      });
    }
    const [first] = next.keys(), loop = [first];
    for (let i = next.get(first); i !== first; i = next.get(i)) loop.push(i);
    faces.push(loop);
  }
  return faces;
}
