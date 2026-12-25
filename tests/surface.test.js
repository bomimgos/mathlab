import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localGeometry, refineRayHit, tessellate } from '../src/math/surface.js';
import { add, cross, dot, length, scale, solve3, sub } from '../src/math/vec3.js';
import { close, closeVector, random, sphere, surface, torus } from './helpers.js';

const { PI, cos, sin } = Math;

test('sphere: K = 1/R^2, |H| = 1/R and the normal is radial', () => {
  for (const R of [0.5, 1, 3]) {
    const g = localGeometry(sphere(R), 0.8, 1.1);
    close(g.K, 1 / R ** 2);
    close(Math.abs(g.H), 1 / R);
    close(Math.abs(dot(g.n, g.p)), R);
    close(g.area, R * R * sin(1.1));
  }
});

test('torus curvature matches the closed form at many points', () => {
  const R = 2, a = 0.7, next = random(1);
  for (let i = 0; i < 100; i++) {
    const u = 2 * PI * next(), v = 2 * PI * next();
    const g = localGeometry(torus(R, a), u, v);
    close(g.K, cos(v) / (a * (R + a * cos(v))), 1e-11);
    close(Math.abs(g.H), Math.abs((R + 2 * a * cos(v)) / (2 * a * (R + a * cos(v)))), 1e-11);
  }
});

test('flat, minimal and saddle surfaces', () => {
  const cylinder = localGeometry(surface('cos(u)', 'sin(u)', 'v', [0, 6], [0, 1]), 1, 0.5);
  close(cylinder.K, 0); close(Math.abs(cylinder.H), 0.5);
  const catenoid = localGeometry(surface('cosh(v)*cos(u)', 'cosh(v)*sin(u)', 'v', [0, 6], [-1, 1]), 1, 0.5);
  close(catenoid.H, 0); close(catenoid.K, -1 / Math.cosh(0.5) ** 4);
  const saddle = localGeometry(surface('u', 'v', 'u*v', [-1, 1], [-1, 1]), 0, 0);
  close(saddle.K, -1); close(saddle.H, 0);
});

/** Integrate over the domain with the midpoint rule, which converges very fast for periodic integrands. */
function integrate(s, f, n = 200) {
  const { u: [u0, u1], v: [v0, v1] } = s.domain;
  const du = (u1 - u0) / n, dv = (v1 - v0) / n;
  let sum = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) sum += f(localGeometry(s, u0 + (i + 0.5) * du, v0 + (j + 0.5) * dv));
  return sum * du * dv;
}

test('Gauss-Bonnet: total curvature is 4 pi on a sphere and 0 on a torus', () => {
  close(integrate(sphere(1.7), (g) => g.K * g.area), 4 * PI, 1e-4);
  close(integrate(torus(), (g) => g.K * g.area), 0, 1e-10);
  // A lumpy sphere has completely different curvature at each point, but the same total.
  const r = '(1+0.2*sin(v)^3*cos(3u))';
  const lumpy = surface(`${r}*sin(v)*cos(u)`, `${r}*sin(v)*sin(u)`, `${r}*cos(v)`, [0, 2 * PI], [0, PI]);
  close(integrate(lumpy, (g) => g.K * g.area), 4 * PI, 1e-3);
});

test('area: sphere 4 pi R^2, torus 4 pi^2 R a', () => {
  close(integrate(sphere(1.5), (g) => g.area), 4 * PI * 2.25, 1e-4);
  close(integrate(torus(2, 0.7), (g) => g.area), 4 * PI ** 2 * 1.4, 1e-10);
});

test('curvature does not depend on the parametrization', () => {
  // The same torus reached through u = s + 0.3 sin(t), v = t + 0.2 s: a skewed, uneven grid.
  const [U, V] = ['(s+0.3*sin(t))', '(t+0.2*s)'].map((f) => f.replaceAll('s+', 'u+').replaceAll('sin(t)', 'sin(v)').replaceAll('(t+', '(v+').replaceAll('*s)', '*u)'));
  const skewed = surface(`(2+0.7*cos(${V}))*cos(${U})`, `(2+0.7*cos(${V}))*sin(${U})`, `0.7*sin(${V})`, [0, 1], [0, 1]);
  const s = 0.6, t = 0.9;
  const a = localGeometry(skewed, s, t), b = localGeometry(torus(), s + 0.3 * sin(t), t + 0.2 * s);
  closeVector(a.p, b.p); close(a.K, b.K, 1e-11); close(a.H, b.H, 1e-11); closeVector(a.n, b.n, 1e-11);
});

test('the tangent plane touches to first order: the gap shrinks like the square of the distance', () => {
  const s = torus(), g = localGeometry(s, 0.4, 0.8);
  const gap = (h) => Math.abs(dot(g.n, sub(s.jet(0.4 + h, 0.8 + h).p, g.p)));
  close(gap(1e-2) / gap(5e-3), 4, 0.02);
});

test('degenerate points are reported, not invented', () => {
  const pole = localGeometry(sphere(), 1, 0);
  assert.equal(pole.regular, false); assert.equal(pole.n, null); assert.equal(pole.K, null);
  closeVector(pole.p, [0, 0, 1]);
  // sin(pi) and cos(pi/2) are not exactly 0 in floating point, and must not pass for real lengths.
  assert.equal(localGeometry(sphere(), 1, PI).regular, false);
  const latitude = surface('cos(v)*cos(u)', 'cos(v)*sin(u)', 'sin(v)', [0, 2 * PI], [-PI / 2, PI / 2]);
  assert.equal(localGeometry(latitude, 1, PI / 2).regular, false);
  close(localGeometry(latitude, 1, PI / 2 - 1e-5).K, 1, 1e-9);
  const cone = localGeometry(surface('v*cos(u)', 'v*sin(u)', 'v', [0, 6], [0, 1]), 1, 0);
  assert.equal(cone.regular, false);
  // Tiny but regular surfaces must not be mistaken for collapsed ones.
  assert.equal(localGeometry(sphere(1e-6), 1, 1).regular, true);
});

test('sampling: normals are unit length, correct at the poles, and agree with the winding', () => {
  const mesh = tessellate(sphere(), 48, 24);
  assert.equal(mesh.undefinedPoints, 0);
  const vector = (data, i) => [data[3 * i], data[3 * i + 1], data[3 * i + 2]];
  // This parametrization has r_u x r_v pointing inwards everywhere, so the normal is minus the position.
  for (let i = 0; i < mesh.positions.length / 3; i++) closeVector(vector(mesh.normals, i), scale(vector(mesh.positions, i), -1), 1e-3);
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => vector(mesh.positions, mesh.indices[t + k]));
    const face = cross(sub(b, a), sub(c, a));
    if (length(face) > 1e-6) assert.ok(dot(face, add(a, add(b, c))) < 0);
  }
});

test('sampling leaves holes where the surface is undefined', () => {
  const mesh = tessellate(surface('u', 'v', 'sqrt(1-u^2-v^2)', [-1, 1], [-1, 1]), 40, 40);
  assert.ok(mesh.undefinedPoints > 0);
  for (const i of mesh.indices) assert.ok(mesh.positions[3 * i] ** 2 + mesh.positions[3 * i + 1] ** 2 <= 1 + 1e-6);
  assert.ok(mesh.normals.every(Number.isFinite));
});

test('solve3 recovers known coefficients and rejects flat systems', () => {
  const a = [1, 2, 0], b = [0, 1, 4], c = [3, 0, 1];
  closeVector(solve3(a, b, c, add(scale(a, 2), add(scale(b, -3), scale(c, 0.5)))), [2, -3, 0.5]);
  assert.equal(solve3(a, b, add(a, b), [1, 1, 1]), null);
});

test('ray hits are refined onto the true surface', () => {
  const s = sphere(), next = random(7);
  for (let i = 0; i < 50; i++) {
    const target = [0.7 * (next() - 0.5), 0.7 * (next() - 0.5), 0.7 * (next() - 0.5)];
    const origin = [4, 1 + next(), 2 * next() - 1];
    const direction = scale(sub(target, origin), 1 / length(sub(target, origin)));
    // Exact first intersection from the quadratic formula.
    const b = dot(origin, direction), t = -b - Math.sqrt(b * b - dot(origin, origin) + 1);
    const p = add(origin, scale(direction, t));
    const u = (Math.atan2(p[1], p[0]) + 2 * PI) % (2 * PI), v = Math.acos(p[2]);
    const hit = refineRayHit(s, origin, direction, { u: Math.min(2 * PI, u + 0.03), v: v - 0.03, t: t + 0.02 });
    if (u > 6.2 || u < 0.05) continue; // the seam at u = 0 is the edge of the domain
    close(hit.t, t, 1e-10); close(hit.u, u, 1e-9); close(hit.v, v, 1e-9);
  }
  assert.equal(refineRayHit(s, [4, 0, 5], [-1, 0, 0], { u: 1, v: 1, t: 4 }), null);
});
