/**
 * Geodesics: the straightest curves on a surface.
 *
 * Someone who walks straight ahead on a surface feels no sideways push. All their acceleration comes from
 * the surface bending under them, so it points along the normal. For a curve r(u(t), v(t)) the acceleration is
 *     r_u u'' + r_v v'' + (r_uu u'^2 + 2 r_uv u'v' + r_vv v'^2),
 * and asking that its products with r_u and r_v vanish gives two linear equations for u'' and v''. The speed
 * stays constant by itself, because a push along the normal cannot change it.
 *
 * The four numbers u, v, u', v' then move like a flow line in a space of four dimensions, so the same
 * method with automatic step size follows them.
 */
import { boundary } from './boundary.js';
import { Flow } from './flow.js';
import { principal } from './curvature.js';
import { localGeometry } from './surface.js';
import { dot, length } from './vec3.js';

/** The field (u', v', u'', v'') that geodesics follow. */
class GeodesicField {
  constructor(surface) {
    this.surface = surface;
    this.buffers = new Map(); // by number of points: following a curve asks for a few points, thousands of times
  }

  /** The result is overwritten by the next call for as many points. */
  sample(us, vs, du, dv) {
    const count = us.length;
    let buffer = this.buffers.get(count);
    if (!buffer) this.buffers.set(count, (buffer = { jets: undefined, ddu: new Float64Array(count), ddv: new Float64Array(count) }));
    const { ddu, ddv } = buffer;
    const [X, Y, Z] = buffer.jets = this.surface.sampleAt(us, vs, 2, buffer.jets);
    for (let i = 0; i < count; i++) {
      const p = du[i], q = dv[i];
      const ax = X[1][i], ay = Y[1][i], az = Z[1][i], bx = X[2][i], by = Y[2][i], bz = Z[2][i];
      const x = X[3][i] * p * p + 2 * X[4][i] * p * q + X[5][i] * q * q;
      const y = Y[3][i] * p * p + 2 * Y[4][i] * p * q + Y[5][i] * q * q;
      const z = Z[3][i] * p * p + 2 * Z[4][i] * p * q + Z[5][i] * q * q;
      const E = ax * ax + ay * ay + az * az, F = ax * bx + ay * by + az * bz, G = bx * bx + by * by + bz * bz;
      const a = ax * x + ay * y + az * z, b = bx * x + by * y + bz * z, det = E * G - F * F;
      ddu[i] = (F * b - G * a) / det;
      ddv[i] = (F * a - E * b) / det;
    }
    return [[du], [dv], [ddu], [ddv]];
  }
}

/**
 * Which sides a geodesic may cross. Past a seam or a pole the formulas usually continue the same surface, so
 * the parameters can simply run on. That is checked, because beyond the tip of a cone, for example, the
 * formulas describe a different cone.
 */
function crossable(surface) {
  const { u: [u0, u1], v: [v0, v1] } = surface.domain;
  const width = u1 - u0, height = v1 - v0;
  const { sides } = boundary(surface);
  const result = {};
  for (const { axis, end, state } of sides) {
    result[axis + end] = state !== 'open' && [0.13, 0.37, 0.71].every((share) => [1e-3, 2e-2].every((step) => {
      const outward = end ? 1 : -1;
      // The point just outside the side, and the point just inside where the surface should continue.
      const across = axis === 'u' ? height : width, start = axis === 'u' ? v0 : u0, stop = axis === 'u' ? v1 : u1;
      const along = axis === 'u' ? (s) => u0 + s * width : (s) => v0 + s * height;
      const beyond = (end ? stop : start) + outward * step * across;
      const [other, back] = state === 'point' ? [(share + 0.5) % 1, (end ? stop : start) - outward * step * across]
        : [state === 'mirrored' ? 1 - share : share, (end ? start : stop) + outward * step * across];
      const at = (s, t) => (axis === 'u' ? surface.jet(along(s), t) : surface.jet(t, along(s))).p;
      const p = at(share, beyond), q = at(other, back);
      return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) <= 1e-9 * (length(p) + length(q));
    }));
  }
  return result;
}

const PIECES = 240; // drawn pieces of a geodesic, at least

/**
 * Geodesics of unit speed from one point. Angles are measured in the tangent plane from r_u towards r_v.
 * @returns {{frame: object, lines: {points: number[], uv: number[], time: number, reason: string}[]}}
 */
export class GeodesicFan {
  constructor(surface, u, v, angles) {
    this.surface = surface;
    this.frame = localGeometry(surface, u, v);
    if (!this.frame.regular) throw new Error('The surface has no tangent plane at this point');
    const { ru, rv, E, F, G, area } = this.frame;
    const [e1, e2] = principal(this.frame).basis;
    this.basis = [e1, e2];
    const seeds = angles.map((angle) => {
      const d = e1.map((x, i) => x * Math.cos(angle) + e2[i] * Math.sin(angle));
      const a = dot(d, ru), b = dot(d, rv), det = area * area;
      return [u, v, (G * a - F * b) / det, (E * b - F * a) / det];
    });
    const { u: [u0, u1], v: [v0, v1] } = surface.domain;
    const open = crossable(surface);
    const outside = ([x, y]) => (x < u0 && !open.v0) || (x > u1 && !open.v1) || (y < v0 && !open.u0) || (y > v1 && !open.u1);
    this.flow = new Flow(new GeodesicField(surface), seeds, { outside });
  }

  /** The curves up to a length, as points in space. */
  until(distance) {
    return this.flow.until(distance, distance / PIECES).map(({ points, end, time, reason }) => {
      const count = points.length / 4;
      const us = new Float64Array(count), vs = new Float64Array(count);
      for (let i = 0; i < count; i++) { us[i] = points[4 * i]; vs[i] = points[4 * i + 1]; }
      const r = this.surface.sampleAt(us, vs, 0);
      const line = new Array(3 * count);
      for (let i = 0; i < count; i++) for (let a = 0; a < 3; a++) line[3 * i + a] = r[a][0][i];
      return { points: line, uv: end.slice(0, 2), time, reason };
    });
  }
}
