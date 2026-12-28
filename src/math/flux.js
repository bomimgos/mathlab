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
import { boundary } from './boundary.js';
import { quadrature, refine } from './integrate.js';
import { areaAt } from './surface.js';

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
 * @param {{edges: object[], oneSided: boolean, closed: boolean}} [shape] from `boundary`, if already known
 * @returns {{oneSided: boolean, closed: boolean, area, flux?, curl?, circulation?, volume?, div?}} integrals as described at `refine`
 */
export function fluxIntegrals(surface, field, { edges, oneSided, closed } = boundary(surface)) {
  const { area, flux, curl } = refine([2, 4, 8, 16], (parts) => overSurface(surface, field, parts, !closed));
  if (oneSided) return { oneSided, closed, area };
  return {
    oneSided, closed, area, flux, ...(curl && { curl }),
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
