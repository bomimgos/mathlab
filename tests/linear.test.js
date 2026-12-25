import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apply, column, determinant, eigen, IDENTITY, multiply, rank, singular } from '../src/math/linear.js';
import { localGeometry, tessellate, TransformedSurface } from '../src/math/surface.js';
import { cross, dot, length, scale, solve3, sub } from '../src/math/vec3.js';
import { close, closeVector, random, sphere, torus } from './helpers.js';

const next = random(5);
const entry = () => 4 * next() - 2;
const randomMatrix = () => [0, 1, 2].map(() => [entry(), entry(), entry()]);
const inverse = (m) => {
  const columns = IDENTITY.map((e) => solve3(column(m, 0), column(m, 1), column(m, 2), e));
  return [0, 1, 2].map((i) => columns.map((c) => c[i]));
};
/** P D P^-1 for a well-conditioned random P, so the answer is known in advance. */
function conjugate(d) {
  let p;
  do p = randomMatrix(); while (Math.abs(determinant(p)) < 2);
  return { matrix: multiply(multiply(p, d), inverse(p)), p };
}

test('eigenvectors satisfy A v = t v, and eigenvalues match trace and determinant', () => {
  let complex = 0;
  for (let i = 0; i < 2000; i++) {
    const a = randomMatrix();
    const { real, complex: pair } = eigen(a);
    for (const { value, vectors } of real) for (const v of vectors) {
      close(length(v), 1);
      assert.ok(length(sub(apply(a, v), scale(v, value))) < 1e-8, `${a} ${value}`);
    }
    const values = real.flatMap(({ value, multiplicity }) => Array(multiplicity).fill(value));
    assert.equal(values.length + (pair ? 2 : 0), 3);
    close(values.reduce((x, y) => x + y, 0) + (pair ? 2 * pair.re : 0), a[0][0] + a[1][1] + a[2][2], 1e-9);
    close(values.reduce((x, y) => x * y, 1) * (pair ? pair.re ** 2 + pair.im ** 2 : 1), determinant(a), 1e-8);
    if (!pair) continue;
    complex++;
    const normal = cross(...pair.plane); // the map must keep the plane within itself
    for (const v of pair.plane) assert.ok(Math.abs(dot(normal, apply(a, v))) < 1e-8);
  }
  assert.ok(complex > 200);
});

test('repeated eigenvalues: full eigenspaces and defective matrices are told apart', () => {
  const shape = (d) => {
    const { matrix } = conjugate(d);
    return eigen(matrix).real.map(({ value, multiplicity, vectors }) => [Math.round(value * 1e6) / 1e6, multiplicity, vectors.length]);
  };
  for (let i = 0; i < 100; i++) {
    assert.deepEqual(shape([[2, 0, 0], [0, 2, 0], [0, 0, -1]]), [[2, 2, 2], [-1, 1, 1]]);
    assert.deepEqual(shape([[2, 1, 0], [0, 2, 0], [0, 0, -1]]), [[2, 2, 1], [-1, 1, 1]]);
    assert.deepEqual(shape([[1, 1, 0], [0, 1, 1], [0, 0, 1]]), [[1, 3, 1]]);
    assert.deepEqual(shape([[1, 1, 0], [0, 1, 0], [0, 0, 1]]), [[1, 3, 2]]);
  }
  assert.deepEqual(eigen(IDENTITY).real.map((x) => [x.value, x.multiplicity, x.vectors.length]), [[1, 3, 3]]);
  assert.equal(eigen([[0, 0, 0], [0, 0, 0], [0, 0, 0]]).real[0].vectors.length, 3);
});

test('symmetric matrices have perpendicular eigenvectors', () => {
  for (let i = 0; i < 300; i++) {
    const a = randomMatrix();
    const s = a.map((row, r) => row.map((x, c) => x + a[c][r]));
    const vectors = eigen(s).real.flatMap((x) => x.vectors);
    assert.equal(vectors.length, 3);
    close(Math.abs(determinant(vectors)), 1, 1e-7);
  }
});

test('a rotation has its axis as the only real eigenvector, and its angle as the complex pair', () => {
  const c = Math.cos(0.7), s = Math.sin(0.7);
  const { real, complex } = eigen([[c, -s, 0], [s, c, 0], [0, 0, 1]]);
  assert.equal(real.length, 1);
  closeVector(real[0].vectors[0], [0, 0, 1]);
  close(Math.atan2(complex.im, complex.re), 0.7);
});

test('singular values and rank', () => {
  for (let i = 0; i < 200; i++) {
    const a = randomMatrix(), s = singular(a);
    close(s[0].value * s[1].value * s[2].value, Math.abs(determinant(a)), 1e-10);
    for (const { value, vector } of s) close(length(apply(a, vector)), value, 1e-10);
  }
  assert.equal(rank([[1, 2, 3], [2, 4, 6], [3, 6, 9]]), 1);
  assert.equal(rank([[1, 0, 0], [0, 1, 0], [1, 1, 0]]), 2);
  assert.equal(rank([[0, 0, 0], [0, 0, 0], [0, 0, 0]]), 0);
});

test('a transformed surface keeps exact derivatives', () => {
  // Stretching a unit sphere to an ellipsoid, whose curvature is known in closed form.
  const [a, b, c] = [2, 1.5, 0.5];
  const g = localGeometry(new TransformedSurface(sphere(), [[a, 0, 0], [0, b, 0], [0, 0, c]]), 0.8, 1.1);
  const [x, y, z] = g.p;
  close(g.K, 1 / ((a * b * c) ** 2 * (x * x / a ** 4 + y * y / b ** 4 + z * z / c ** 4) ** 2), 1e-11);
  // A rotation changes no curvature at all.
  const s = Math.SQRT1_2;
  const turned = new TransformedSurface(torus(), [[s, -s, 0], [s, s, 0], [0, 0, 1]]);
  close(localGeometry(turned, 1, 2).K, localGeometry(torus(), 1, 2).K);
  close(localGeometry(turned, 1, 2).H, localGeometry(torus(), 1, 2).H);
});

test('determinant scales volume, and its sign flips orientation', () => {
  /** Volume inside a closed mesh: signed tetrahedra from the origin to each triangle. */
  const volume = (surface) => {
    const { positions: p, indices } = tessellate(surface, 96, 96);
    const at = (i) => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
    let total = 0;
    for (let i = 0; i < indices.length; i += 3) total += dot(at(indices[i]), cross(at(indices[i + 1]), at(indices[i + 2]))) / 6;
    return total;
  };
  const before = volume(torus());
  for (let i = 0; i < 5; i++) {
    const m = randomMatrix();
    close(volume(new TransformedSurface(torus(), m)) / before, determinant(m), 1e-4);
  }
});
