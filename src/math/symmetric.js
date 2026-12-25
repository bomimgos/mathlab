/**
 * Eigenvalues and eigenvectors of a symmetric matrix of any size.
 *
 * METHOD. Reflections first bring the matrix to three diagonals: each one turns a column so that only its
 * first two remaining entries are not 0. Then the implicit QL iteration shrinks the entries beside the
 * diagonal, about cubically, until the eigenvalues are left on it. Only rotations and reflections are used, and they
 * keep lengths, so rounding errors do not grow.
 */
const { abs, hypot, sqrt } = Math;

/**
 * @param {ArrayLike<number>[]} rows
 * @returns {{values: number[], vectors: Float64Array[]}} from smallest to largest, with unit vectors
 */
export function symmetricEigen(rows) {
  const n = rows.length;
  const A = rows.map((row) => Float64Array.from(row));
  const Q = rows.map((_, i) => { const row = new Float64Array(n); row[i] = 1; return row; }); // eigenvectors as rows
  const d = new Float64Array(n), e = new Float64Array(n);

  for (let k = 0; k < n - 2; k++) {
    let below = 0;
    for (let i = k + 2; i < n; i++) below += A[i][k] ** 2;
    if (below === 0) continue;
    const first = A[k + 1][k], size = sqrt(below + first * first), image = first > 0 ? -size : size;
    const v = new Float64Array(n), w = new Float64Array(n);
    for (let i = k + 1; i < n; i++) v[i] = A[i][k];
    v[k + 1] -= image;
    const beta = 2 / (below + v[k + 1] ** 2);
    let vw = 0;
    for (let i = k + 1; i < n; i++) {
      const row = A[i];
      let sum = 0;
      for (let j = k + 1; j < n; j++) sum += row[j] * v[j];
      w[i] = beta * sum;
      vw += w[i] * v[i];
    }
    for (let i = k + 1; i < n; i++) w[i] -= (beta / 2) * vw * v[i];
    for (let i = k + 1; i < n; i++) { const row = A[i], a = v[i], b = w[i]; for (let j = k + 1; j < n; j++) row[j] -= a * w[j] + b * v[j]; }
    A[k + 1][k] = image;
    const sums = new Float64Array(n);
    for (let i = k + 1; i < n; i++) { const row = Q[i], a = v[i]; for (let j = 0; j < n; j++) sums[j] += a * row[j]; }
    for (let i = k + 1; i < n; i++) { const row = Q[i], a = beta * v[i]; for (let j = 0; j < n; j++) row[j] -= a * sums[j]; }
  }
  for (let i = 0; i < n; i++) { d[i] = A[i][i]; if (i + 1 < n) e[i] = A[i + 1][i]; }

  for (let l = 0; l < n; l++) {
    for (let round = 0; round < 60; round++) {
      let m = l;
      while (m < n - 1 && abs(e[m]) > 2 ** -52 * (abs(d[m]) + abs(d[m + 1]))) m++;
      if (m === l) break;
      let g = (d[l + 1] - d[l]) / (2 * e[l]);
      g = d[m] - d[l] + e[l] / (g + (g < 0 ? -hypot(g, 1) : hypot(g, 1)));
      let s = 1, c = 1, p = 0, i = m - 1;
      for (; i >= l; i--) {
        const f = s * e[i], b = c * e[i], r = hypot(f, g);
        e[i + 1] = r;
        if (r === 0) { d[i + 1] -= p; e[m] = 0; break; }
        s = f / r; c = g / r;
        const shifted = d[i + 1] - p, t = (d[i] - shifted) * s + 2 * c * b;
        p = s * t;
        d[i + 1] = shifted + p;
        g = c * t - b;
        const low = Q[i], high = Q[i + 1];
        for (let j = 0; j < n; j++) { const h = high[j]; high[j] = s * low[j] + c * h; low[j] = c * low[j] - s * h; }
      }
      if (i >= l) continue;
      d[l] -= p; e[l] = g; e[m] = 0;
    }
  }
  const order = [...d.keys()].sort((i, j) => d[i] - d[j]);
  return { values: order.map((i) => d[i]), vectors: order.map((i) => Q[i]) };
}
