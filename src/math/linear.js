/** 3 x 3 real matrices, stored as three rows: determinant, rank, eigenvalues and eigenvectors. */
import { cross, dot, length, scale } from './vec3.js';

export const IDENTITY = Object.freeze([[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(Object.freeze));

export const apply = (m, x) => m.map((row) => dot(row, x));
export const column = (m, j) => m.map((row) => row[j]);
export const combine = (a, m, b, n) => m.map((row, i) => row.map((x, j) => a * x + b * n[i][j]));
export const multiply = (m, n) => m.map((row) => [0, 1, 2].map((j) => dot(row, column(n, j))));
export const trace = (m) => m[0][0] + m[1][1] + m[2][2];
/** Signed volume of the box spanned by the rows, which equals that of the columns. */
export const determinant = (m) => dot(m[0], cross(m[1], m[2]));
const norm = (m) => Math.hypot(...m.flat());

/**
 * Singular values (largest first) and right singular vectors, by one-sided Jacobi rotations.
 *
 * Rotating the input axes changes which three directions we feed to M. The method turns two axes at a
 * time until their images are perpendicular. The image lengths are then the singular values. It works on
 * M itself, not on M^T M, whose entries are squares and would lose half the digits of small values.
 */
export function singular(m) {
  const images = [0, 1, 2].map((j) => column(m, j));
  const axes = [0, 1, 2].map((j) => [...IDENTITY[j]]);
  for (let sweep = 0; sweep < 30; sweep++) {
    let turned = false;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      const a = dot(images[p], images[p]), b = dot(images[q], images[q]), c = dot(images[p], images[q]);
      if (c === 0 || Math.abs(c) <= 1e-16 * Math.sqrt(a * b)) continue;
      turned = true;
      const slope = (b - a) / (2 * c);
      const t = (slope >= 0 ? 1 : -1) / (Math.abs(slope) + Math.hypot(1, slope));
      const cos = 1 / Math.hypot(1, t), sin = cos * t;
      for (const set of [images, axes]) {
        const x = set[p], y = set[q];
        set[p] = x.map((value, i) => cos * value - sin * y[i]);
        set[q] = x.map((value, i) => sin * value + cos * y[i]);
      }
    }
    if (!turned) break;
  }
  return images.map((image, i) => ({ value: length(image), vector: axes[i] })).sort((x, y) => y.value - x.value);
}

/** Relative size below which a singular value counts as zero. */
const FLAT = 1e-9;
/** Relative distance below which two computed eigenvalues are taken to be one repeated value. */
const REPEATED = 3e-5;

export function rank(m) {
  const values = singular(m);
  return values.filter(({ value }) => value > FLAT * values[0].value).length;
}

/**
 * Real eigenvalues with their eigenvectors, and the complex pair if there is one.
 *
 * The eigenvalues are the roots of det(M - t I), a cubic. Shifting by the mean eigenvalue removes its
 * square term. Three real roots come from the triple-angle formula for cosine, a single one from Cardano's.
 *
 * REPEATED ROOTS are delicate. Rounding of size 1e-16 in the matrix moves a double root by about 1e-8 and
 * a triple root by about 1e-5, because near a repeated root the cubic is flat. Their average is not
 * affected, so roots this close together are replaced by their average. Matrices whose eigenvalues truly
 * differ by less than that cannot be told apart from repeated ones and are treated as repeated.
 *
 * A repeated eigenvalue may have fewer independent eigenvectors than its multiplicity, as for a shear.
 * `vectors` holds an orthonormal basis of what there really is.
 *
 * @returns {{real: {value: number, multiplicity: number, vectors: number[][]}[],
 *   complex: {re: number, im: number, plane: [number[], number[]]} | null}}
 */
export function eigen(m) {
  const size = norm(m);
  if (size === 0) return { real: [{ value: 0, multiplicity: 3, vectors: IDENTITY.map((x) => [...x]) }], complex: null };
  const mean = trace(m) / 3;
  const shifted = combine(1, m, -mean, IDENTITY);
  // t^3 + p t + q, whose roots are the eigenvalues minus their mean.
  const p = -trace(multiply(shifted, shifted)) / 2;
  const q = -determinant(shifted);
  const close = REPEATED * size;

  let roots;
  let pair = null;
  const discriminant = -4 * p ** 3 - 27 * q ** 2;
  if (discriminant >= 0 && p < 0) {
    const radius = 2 * Math.sqrt(-p / 3);
    const angle = Math.acos(Math.max(-1, Math.min(1, (3 * q) / (p * radius)))) / 3;
    roots = [0, 1, 2].map((k) => radius * Math.cos(angle - (2 * Math.PI * k) / 3));
  } else {
    const half = Math.sqrt(Math.max(0, q * q / 4 + p ** 3 / 27));
    const big = Math.cbrt(q > 0 ? -q / 2 - half : -q / 2 + half); // the sum that does not cancel
    let t = big === 0 ? 0 : big - p / (3 * big);
    for (let i = 0; i < 3; i++) { // polish
      const slope = 3 * t * t + p;
      if (slope !== 0) t -= (t ** 3 + p * t + q) / slope;
    }
    const im = Math.sqrt(Math.max(0, 3 * t * t + 4 * p)) / 2;
    if (im > close) { roots = [t]; pair = { re: mean - t / 2, im }; } else roots = [t, -t / 2, -t / 2];
  }

  const groups = [];
  for (const root of roots.sort((a, b) => b - a)) {
    const last = groups.at(-1);
    if (last && last.at(-1) - root <= close) last.push(root);
    else groups.push([root]);
  }
  const real = groups.map((group) => {
    const average = groups.length === 1 && !pair ? 0 : group.reduce((a, b) => a + b, 0) / group.length;
    const value = Math.abs(mean + average) < 1e-14 * size ? 0 : mean + average;
    const candidates = singular(combine(1, m, -value, IDENTITY));
    // The smallest one is zero in exact arithmetic, whatever rounding made of it.
    const vectors = candidates.slice(3 - group.length)
      .filter((each, i, list) => i === list.length - 1 || each.value <= 1e-7 * size)
      .map(({ vector }) => facingUp(vector));
    return { value, multiplicity: group.length, vectors };
  });
  return { real, complex: pair && { ...pair, plane: invariantPlane(m, pair) } };
}

/** The plane on which M rotates and scales: the null space of (M - re)^2 + im^2. */
function invariantPlane(m, { re, im }) {
  const shifted = combine(1, m, -re, IDENTITY);
  const [, a, b] = singular(combine(1, multiply(shifted, shifted), im * im, IDENTITY));
  return [a.vector, b.vector];
}

/** v and -v are equally good eigenvectors. Choose the one whose last non-zero coordinate is positive. */
function facingUp(v) {
  const clean = v.map((x) => (Math.abs(x) < 1e-15 ? 0 : x));
  return (clean.findLast((x) => Math.abs(x) > 1e-9) ?? 1) < 0 ? scale(clean, -1).map((x) => x + 0) : clean;
}

/**
 * The exponential e^M, which solves r' = M r: after time 1 the point r has moved to e^M r.
 *
 * The defining series 1 + M + M^2/2 + ... converges fast only for small M, so it is applied to M / 2^k and
 * the result is squared k times, using e^M = (e^(M/2))^2.
 */
export function exponential(m) {
  const halvings = Math.max(0, Math.ceil(Math.log2(norm(m) * 4 || 1)));
  if (!(halvings < 1000)) return null; // undefined entries, or too large for the result to be a number
  const small = combine(2 ** -halvings, m, 0, IDENTITY);
  let term = IDENTITY, total = IDENTITY;
  for (let k = 1; k <= 14; k++) {
    term = combine(1 / k, multiply(term, small), 0, IDENTITY);
    total = combine(1, total, 1, term);
  }
  for (let k = 0; k < halvings; k++) total = multiply(total, total);
  return total;
}
