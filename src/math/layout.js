/** Places for the vertices of a graph, which by itself has none. */
import { neighbours, stepsFrom } from './graph.js';
import { symmetricEigen } from './symmetric.js';
import { add, cross, dot, length, scale, sub } from './vec3.js';

const cache = new WeakMap();

/**
 * Eigenvalues and eigenvectors of the Laplacian matrix: degrees on the diagonal, and -1 for each edge.
 *
 * Give every vertex a number x. Then x . L x is the sum of (x_a - x_b)^2 over all edges, so L measures how much
 * neighbours differ. Its eigenvectors are the shapes in which the graph would vibrate if the edges were springs.
 * The value 0 appears once for each connected piece, because a number that is constant on a piece costs nothing.
 */
export function spectrum(complex) {
  if (!cache.has(complex.edges)) {
    const rows = neighbours(complex).map((list, i) => {
      const row = new Float64Array(complex.names.length);
      row[i] = list.length;
      for (const { to } of list) row[to] = -1;
      return row;
    });
    cache.set(complex.edges, symmetricEigen(rows));
  }
  return cache.get(complex.edges);
}

/** Even spacing: walk from pole to pole and turn by the golden angle, which never repeats a direction. */
export function onSphere(count) {
  const turn = Math.PI * (3 - Math.sqrt(5));
  return Array.from({ length: count }, (_, i) => {
    const z = 1 - (2 * i + 1) / count, r = Math.sqrt(1 - z * z);
    return [r * Math.cos(i * turn), r * Math.sin(i * turn), z];
  });
}

/** An eigenvector may point either way. Choose, so that the picture does not flip while a slider moves. */
function pointed(vector) {
  const largest = vector.reduce((best, x) => (Math.abs(x) > Math.abs(best) + 1e-9 ? x : best), 0);
  return vector.map((x) => x * Math.sign(largest));
}

/** The three slowest vibrations as x, y and z. They keep neighbours as close as they can without all being in one place. */
function spectral(complex) {
  const { vectors } = spectrum(complex);
  const axes = [1, 2, 3].map((k) => {
    const vector = vectors[k];
    if (!vector) return null;
    return pointed(vector);
  });
  return complex.names.map((_, i) => axes.map((axis) => (axis ? axis[i] : 0)));
}

const ROUNDS = 200;
const CHECK = 5; // measuring the strain costs about as much as a round, so do it now and then
const STILL = 1e-4; // stop when a round lowers the strain by less than this share

/**
 * Make distances in space match numbers of steps in the graph. The strain is the sum of
 *     (distance - steps)^2 / steps^2
 * over all pairs. Moving one vertex to the average of the places where its partners would like it can only lower the
 * strain, so it goes down in every round and there is no step size to tune.
 */
export function evenSteps(complex) {
  const count = complex.names.length;
  const wanted = complex.names.map((_, i) => stepsFrom(complex, i));
  const widest = Math.max(1, ...wanted.flat().filter(Number.isFinite));
  // Separate pieces have no distance. Keep them a little apart.
  const target = wanted.map((row) => Float64Array.from(row, (steps) => (steps < Infinity ? steps : widest + 1)));
  const p = roughPlaces(wanted, widest);

  let before = strain(p, target);
  for (let round = 1; round <= ROUNDS; round++) {
    for (let i = 0; i < count; i++) {
      const at = p[i], row = target[i];
      let x = 0, y = 0, z = 0, total = 0;
      for (let j = 0; j < count; j++) {
        if (j === i) continue;
        const q = p[j], d = row[j], w = 1 / (d * d);
        const dx = at[0] - q[0], dy = at[1] - q[1], dz = at[2] - q[2];
        const s = d / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-12);
        x += w * (q[0] + s * dx); y += w * (q[1] + s * dy); z += w * (q[2] + s * dz);
        total += w;
      }
      if (total) p[i] = [x / total, y / total, z / total];
    }
    if (round % CHECK) continue;
    const now = strain(p, target);
    if (before - now <= CHECK * STILL * before) break;
    before = now;
  }
  return p;
}

/**
 * A first guess: three vertices far from each other serve as landmarks, and the numbers of steps to them are x, y and z.
 * A small push separates vertices that get the same place.
 */
function roughPlaces(wanted, widest) {
  const near = wanted[0].map((steps) => (steps < Infinity ? steps : widest)), axes = [];
  for (let k = 0; k < 3; k++) {
    const far = near.indexOf(Math.max(...near));
    const row = wanted[far].map((steps) => (steps < Infinity ? steps : widest));
    row.forEach((steps, i) => { near[i] = k ? Math.min(near[i], steps) : steps; });
    axes.push(row);
  }
  const push = onSphere(near.length);
  return push.map((q, i) => add(scale(q, 0.3), axes.map((axis) => axis[i])));
}

function strain(p, target) {
  let sum = 0;
  for (let i = 0; i < p.length; i++) for (let j = 0; j < i; j++) {
    const d = target[i][j], q = p[i], r = p[j];
    sum += (Math.sqrt((q[0] - r[0]) ** 2 + (q[1] - r[1]) ** 2 + (q[2] - r[2]) ** 2) / d - 1) ** 2;
  }
  return sum;
}

/** Turn points so that they spread most along x and least along z. A flat graph then lies on the floor. */
function layDown(points) {
  const center = scale(points.reduce(add, [0, 0, 0]), 1 / points.length), centred = points.map((p) => sub(p, center));
  const { vectors } = symmetricEigen([0, 1, 2].map((i) => [0, 1, 2].map((j) => centred.reduce((sum, p) => sum + p[i] * p[j], 0))));
  const x = pointed(vectors[2]), y = pointed(vectors[1]), z = cross(x, y);
  return centred.map((p) => [dot(p, x), dot(p, y), dot(p, z)]);
}

const LAYOUTS = { steps: (complex) => layDown(evenSteps(complex)), spectral, sphere: ({ names }) => onSphere(names.length) };

/** The same graph with places: centred, and with its farthest vertex at the given radius. */
export function arrange(complex, layout, radius) {
  const raw = LAYOUTS[layout](complex);
  const center = scale(raw.reduce(add, [0, 0, 0]), 1 / raw.length);
  const moved = raw.map((p) => sub(p, center));
  const most = Math.max(...moved.map(length));
  return { ...complex, points: moved.map((p) => scale(p, most > 1e-12 ? radius / most : 0)) };
}
