/**
 * The shape of a surface as a whole, read off from its (u, v) rectangle.
 *
 * The rectangle's four sides are compared in space. Two opposite sides that trace the same curve are glued
 * together, and a side that shrinks to a point is no edge either. If two sides match in opposite directions
 * with opposite normals, the surface has only one side, like a Moebius strip.
 *
 * EULER CHARACTERISTIC. Seen this way the surface is one face, its sides are edges and its corners are
 * vertices, some of them identified. So chi = V - E + 1 is a matter of counting, with no geometry in it.
 */
import { areaAt } from './surface.js';
import { dot, length } from './vec3.js';

const EDGE_POINTS = 97;
const known = new WeakMap();

/**
 * `edges` lists the open sides, each in the direction that keeps the surface on its left. `sides` describes
 * all four; `state` is 'open', 'glued', 'mirrored' (glued in the opposite direction) or 'point'.
 * `vertices` groups the rectangle's corners, written as [end of u, end of v], that are one point of the surface.
 */
export function boundary(surface) {
  if (!known.has(surface)) known.set(surface, compareSides(surface));
  return known.get(surface);
}

function compareSides(surface) {
  const { u, v } = surface.domain;
  const along = ([low, high]) => Float64Array.from({ length: EDGE_POINTS }, (_, i) => low + ((high - low) * i) / (EDGE_POINTS - 1));
  const side = (axis, end, sign) => {
    const at = (axis === 'u' ? v : u)[end];
    const sample = axis === 'u' ? surface.sample(along(u), [at]) : surface.sample([at], along(v));
    const points = Array.from({ length: EDGE_POINTS }, (_, i) => sample.map((c) => c[0][i]));
    const normals = points.map((_, i) => { const n = [0, 0, 0]; areaAt(sample, i, n); return n; });
    return { axis, end, at, sign, points, normals, state: 'open' };
  };
  const pairs = [[side('u', 0, 1), side('u', 1, -1)], [side('v', 1, 1), side('v', 0, -1)]];
  let size = 0;
  for (const { points } of pairs.flat()) for (const p of points) for (const x of p) if (Math.abs(x) > size) size = Math.abs(x);
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= 1e-9 * size;
  const mirrored = (list) => [...list].reverse();

  for (const [a, b] of pairs) {
    for (const each of [a, b]) if (each.points.every((p) => near(p, each.points[0]))) each.state = 'point';
    if (a.state === 'point' || b.state === 'point') continue;
    const back = mirrored(b.points), normals = mirrored(b.normals);
    if (a.points.every((p, i) => near(p, b.points[i]))) a.state = b.state = 'glued';
    else if (a.points.every((p, i) => near(p, back[i])) && a.normals.every((n, i) => dot(n, normals[i]) <= 0) && a.normals.some((n) => length(n) > 0)) {
      a.state = b.state = 'mirrored';
    }
  }
  const sides = pairs.flat();
  const edges = sides.filter(({ state }) => state === 'open')
    .map(({ axis, at, sign, points }) => ({ axis, at, sign, points: sign > 0 ? points : mirrored(points) }));
  const oneSided = sides.some(({ state }) => state === 'mirrored');

  // Corners are numbered (end of u) + 2 (end of v). Join those that a glued or collapsed side makes equal.
  const group = [0, 1, 2, 3];
  const join = (a, b) => { const from = group[b], to = group[a]; group.forEach((g, i) => { if (g === from) group[i] = to; }); };
  const corner = (axis, end, k) => (axis === 'u' ? k + 2 * end : end + 2 * k);
  for (const { axis, end, state } of sides) {
    if (state === 'point') join(corner(axis, end, 0), corner(axis, end, 1));
    if (state === 'glued') for (const k of [0, 1]) join(corner(axis, 0, k), corner(axis, 1, k));
    if (state === 'mirrored') for (const k of [0, 1]) join(corner(axis, 0, k), corner(axis, 1, 1 - k));
  }
  const vertices = [...new Set(group)].map((g) => [0, 1, 2, 3].filter((i) => group[i] === g).map((i) => [i & 1, i >> 1]));
  const count = pairs.reduce((total, pair) => total + (pair[0].state === 'glued' || pair[0].state === 'mirrored' ? 1 : pair.filter(({ state }) => state === 'open').length), 0);
  return { edges, sides, vertices, chi: vertices.length - count + 1, oneSided, closed: !edges.length && !oneSided };
}
