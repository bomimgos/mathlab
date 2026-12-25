/**
 * Curvature of surfaces: how much, in which directions, and what it adds up to.
 *
 * Cut a surface with a plane that contains its normal. The cut is a curve, and its curvature depends on the
 * direction of the plane. Close to the point the surface is the graph of a quadratic form over its tangent
 * plane, and a quadratic form in the plane is a symmetric 2 x 2 matrix S. So the curvature in the direction
 * at angle t to an eigenvector of S is, by Euler's formula,
 *     k(t) = k1 cos^2 t + k2 sin^2 t,
 * with the largest and smallest values in two perpendicular directions. K = k1 k2 and H = (k1 + k2) / 2.
 */
import { boundary } from './boundary.js';
import { quadrature, refine } from './integrate.js';
import { add, cross, dot, length, scale } from './vec3.js';

const STRIP = 8; // rows; `quadrature` always gives a multiple of 8
const UMBILIC = 1e-9; // relative difference of k1 and k2 below which all directions count as equal

/**
 * Principal curvatures k1 >= k2 and unit vectors along them, from a regular frame of `localGeometry`.
 * `basis` is an orthonormal pair in the tangent plane that starts along r_u.
 */
export function principal({ ru, n, E, F, area, L, M, N }) {
  const e1 = scale(ru, 1 / Math.sqrt(E)), e2 = cross(n, e1);
  // S in that basis. The second vector is (r_v - (F/E) r_u) scaled by sqrt(E) / area.
  const a = L / E, b = (M - (F / E) * L) / area, c = ((N - 2 * (F / E) * M + (F / E) ** 2 * L) * E) / area ** 2;
  const middle = (a + c) / 2, spread = Math.hypot((a - c) / 2, b);
  const umbilic = spread <= UMBILIC * (Math.abs(a) + Math.abs(b) + Math.abs(c));
  const angle = umbilic ? 0 : Math.atan2(b, (a - c) / 2) / 2;
  const at = (t) => add(scale(e1, Math.cos(t)), scale(e2, Math.sin(t)));
  return { k1: middle + spread, k2: middle - spread, directions: [at(angle), at(angle + Math.PI / 2)], umbilic, basis: [e1, e2] };
}

/** K, H and the area element at each point of a second-order sample; NaN where the frame collapses. */
export function curvatures([X, Y, Z]) {
  const count = X[0].length;
  const K = new Float64Array(count), H = new Float64Array(count), area = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const ax = X[1][i], ay = Y[1][i], az = Z[1][i], bx = X[2][i], by = Y[2][i], bz = Z[2][i];
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const E = ax * ax + ay * ay + az * az, F = ax * bx + ay * by + az * bz, G = bx * bx + by * by + bz * bz;
    const det = nx * nx + ny * ny + nz * nz, size = Math.sqrt(det);
    area[i] = size;
    if (!(size > 1e-9 * Math.sqrt(E * G))) { K[i] = H[i] = NaN; continue; }
    const L = (X[3][i] * nx + Y[3][i] * ny + Z[3][i] * nz) / size;
    const M = (X[4][i] * nx + Y[4][i] * ny + Z[4][i] * nz) / size;
    const N = (X[5][i] * nx + Y[5][i] * ny + Z[5][i] * nz) / size;
    K[i] = (L * N - M * M) / det;
    H[i] = (E * N - 2 * F * M + G * L) / (2 * det);
  }
  return { K, H, area };
}

/** What `principal` needs at one point of a second-order sample, or null where the frame collapses. */
export function frameAt(sample, i) {
  const [p, ru, rv, ruu, ruv, rvv] = [0, 1, 2, 3, 4, 5].map((component) => vector(sample, component, i));
  const E = dot(ru, ru), F = dot(ru, rv), G = dot(rv, rv);
  const normal = cross(ru, rv), area = length(normal);
  if (!(area > 1e-9 * Math.sqrt(E * G)) || ![...ruu, ...ruv, ...rvv].every(Number.isFinite)) return null;
  const n = scale(normal, 1 / area);
  return { p, ru, rv, n, E, F, G, area, L: dot(ruu, n), M: dot(ruv, n), N: dot(rvv, n) };
}

const vector = (sample, component, i) => [sample[0][component][i], sample[1][component][i], sample[2][component][i]];

/**
 * All the terms of the Gauss-Bonnet theorem, each computed by itself:
 *     (integral of K over the surface) + (turning along its edge) + (turning at its corners and tips) = 2 pi chi.
 *
 * The picture behind it: walk around a small triangle on the surface and add up how much you turn. On a
 * plane it is always 2 pi. On a curved surface it differs by the K inside. Cover the surface with triangles
 * and add: turns along shared sides cancel, and what is left counts vertices, edges and faces.
 *
 * A point with total angle A around it contributes 2 pi - A, which is 0 where the surface is smooth and
 * positive at the tip of a cone. A corner on the edge contributes pi - A.
 *
 * Fields are { value, error, settled } as described at `refine`.
 */
export function gaussBonnet(surface) {
  const { sides, vertices, chi, oneSided, closed } = boundary(surface);
  const { total, area } = refine([2, 4, 8, 16], (parts) => {
    const u = quadrature(surface.domain.u, parts), v = quadrature(surface.domain.v, parts);
    let sum = 0, size = 0, covered = 0, sample;
    // A few rows at a time, in the same arrays: they stay in the processor's cache, and nothing is allocated.
    for (let start = 0; start < v.nodes.length; start += STRIP) {
      sample = surface.sample(u.nodes, v.nodes.subarray(start, start + STRIP), 2, sample);
      const { K, area } = curvatures(sample);
      for (let row = 0, i = 0; row < STRIP; row++) {
        for (let column = 0; column < u.nodes.length; column++, i++) {
          if (area[i] === 0) continue;
          const w = u.weights[column] * v.weights[start + row] * area[i];
          sum += K[i] * w; size += Math.abs(K[i]) * w; covered += w;
        }
      }
    }
    return { total: [sum, 1 + size], area: [covered, covered] }; // angles: 1 is a natural unit
  });

  const levels = [2, 4, 8, 16, 32];
  const nothing = { value: 0, error: 0, scale: 1, settled: true };
  /** Integral of the geodesic curvature: how much a walk along the side turns within the surface. */
  const turning = (list) => (list.length ? refine(levels, (parts) => {
    let sum = 0, size = 1;
    for (const { axis, at, sign } of list) {
      const { nodes, weights } = quadrature(surface.domain[axis], parts);
      const sample = axis === 'u' ? surface.sample(nodes, [at], 2) : surface.sample([at], nodes, 2);
      const [first, second] = axis === 'u' ? [1, 3] : [2, 5];
      weights.forEach((w, i) => {
        const n = cross(vector(sample, 1, i), vector(sample, 2, i)), d = vector(sample, first, i);
        const step = (w * sign * dot(n, cross(d, vector(sample, second, i)))) / (length(n) * dot(d, d));
        sum += step; size += Math.abs(step);
      });
    }
    return { turn: [sum, size] };
  }).turn : nothing);

  /** Angle swept at a collapsed side by the curves that leave it. */
  const swept = ({ axis, at }) => refine(levels, (parts) => {
    const { nodes, weights } = quadrature(surface.domain[axis], parts);
    const sample = axis === 'u' ? surface.sample(nodes, [at], 2) : surface.sample([at], nodes, 2);
    let sum = 0;
    weights.forEach((w, i) => {
      const t = vector(sample, axis === 'u' ? 2 : 1, i);
      sum += (w * length(cross(t, vector(sample, 4, i)))) / dot(t, t);
    });
    return { angle: [sum, 1 + sum] };
  }).angle;

  const side = (axis, end) => sides.find((each) => each.axis === axis && each.end === end);
  const corners = { ...nothing }, tips = { ...nothing };
  for (const group of vertices) {
    let angle = 0, error = 0, settled = true, onEdge = false;
    const points = new Set();
    for (const [i, j] of group) {
      const touching = [side('u', j), side('v', i)];
      onEdge ||= touching.some(({ state }) => state === 'open');
      const collapsed = touching.filter(({ state }) => state === 'point');
      if (collapsed.length) { collapsed.forEach((each) => points.add(each)); continue; }
      const { ru, rv } = surface.jet(surface.domain.u[i], surface.domain.v[j]);
      const a = scale(ru, i ? -1 : 1), b = scale(rv, j ? -1 : 1);
      angle += Math.atan2(length(cross(a, b)), dot(a, b));
    }
    for (const each of points) {
      const part = swept(each);
      angle += part.value ?? NaN; error += part.error; settled &&= part.settled;
    }
    const target = onEdge ? corners : tips;
    const value = (onEdge ? Math.PI : 2 * Math.PI) - angle;
    target.value = Number.isFinite(value) && target.value !== null ? target.value + (Math.abs(value) < 1e-9 ? 0 : value) : null;
    target.error += error;
    target.settled &&= settled && target.value !== null;
  }
  // Along a smooth seam the turning on its two sides cancels. What does not cancel is a crease.
  const seams = turning(sides.filter(({ state }) => state === 'glued' || state === 'mirrored'));
  return { chi, oneSided, closed, area, total, edge: turning(sides.filter(({ state }) => state === 'open')), corners, tips, seams };
}
