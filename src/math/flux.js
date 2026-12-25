/**
 * Flux through a surface, and the two theorems that say what it equals.
 *
 * FLUX. The patch between (u, v) and (u + du, v + dv) is a small parallelogram with vector area
 * r_u x r_v du dv, and fluid of velocity F crosses it at the rate F . (r_u x r_v) du dv. Adding all
 * patches gives a double integral over the (u, v) rectangle. No unit normal is needed, so a point where
 * the parametrization collapses, such as a pole, contributes 0 and causes no trouble.
 *
 * STOKES. The flux of curl F equals the circulation of F around the edge. The edge of the surface is the
 * image of the rectangle's boundary, with whatever is glued together left out.
 *
 * DIVERGENCE THEOREM. For a closed surface the flux equals the integral of div F over the inside. We have
 * no description of the inside, but we do not need one: join every surface point to one centre c. Then
 * c + s (r(u, v) - c) with 0 < s < 1 sweeps the solid, and its volume element is
 *     s^2 (r - c) . (r_u x r_v) ds du dv.
 * This is signed. Where a segment passes outside the solid and back in, the outside part is swept once
 * with each sign and cancels, so the formula holds for every closed shape and not only for convex ones.
 *
 * Both sides of each theorem are computed independently, so their agreement is a real check.
 */
import { dot, length } from './vec3.js';

/** Nodes and weights of the 8-point Gauss-Legendre rule on [-1, 1]: exact for polynomials up to degree 15. */
const GAUSS = [
  [0.1834346424956498, 0.362683783378362], [0.525532409916329, 0.3137066458778873],
  [0.7966664774136267, 0.2223810344533745], [0.9602898564975363, 0.1012285362903763],
].flatMap(([x, w]) => [[-x, w], [x, w]]).sort((a, b) => a[0] - b[0]);

/** The rule repeated on equal parts of an interval. */
export function quadrature([low, high], parts) {
  const half = (high - low) / parts / 2;
  const nodes = new Float64Array(8 * parts), weights = new Float64Array(8 * parts);
  for (let i = 0; i < parts; i++) {
    GAUSS.forEach(([x, w], k) => {
      nodes[8 * i + k] = low + half * (2 * i + 1 + x);
      weights[8 * i + k] = half * w;
    });
  }
  return { nodes, weights };
}

/**
 * Two estimates that agree this well, as a share of the scale, settle an integral. For a smooth integrand
 * halving the parts divides the error by about 2^16, so the finer estimate, which is the one reported, is
 * then far more accurate than this.
 */
const SETTLED = 1e-6;

/**
 * Evaluate on finer and finer grids until two successive estimates agree.
 * `estimate(parts)` returns { name: [value, scale] }, where scale is the integral of the absolute value:
 * it says what counts as small when positive and negative parts cancel.
 * @returns {Record<string, {value: number | null, error: number, scale: number, settled: boolean}>}
 */
function refine(levels, estimate) {
  let before = null;
  let result = null;
  for (const parts of levels) {
    const now = estimate(parts);
    if (before) {
      result = Object.fromEntries(Object.entries(now).map(([name, [value, scale]]) => {
        if (!Number.isFinite(value) || !Number.isFinite(scale)) return [name, { value: null, error: Infinity, scale, settled: false }];
        const error = Math.abs(value - before[name][0]);
        // Rounding leaves about 1e-16 of the scale where the exact answer is 0.
        return [name, { value: Math.abs(value) <= 1e-13 * scale ? 0 : value, error, scale, settled: error <= SETTLED * scale }];
      }));
      if (Object.values(result).every(({ settled }) => settled)) break;
    }
    before = now;
  }
  return result;
}

/** Vector area r_u x r_v at grid point i of a first-order surface sample. */
function areaAt([X, Y, Z], i, out) {
  const ax = X[1][i], ay = Y[1][i], az = Z[1][i], bx = X[2][i], by = Y[2][i], bz = Z[2][i];
  out[0] = ay * bz - az * by; out[1] = az * bx - ax * bz; out[2] = ax * by - ay * bx;
}

/** Area and flux, and the flux of the curl unless the surface is closed, where it is always 0. */
function overSurface(surface, field, parts, withCurl) {
  const u = quadrature(surface.domain.u, parts), v = quadrature(surface.domain.v, parts);
  const r = surface.sample(u.nodes, v.nodes);
  const [P, Q, R] = field.sample(r[0][0], r[1][0], r[2][0], withCurl ? 1 : 0);
  const width = u.nodes.length, n = [0, 0, 0];
  let area = 0, flux = 0, fluxSize = 0, spin = 0, spinSize = 0;
  for (let i = 0; i < r[0][0].length; i++) {
    const column = i % width, w = u.weights[column] * v.weights[(i - column) / width];
    areaAt(r, i, n);
    area += w * Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]);
    const through = w * (P[0][i] * n[0] + Q[0][i] * n[1] + R[0][i] * n[2]);
    flux += through; fluxSize += Math.abs(through);
    if (!withCurl) continue;
    spin += w * ((R[2][i] - Q[3][i]) * n[0] + (P[3][i] - R[1][i]) * n[1] + (Q[1][i] - P[2][i]) * n[2]);
    // Sizes are taken before subtracting: a field without curl leaves only rounding, which must count as 0.
    spinSize += w * ((Math.abs(R[2][i]) + Math.abs(Q[3][i])) * Math.abs(n[0]) + (Math.abs(P[3][i]) + Math.abs(R[1][i])) * Math.abs(n[1])
      + (Math.abs(Q[1][i]) + Math.abs(P[2][i])) * Math.abs(n[2]));
  }
  return { area: [area, area], flux: [flux, fluxSize], ...(withCurl && { curl: [spin, spinSize] }) };
}

function overInside(surface, field, parts) {
  const u = quadrature(surface.domain.u, parts), v = quadrature(surface.domain.v, parts), s = quadrature([0, 1], Math.max(1, parts / 4));
  const r = surface.sample(u.nodes, v.nodes);
  const count = r[0][0].length, width = u.nodes.length, n = [0, 0, 0];
  const centre = r.map((axis) => axis[0].reduce((a, b) => a + b, 0) / count);
  const cone = new Float64Array(count); // weight times (r - c) . (r_u x r_v)
  for (let i = 0; i < count; i++) {
    const column = i % width;
    areaAt(r, i, n);
    cone[i] = u.weights[column] * v.weights[(i - column) / width]
      * ((r[0][0][i] - centre[0]) * n[0] + (r[1][0][i] - centre[1]) * n[1] + (r[2][0][i] - centre[2]) * n[2]);
  }
  const place = r.map(() => new Float64Array(count));
  let volume = 0, volumeSize = 0, div = 0, divSize = 0;
  s.nodes.forEach((t, k) => {
    r.forEach((axis, a) => { for (let i = 0; i < count; i++) place[a][i] = centre[a] + t * (axis[0][i] - centre[a]); });
    const [P, Q, R] = field.sample(...place, 1);
    for (let i = 0; i < count; i++) {
      const w = cone[i] * s.weights[k] * t * t;
      volume += w; volumeSize += Math.abs(w);
      div += w * (P[1][i] + Q[2][i] + R[3][i]);
      divSize += Math.abs(w) * (Math.abs(P[1][i]) + Math.abs(Q[2][i]) + Math.abs(R[3][i]));
    }
  });
  return { volume: [volume, volumeSize], div: [div, divSize] };
}

const EDGE_POINTS = 97;

/**
 * How the four sides of the (u, v) rectangle lie in space. Two opposite sides that trace the same curve
 * are glued together, and a side that shrinks to a point is no edge either. If two sides match in
 * opposite directions with opposite normals, the surface has only one side, like a Moebius strip.
 *
 * `edges` lists what is left, each side in the direction that keeps the surface on its left.
 */
export function boundary(surface) {
  const { u, v } = surface.domain;
  const along = ([low, high]) => Float64Array.from({ length: EDGE_POINTS }, (_, i) => low + ((high - low) * i) / (EDGE_POINTS - 1));
  const side = (axis, at, sign) => {
    const sample = axis === 'u' ? surface.sample(along(u), [at]) : surface.sample([at], along(v));
    const points = Array.from({ length: EDGE_POINTS }, (_, i) => sample.map((c) => c[0][i]));
    const normals = points.map((_, i) => { const n = [0, 0, 0]; areaAt(sample, i, n); return n; });
    return { axis, at, sign, points, normals };
  };
  const pairs = [[side('u', v[0], 1), side('u', v[1], -1)], [side('v', u[1], 1), side('v', u[0], -1)]];
  const all = pairs.flat(2).flatMap(({ points }) => points);
  const size = Math.max(...[0, 1, 2].map((a) => {
    const values = all.map((p) => p[a]);
    return Math.max(...values.map(Math.abs));
  }));
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= 1e-9 * size;
  const point = ({ points }) => points.every((p) => near(p, points[0]));
  const mirrored = (list) => [...list].reverse();

  let oneSided = false;
  const edges = [];
  for (const [a, b] of pairs) {
    const open = [a, b].filter((each) => !point(each));
    if (open.length === 2) {
      if (a.points.every((p, i) => near(p, b.points[i]))) continue;
      const back = mirrored(b.points), normals = mirrored(b.normals);
      if (a.points.every((p, i) => near(p, back[i])) && a.normals.every((n, i) => dot(n, normals[i]) <= 0) && a.normals.some((n) => length(n) > 0)) {
        oneSided = true;
        continue;
      }
    }
    edges.push(...open.map(({ axis, at, sign, points }) => ({ axis, at, sign, points: sign > 0 ? points : mirrored(points) })));
  }
  return { edges, oneSided, closed: !edges.length && !oneSided };
}

function aroundEdge(surface, field, edges, parts) {
  let total = 0, size = 0;
  for (const { axis, at, sign } of edges) {
    const { nodes, weights } = quadrature(surface.domain[axis], parts);
    const r = axis === 'u' ? surface.sample(nodes, [at]) : surface.sample([at], nodes);
    const F = field.sample(r[0][0], r[1][0], r[2][0]);
    const d = axis === 'u' ? 1 : 2;
    nodes.forEach((_, i) => {
      const step = weights[i] * (F[0][0][i] * r[0][d][i] + F[1][0][i] * r[1][d][i] + F[2][0][i] * r[2][d][i]);
      total += sign * step; size += Math.abs(step);
    });
  }
  return { circulation: [total, size] };
}

/**
 * Every integral of a field over a surface that has a meaning for it.
 * @returns {{oneSided: boolean, closed: boolean, edges: object[], area, flux?, curl?, circulation?, volume?, div?}}
 *   integrals as described at `refine`
 */
export function fluxIntegrals(surface, field) {
  const { edges, oneSided, closed } = boundary(surface);
  const { area, flux, curl } = refine([2, 4, 8, 16], (parts) => overSurface(surface, field, parts, !closed));
  if (oneSided) return { oneSided, closed, edges, area };
  return {
    oneSided, closed, edges, area, flux, ...(curl && { curl }),
    ...(edges.length && refine([2, 4, 8, 16, 32, 64], (parts) => aroundEdge(surface, field, edges, parts))),
    ...(closed && refine([2, 4, 8], (parts) => overInside(surface, field, parts))),
  };
}

/** Signed normal component F . n at each point of a tessellation; NaN where either is undefined. */
export function normalComponent(field, positions, normals) {
  const count = positions.length / 3;
  const [xs, ys, zs, out] = Array.from({ length: 4 }, () => new Float64Array(count));
  for (let i = 0; i < count; i++) { xs[i] = positions[3 * i]; ys[i] = positions[3 * i + 1]; zs[i] = positions[3 * i + 2]; }
  const [[P], [Q], [R]] = field.sample(xs, ys, zs);
  for (let i = 0; i < count; i++) out[i] = P[i] * normals[3 * i] + Q[i] * normals[3 * i + 1] + R[i] * normals[3 * i + 2];
  return out;
}
