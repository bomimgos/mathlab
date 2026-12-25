import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boundary } from '../src/math/boundary.js';
import { gaussBonnet, principal } from '../src/math/curvature.js';
import { GeodesicFan } from '../src/math/geodesic.js';
import { localGeometry, TransformedSurface } from '../src/math/surface.js';
import { cross, dot, length } from '../src/math/vec3.js';
import { close, closeVector, random, sphere, surface, torus } from './helpers.js';

const { PI } = Math;
const TURN = [0, 2 * PI];
const last = ({ points }) => points.slice(-3);

test('principal curvatures and directions satisfy their definition on random surfaces', () => {
  const next = random(3);
  const c = () => (2 * next() - 1).toFixed(3);
  for (let i = 0; i < 60; i++) {
    const s = surface(`u+${c()}*u*v+${c()}*v`, `v+${c()}*u^2+${c()}*u`, `${c()}*u^2+${c()}*u*v+${c()}*v^2+${c()}*sin(u+v)`, [-1, 1], [-1, 1]);
    const [u, v] = [next() - 0.5, next() - 0.5];
    const frame = localGeometry(s, u, v);
    const { k1, k2, directions } = principal(frame);
    close(k1 * k2, frame.K, 1e-9);
    close((k1 + k2) / 2, frame.H, 1e-9);
    close(dot(...directions), 0);
    [k1, k2].forEach((k, j) => {
      // Rodrigues: along a principal direction the normal changes by -k times the step.
      const d = directions[j], h = 1e-5;
      const [a, b] = [dot(d, frame.ru), dot(d, frame.rv)], det = frame.area ** 2;
      const step = [(frame.G * a - frame.F * b) / det, (frame.E * b - frame.F * a) / det];
      const n = (t) => localGeometry(s, u + t * step[0], v + t * step[1]).n;
      const change = n(h).map((x, m) => (x - n(-h)[m]) / (2 * h));
      closeVector(change, d.map((x) => -k * x), 1e-6);
    });
  }
});

test('the torus is curved 1/a around its tube, and every direction on a sphere is alike', () => {
  const frame = localGeometry(torus(2, 0.5), 0.7, 0);
  const { k1, k2, directions } = principal(frame);
  close(k1, -1 / 2.5); // the normal points outwards, so both circles bend away from it
  close(k2, -2);
  closeVector(directions[1].map(Math.abs), [0, 0, 1]);
  assert.ok(principal(localGeometry(sphere(3), 1, 1)).umbilic);
});

test('Euler characteristic by counting', () => {
  const chi = (s) => boundary(s).chi;
  assert.equal(chi(sphere()), 2);
  assert.equal(chi(torus()), 0);
  assert.equal(chi(surface('u', 'v', '0', [0, 1], [0, 1])), 1);
  assert.equal(chi(surface('u*cos(v)', 'u*sin(v)', 'u', [0, 1], TURN)), 1);
  assert.equal(chi(surface('cos(u)', 'sin(u)', 'v', TURN, [0, 1])), 0);
  assert.equal(chi(surface('(2+v*cos(u/2))*cos(u)', '(2+v*cos(u/2))*sin(u)', 'v*sin(u/2)', TURN, [-0.5, 0.5])), 0);
});

test('Gauss-Bonnet: curvature, edges, corners and tips add up to 2π times the Euler characteristic', () => {
  const bumpy = '(1+b*cos(3*u)*sin(v)^3)';
  const cases = {
    sphere: sphere(2),
    torus: torus(2, 0.9),
    bumpy: surface(`${bumpy}*sin(v)*cos(u)`, `${bumpy}*sin(v)*sin(u)`, `${bumpy}*cos(v)`, TURN, [0, PI], { b: 0.3 }),
    patch: surface('u+v/3', 'v-u*v/4', 'sin(u)*v', [0, 1.5], [-1, 1]),
    cone: surface('u*cos(v)', 'u*sin(v)', '2*u', [0, 1], TURN),
    slice: surface('u*cos(v)', 'u*sin(v)', '1-u^2', [0, 1], [0, 2]),
    band: surface('cosh(v)*cos(u)', 'cosh(v)*sin(u)', 'v', TURN, [-1, 1.3]),
    mobius: surface('(2+v*cos(u/2))*cos(u)', '(2+v*cos(u/2))*sin(u)', 'v*sin(u/2)', TURN, [-0.6, 0.6]),
    moved: new TransformedSurface(torus(2, 0.7), [[1, 0.4, 0], [0, 1.2, 0], [0.3, 0, 1]]),
    spindle: surface('sin(v)*cos(u)', 'sin(v)*sin(u)', '2*v', TURN, [0, PI]) // a tip at each end,
  };
  for (const [name, s] of Object.entries(cases)) {
    const { total, edge, corners, tips, seams, chi } = gaussBonnet(s);
    for (const part of [total, edge, corners, tips, seams]) assert.ok(part.settled, name);
    close(total.value + edge.value + corners.value + tips.value + seams.value, 2 * PI * chi, 1e-6, name);
  }
  const cone = gaussBonnet(cases.cone);
  close(cone.total.value, 0);
  close(cone.tips.value, 2 * PI * (1 - 1 / Math.sqrt(5)), 1e-9); // a cut and flattened cone lacks this angle
  close(gaussBonnet(cases.bumpy).tips.value, 0);
});

test('geodesics on a sphere are great circles, also across its poles', () => {
  const s = sphere(2);
  const fan = new GeodesicFan(s, 1, 1.2, [0.3, 1.9, 4, PI / 2]);
  const { p } = fan.frame;
  fan.until(2 * PI).forEach((line) => { // half way round
    assert.equal(line.reason, 'time');
    closeVector(last(line), p.map((x) => -x), 1e-5);
  });
  for (const { points } of fan.until(5)) {
    const plane = cross(p, points.slice(30, 33));
    for (let i = 0; i < points.length; i += 3) close(dot(plane, points.slice(i, i + 3)) / length(plane), 0, 1e-4);
  }
});

test('geodesics keep their speed, and on a cylinder and a torus their conserved quantity', () => {
  const tube = surface('cos(u)', 'sin(u)', 'v', TURN, [-50, 50]);
  const [helix] = new GeodesicFan(tube, 1, 0, [0.4]).until(20);
  closeVector(last(helix), [Math.cos(1 + 20 * Math.cos(0.4)), Math.sin(1 + 20 * Math.cos(0.4)), 20 * Math.sin(0.4)], 1e-6);
  const s = torus(2, 0.7);
  const fan = new GeodesicFan(s, 0.5, 0.4, [0.3, 1, 1.4, 2.2]);
  fan.until(30);
  for (const { steps } of fan.flow.lines) {
    const measure = ({ p: [u, v, du, dv] }) => {
      const { ru, rv } = s.jet(u, v);
      const speed = Math.hypot(...ru.map((x, i) => x * du + rv[i] * dv));
      return [speed, dot(ru, ru) * du]; // Clairaut: distance from the axis times the sine of the angle to the meridian
    };
    closeVector(measure(steps.at(-1)), measure(steps[0]), 1e-5);
  }
});

test('geodesics stop exactly at an edge and at the tip of a cone', () => {
  const [line] = new GeodesicFan(surface('u', 'v', '0', [0, 1], [0, 1]), 0.5, 0.5, [0.2]).until(3);
  assert.equal(line.reason, 'left');
  closeVector(last(line), [1, 0.5 + 0.5 * Math.tan(0.2), 0], 1e-8);
  const cone = surface('u*cos(v)', 'u*sin(v)', 'u', [0, 2], TURN);
  const [down] = new GeodesicFan(cone, 1, 1, [PI]).until(3);
  assert.equal(down.reason, 'left');
  closeVector(last(down), [0, 0, 0], 1e-8);
});
