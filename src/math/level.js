/**
 * Level surfaces f(x, y, z) = c, by marching tetrahedra.
 *
 * A box is cut into small cubes and each cube into six tetrahedra around its long diagonal. The sign of
 * f - c at the four corners of a tetrahedron says how the surface passes through: it separates one corner
 * from three (a triangle) or two from two (a quadrilateral). Cubes have ambiguous cases, where several
 * surfaces fit the same signs, and tetrahedra have none, so neighbours always agree and no gaps appear.
 *
 * Each vertex starts on a grid edge by linear interpolation. One or two Newton steps along the gradient,
 *     p - (f - c) grad f / |grad f|^2,
 * then put it on the true surface. The gradient is also the exact normal, because f does not change
 * along the surface, so no direction in the surface has any part along grad f.
 */
const TETRAHEDRA = [[1, 3], [1, 5], [2, 3], [2, 6], [4, 5], [4, 6]].map(([p, q]) => [0, p, q, 7]); // bits of a corner are x, y, z

/**
 * For each set of corners above the level (a 4-bit number), the tetrahedron edges that the surface
 * crosses, three per triangle, as pairs of positions in the tetrahedron.
 */
const CASES = Array.from({ length: 16 }, (_, signs) => {
  const high = [0, 1, 2, 3].filter((k) => signs & (1 << k)), low = [0, 1, 2, 3].filter((k) => !(signs & (1 << k)));
  if (high.length === 1) return low.map((k) => [high[0], k]);
  if (high.length === 3) return high.map((k) => [low[0], k]);
  if (high.length !== 2) return [];
  const [a, b, c, d] = [[0, 0], [0, 1], [1, 1], [1, 0]].map(([i, j]) => [high[i], low[j]]);
  return [a, b, c, a, c, d];
});

const grids = new WeakMap();
/** The field on the corners of the grid. Changing only the level needs no new values, so the last grid is kept. */
function onGrid(field, reach, n) {
  const known = grids.get(field);
  if (known?.reach === reach && known.n === n) return known;
  const side = n + 1, count = side ** 3, cell = (2 * reach) / n;
  const xs = new Float64Array(count), ys = new Float64Array(count), zs = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    xs[i] = -reach + cell * (i % side);
    ys[i] = -reach + cell * (Math.floor(i / side) % side);
    zs[i] = -reach + cell * Math.floor(i / (side * side));
  }
  const grid = { reach, n, xs, ys, zs, values: field.sample(xs, ys, zs)[0] };
  grids.set(field, grid);
  return grid;
}

/**
 * Working memory, kept because a slider asks for the same size again and again. `known` is -1 wherever no search is
 * running: each search clears the few places it used, which is much less work than filling the whole array.
 */
let f = new Float64Array(0), known = new Int32Array(0);

/**
 * @param {import('./field.js').ScalarField} field
 * @param {number} level
 * @param {number} reach the box is [-reach, reach] on every axis
 * @param {number} n cubes per side
 */
export function levelSurface(field, level, reach, n) {
  const side = n + 1, count = side ** 3, cell = (2 * reach) / n;
  const { xs, ys, zs, values } = onGrid(field, reach, n);
  if (f.length < count) { f = new Float64Array(count); known = new Int32Array(8 * count).fill(-1); }
  for (let i = 0; i < count; i++) f[i] = values[i] - level;
  const offsets = Array.from({ length: 8 }, (_, bits) => (bits & 1) + ((bits >> 1) & 1) * side + (bits >> 2) * side * side);

  const px = [], py = [], pz = [], indices = [], used = [];
  // Every tetrahedron edge runs from a corner to one with more bits set, so (lower corner, difference in
  // bits) names it uniquely, and triangles that meet share their vertices.
  const vertex = (base, a, b) => {
    if (a > b) { const c = a; a = b; b = c; }
    const i = base + offsets[a], j = base + offsets[b], key = 8 * i + (a ^ b);
    if (known[key] < 0) {
      known[key] = px.length;
      used.push(key);
      const t = f[i] / (f[i] - f[j]);
      px.push(xs[i] + t * (xs[j] - xs[i])); py.push(ys[i] + t * (ys[j] - ys[i])); pz.push(zs[i] + t * (zs[j] - zs[i]));
    }
    return known[key];
  };
  // Most cubes lie wholly on one side, so telling that quickly is what counts. Walking along x, the right face of a
  // cube is the left face of the next, so only four corners are new each time. Bit k of `above` stands for corner k.
  const [, , up, , back] = offsets;
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) {
    let above = 0, before = NaN;
    for (let x = 0, i = side * (y + side * z); x <= n; x++, i++) {
      const a = f[i], b = f[i + up], c = f[i + back], d = f[i + up + back], face = a + b + c + d;
      above = (above >> 1) & 0b01010101 | (a > 0 ? 2 : 0) | (b > 0 ? 8 : 0) | (c > 0 ? 32 : 0) | (d > 0 ? 128 : 0);
      const total = before + face; // not finite if the field is undefined at a corner, and at x = 0, where no cube has ended
      before = face;
      if (above === 0 || above === 255 || !(Math.abs(total) < Infinity)) continue;
      for (const corners of TETRAHEDRA) {
        let signs = 0;
        for (let k = 0; k < 4; k++) signs |= ((above >> corners[k]) & 1) << k;
        for (const [p, q] of CASES[signs]) indices.push(vertex(i - 1, corners[p], corners[q]));
      }
    }
  }
  for (const key of used) known[key] = -1;

  const X = Float64Array.from(px), Y = Float64Array.from(py), Z = Float64Array.from(pz);
  let jet = field.sample(X, Y, Z, 1);
  for (let step = 0, farthest = Infinity; step < 2 && farthest > 1e-4 * cell; step++) {
    farthest = 0;
    for (let i = 0; i < X.length; i++) {
      const gx = jet[1][i], gy = jet[2][i], gz = jet[3][i];
      const size = gx * gx + gy * gy + gz * gz, move = -(jet[0][i] - level) / size;
      // Near a point where the gradient vanishes the step can be wild. Then interpolation is the better guess.
      if (!(Math.abs(move) * Math.sqrt(size) < cell / 2)) continue;
      farthest = Math.max(farthest, Math.abs(move) * Math.sqrt(size));
      X[i] += move * gx; Y[i] += move * gy; Z[i] += move * gz;
    }
    jet = field.sample(X, Y, Z, 1);
  }

  const positions = new Float32Array(3 * X.length), normals = new Float32Array(3 * X.length);
  for (let i = 0; i < X.length; i++) {
    positions[3 * i] = X[i]; positions[3 * i + 1] = Y[i]; positions[3 * i + 2] = Z[i];
    const gx = jet[1][i], gy = jet[2][i], gz = jet[3][i], size = Math.sqrt(gx * gx + gy * gy + gz * gz);
    if (size > 0 && size < Infinity) { normals[3 * i] = gx / size; normals[3 * i + 1] = gy / size; normals[3 * i + 2] = gz / size; }
  }
  // Turn each triangle so that its front faces the way f increases.
  const triangles = Uint32Array.from(indices);
  for (let t = 0; t < triangles.length; t += 3) {
    const a = 3 * triangles[t], b = 3 * triangles[t + 1], c = 3 * triangles[t + 2];
    const ex = positions[b] - positions[a], ey = positions[b + 1] - positions[a + 1], ez = positions[b + 2] - positions[a + 2];
    const gx = positions[c] - positions[a], gy = positions[c + 1] - positions[a + 1], gz = positions[c + 2] - positions[a + 2];
    const facing = (ey * gz - ez * gy) * (normals[a] + normals[b] + normals[c])
      + (ez * gx - ex * gz) * (normals[a + 1] + normals[b + 1] + normals[c + 1])
      + (ex * gy - ey * gx) * (normals[a + 2] + normals[b + 2] + normals[c + 2]);
    if (facing < 0) { triangles[t + 1] = c / 3; triangles[t + 2] = b / 3; }
  }
  return { positions, normals, indices: triangles };
}
