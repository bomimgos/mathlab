import assert from 'node:assert/strict';
import { parse } from '../src/math/parser.js';
import { ParametricSurface } from '../src/math/surface.js';

export function close(actual, expected, tolerance = 1e-12, message = '') {
  const scale = Math.max(1, Math.abs(expected));
  assert.ok(Math.abs(actual - expected) <= tolerance * scale, `${message} expected ${expected}, got ${actual}`);
}
export const closeVector = (actual, expected, tolerance, message) =>
  expected.forEach((x, i) => close(actual[i], x, tolerance, `${message ?? ''}[${i}]`));

/** Small deterministic generator (mulberry32), so a failing random case can be repeated. */
export function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const surface = (x, y, z, u, v, parameters) => new ParametricSurface([x, y, z].map(parse), { u, v }, parameters);

const { PI } = Math;
export const sphere = (R = 1) => surface('R*sin(v)*cos(u)', 'R*sin(v)*sin(u)', 'R*cos(v)', [0, 2 * PI], [0, PI], { R });
export const torus = (R = 2, a = 0.7) =>
  surface('(R+a*cos(v))*cos(u)', '(R+a*cos(v))*sin(u)', 'a*sin(v)', [0, 2 * PI], [0, 2 * PI], { R, a });
