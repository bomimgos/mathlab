/**
 * Parametric surfaces r(u, v): sampling for display, the local frame at a point, and exact ray hits.
 */
import { Program } from './program.js';
import { surfaceFormulas } from './symbolic.js';
import { add, cross, dot, isFinite3, length, scale, solve3, sub } from './vec3.js';

const PARALLEL = 1e-9;
const VANISHED = 1e-12;

/**
 * Whether r_u and r_v fail to span a plane, given |r_u|, |r_v|, |r_u x r_v|, |r| and the domain's widths.
 *
 * There are two ways to fail. The vectors can be parallel, which shows in the sine of their angle. Or one
 * can vanish, as r_u does at a sphere's pole. In floating point it does not become exactly 0 there:
 * cos(pi/2) evaluates to 6e-17, and the normal built from that residue would be noise that looks valid.
 * So each vector is compared, as the distance it covers across the domain, with the size of the surface.
 */
function collapsed(a, b, area, position, width, height) {
  const across = a * width, along = b * height;
  const smallest = VANISHED * (across + along + position);
  return !(area > PARALLEL * a * b && across > smallest && along > smallest && area < Infinity);
}

/**
 * What the rest of the app needs from any surface: a domain, all derivatives at one point, and samples on
 * a grid. How the numbers come about is up to the subclass.
 */
export class Surface {
  /** @param {{u: [number, number], v: [number, number]}} domain */
  constructor(domain) { this.domain = domain; }

  /** Position and all partial derivatives up to second order at one point, as 3-vectors. */
  jet(u, v) { throw new Error('not implemented'); } // eslint-disable-line no-unused-vars

  /**
   * Jets on the grid us x vs: result[axis][component][point]. A caller that samples many times may hand back an
   * earlier result of the same size and order, whose arrays may then be overwritten and returned.
   */
  sample(us, vs, order = 1, earlier) { throw new Error('not implemented'); } // eslint-disable-line no-unused-vars

  /** The same at separate points (us[i], vs[i]). */
  sampleAt(us, vs, order = 2, earlier) { throw new Error('not implemented'); } // eslint-disable-line no-unused-vars

  /** Derivative formulas from symbolic.js, or null when there are none to show. */
  formulas() { return null; }

  contains(u, v) {
    const { u: [u0, u1], v: [v0, v1] } = this.domain;
    return u >= u0 && u <= u1 && v >= v0 && v <= v1;
  }
}

/** Vector area r_u x r_v at grid point i of a first-order surface sample. */
export function areaAt([X, Y, Z], i, out) {
  const ax = X[1][i], ay = Y[1][i], az = Z[1][i], bx = X[2][i], by = Y[2][i], bz = Z[2][i];
  out[0] = ay * bz - az * by; out[1] = az * bx - ax * bz; out[2] = ax * by - ay * bx;
}

/** Beyond this many characters of source, the derivatives would be too long to read anyway. */
const FORMULA_LIMIT = 600;

/** A surface given by three formulas in u and v. */
export class ParametricSurface extends Surface {
  /**
   * @param {object[]} trees syntax trees for x, y, z in terms of u and v
   * @param {{u: [number, number], v: [number, number]}} domain
   * @param {Record<string, number>} parameters
   * @param {Program} [program] reuse the tape when only numbers changed
   */
  constructor(trees, domain, parameters = {}, program) {
    super(domain);
    const names = Object.keys(parameters);
    this.trees = trees;
    this.program = program ?? new Program(trees, ['u', 'v'], names);
    this.values = names.map((name) => parameters[name]);
  }

  jet(u, v) {
    const [x, y, z] = this.program.at([u, v], this.values, 2);
    const vector = (c) => [x[c], y[c], z[c]];
    return { p: vector(0), ru: vector(1), rv: vector(2), ruu: vector(3), ruv: vector(4), rvv: vector(5) };
  }

  sample(us, vs, order = 1, earlier) { return this.program.evaluateGrid(us, vs, this.values, order, earlier); }

  sampleAt(us, vs, order = 2, earlier) { return this.program.evaluate([us, vs], this.values, us.length, order, earlier); }

  /** Formulas contain parameter names, not their numbers, so they last as long as the program does. */
  formulas() {
    if (!formulaCache.has(this.program)) {
      const readable = this.trees.every((tree) => tree.end - tree.start <= FORMULA_LIMIT);
      formulaCache.set(this.program, readable ? surfaceFormulas(this.trees) : null);
    }
    return formulaCache.get(this.program);
  }
}

const formulaCache = new WeakMap();

/**
 * The image of a surface under a linear map M. Because M is linear, d/du of M r is M r_u, and the same
 * holds for every derivative: one matrix product turns exact jets into exact jets.
 */
export class TransformedSurface extends Surface {
  /** @param {Surface} source @param {number[][]} matrix rows */
  constructor(source, matrix) {
    super(source.domain);
    this.source = source;
    this.matrix = matrix;
  }

  jet(u, v) {
    return Object.fromEntries(Object.entries(this.source.jet(u, v)).map(([name, x]) => [name, this.matrix.map((row) => dot(row, x))]));
  }

  sample(us, vs, order = 1) { return this.#map(this.source.sample(us, vs, order)); }
  sampleAt(us, vs, order = 2) { return this.#map(this.source.sampleAt(us, vs, order)); }

  #map([X, Y, Z]) {
    return this.matrix.map(([a, b, c]) => X.map((x, component) => {
      const y = Y[component], z = Z[component], out = new Float64Array(x.length);
      for (let i = 0; i < out.length; i++) out[i] = a * x[i] + b * y[i] + c * z[i];
      return out;
    }));
  }
}

/**
 * The tangent frame, first and second fundamental forms and curvatures at (u, v).
 *
 * `regular` is false where r_u and r_v do not span a plane. The surface may still be smooth there (the
 * pole of a sphere) or not (the tip of a cone); this parametrization cannot tell the two apart, so the
 * normal and curvatures are reported as null and not guessed.
 */
export function localGeometry(surface, u, v) {
  const { p, ru, rv, ruu, ruv, rvv } = surface.jet(u, v);
  const normal = cross(ru, rv);
  const area = length(normal);
  const E = dot(ru, ru), F = dot(ru, rv), G = dot(rv, rv);
  const result = { u, v, p, ru, rv, area, E, F, G, regular: false, n: null, L: null, M: null, N: null, K: null, H: null };
  const { u: [u0, u1], v: [v0, v1] } = surface.domain;
  if (!isFinite3(p) || collapsed(Math.sqrt(E), Math.sqrt(G), area, length(p), u1 - u0, v1 - v0)) return result;

  const n = scale(normal, 1 / area);
  // Only the part of the second derivative that leaves the tangent plane bends the surface.
  const L = dot(ruu, n), M = dot(ruv, n), N = dot(rvv, n);
  // Lagrange's identity: EG - F^2 = |r_u x r_v|^2. The right side avoids cancellation.
  const det = area * area;
  const K = (L * N - M * M) / det;
  const H = (E * N - 2 * F * M + G * L) / (2 * det);
  const curved = Number.isFinite(K) && Number.isFinite(H);
  return { ...result, regular: true, n, ...(curved && { L, M, N, K, H }) };
}

/**
 * Sample the surface on a (nu+1) x (nv+1) grid for drawing.
 *
 * Normals come from r_u x r_v, so shading does not depend on resolution. Where that product collapses
 * or is undefined, the normal is the area-weighted average of the surrounding triangles: at a sphere's
 * pole this gives the correct limit. Triangles touching an undefined point are dropped.
 *
 * Triangles are wound so that their front side faces along r_u x r_v, which makes the orientation of
 * the surface visible as a difference between its two sides.
 *
 * The result is shared, so callers must not write into its arrays.
 */
export function tessellate(surface, nu, nv) {
  const key = `${nu}x${nv}`;
  const known = tessellations.get(surface);
  if (known?.key === key) return known.data;
  const data = sampleGrid(surface, nu, nv);
  tessellations.set(surface, { key, data });
  return data;
}

/** Several views may draw one surface. Surfaces never change, so the last result is kept for as long as they last. */
const tessellations = new WeakMap();

function sampleGrid(surface, nu, nv) {
  const us = interval(surface.domain.u, nu);
  const vs = interval(surface.domain.v, nv);
  const columns = nu + 1;
  const count = columns * (nv + 1);
  const sample = surface.sample(us, vs), [X, Y, Z] = sample;
  const hidden = sample.hidden ?? null; // one more number for each point, to colour the surface by
  const positions = new Float32Array(3 * count);
  const normals = new Float32Array(3 * count);
  const parameters = new Float32Array(2 * count);
  const defined = new Uint8Array(count);
  const needsNormal = [];
  let undefinedPoints = 0;

  for (let i = 0; i < count; i++) {
    const column = i % columns;
    parameters[2 * i] = us[column];
    parameters[2 * i + 1] = vs[(i - column) / columns];
    const x = Math.fround(X[0][i]), y = Math.fround(Y[0][i]), z = Math.fround(Z[0][i]);
    if (!Number.isFinite(x + y + z)) { undefinedPoints++; continue; }
    defined[i] = 1;
    positions[3 * i] = x; positions[3 * i + 1] = y; positions[3 * i + 2] = z;

    const ax = X[1][i], ay = Y[1][i], az = Z[1][i], bx = X[2][i], by = Y[2][i], bz = Z[2][i];
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const size = Math.sqrt(nx * nx + ny * ny + nz * nz);
    const a = Math.sqrt(ax * ax + ay * ay + az * az), b = Math.sqrt(bx * bx + by * by + bz * bz);
    if (!collapsed(a, b, size, Math.sqrt(x * x + y * y + z * z), us[nu] - us[0], vs[nv] - vs[0])) {
      normals[3 * i] = nx / size; normals[3 * i + 1] = ny / size; normals[3 * i + 2] = nz / size;
    } else needsNormal.push(i);
  }

  if (undefinedPoints === 0) {
    if (needsNormal.length) averageNormals(needsNormal, positions, normals, defined, nu, nv);
    return { positions, normals, parameters, indices: fullGrid(nu, nv), undefinedPoints, hidden };
  }

  const indices = new Uint32Array(6 * nu * nv);
  let used = 0;
  for (let j = 0; j < nv; j++) {
    for (let k = 0; k < nu; k++) {
      const a = j * columns + k, b = a + 1, c = a + columns, d = c + 1;
      if (defined[a] && defined[b] && defined[d]) { indices[used++] = a; indices[used++] = b; indices[used++] = d; }
      if (defined[a] && defined[d] && defined[c]) { indices[used++] = a; indices[used++] = d; indices[used++] = c; }
    }
  }

  if (needsNormal.length) averageNormals(needsNormal, positions, normals, defined, nu, nv);
  return { positions, normals, parameters, indices: indices.subarray(0, used), undefinedPoints, hidden };
}

/** n + 1 evenly spaced values, with both ends exact. */
function interval([low, high], n) {
  return Float64Array.from({ length: n + 1 }, (_, i) => (i === n ? high : low + ((high - low) * i) / n));
}

const grids = new Map();

/**
 * Triangles of a grid with no holes. They depend only on the grid size, so one shared array serves
 * every surface of that size, and the renderer can see that it need not be uploaded again.
 */
function fullGrid(nu, nv) {
  const key = `${nu}x${nv}`;
  let indices = grids.get(key);
  if (!indices) {
    indices = new Uint32Array(6 * nu * nv);
    const columns = nu + 1;
    for (let j = 0, used = 0; j < nv; j++) {
      for (let k = 0; k < nu; k++) {
        const a = j * columns + k, d = a + columns + 1;
        indices[used++] = a; indices[used++] = a + 1; indices[used++] = d;
        indices[used++] = a; indices[used++] = d; indices[used++] = d - 1;
      }
    }
    if (grids.size >= 16) grids.clear();
    grids.set(key, indices);
  }
  return indices;
}

/**
 * Average the triangle normals around each listed grid point. A whole grid edge can map to one point in
 * space (every u at a pole), so contributions are gathered from all listed points at that position.
 */
function averageNormals(points, positions, normals, defined, nu, nv) {
  const columns = nu + 1;
  const at = (i) => [positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]];
  const sums = new Map();
  const key = (i) => at(i).map((x) => (Math.abs(x) < 1e-7 ? 0 : x).toPrecision(6)).join();
  for (const i of points) {
    const column = i % columns, row = (i - column) / columns;
    let sum = sums.get(key(i));
    if (!sum) sums.set(key(i), (sum = [0, 0, 0]));
    for (let j = Math.max(0, row - 1); j < Math.min(nv, row + 1); j++) {
      for (let k = Math.max(0, column - 1); k < Math.min(nu, column + 1); k++) {
        const a = j * columns + k, b = a + 1, c = a + columns, d = c + 1;
        if (!(defined[a] && defined[b] && defined[c] && defined[d])) continue;
        // Half the cross product of the diagonals is the vector area of the quad.
        const face = cross(sub(at(d), at(a)), sub(at(c), at(b)));
        for (let axis = 0; axis < 3; axis++) sum[axis] += face[axis];
      }
    }
  }
  for (const i of points) {
    const sum = sums.get(key(i));
    const size = length(sum) || 1;
    for (let axis = 0; axis < 3; axis++) normals[3 * i + axis] = sum[axis] / size;
  }
}

/**
 * Improve an approximate ray hit to an exact one with Newton's method.
 *
 * We want r(u, v) = origin + t * direction. Linearising the left side turns this into
 *     r_u du + r_v dv - direction dt = origin + t direction - r(u, v),
 * three linear equations in three unknowns, solved repeatedly. Starting on the displayed triangle, the
 * error roughly squares at each step, so a handful of steps reach full precision.
 *
 * @returns {{u: number, v: number, t: number, p: number[]} | null} null if it does not settle nearby
 */
export function refineRayHit(surface, origin, direction, guess) {
  let { u, v, t } = guess;
  const { u: [u0, u1], v: [v0, v1] } = surface.domain;
  const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
  const size = Math.abs(guess.t) + length(origin) + 1;
  for (let step = 0; step < 12; step++) {
    const { p, ru, rv } = surface.jet(u, v);
    const miss = sub(add(origin, scale(direction, t)), p);
    if (!isFinite3(miss)) return null;
    if (length(miss) < 1e-11 * size) return { u, v, t, p };
    const change = solve3(ru, rv, scale(direction, -1), miss);
    if (!change) return null;
    u = clamp(u + change[0], u0, u1);
    v = clamp(v + change[1], v0, v1);
    t += change[2];
    if (Math.abs(t - guess.t) > 0.1 * size) return null;
  }
  return null;
}
