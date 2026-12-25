/** Integrals by Gauss-Legendre quadrature, refined until they settle. */

/** Nodes and weights of the 8-point rule on [-1, 1]: exact for polynomials up to degree 15. */
const GAUSS = [
  [0.1834346424956498, 0.362683783378362], [0.525532409916329, 0.3137066458778873],
  [0.7966664774136267, 0.2223810344533745], [0.9602898564975363, 0.1012285362903763],
].flatMap(([x, w]) => [[-x, w], [x, w]]).sort((a, b) => a[0] - b[0]);

/** The rule repeated on equal parts of an interval. */
export function quadrature([low, high], parts) {
  const half = (high - low) / parts / 2;
  const nodes = new Float64Array(8 * parts), weights = new Float64Array(8 * parts);
  for (let i = 0; i < parts; i++) {
    GAUSS.forEach(([x, w], k) => {
      nodes[8 * i + k] = low + half * (2 * i + 1 + x);
      weights[8 * i + k] = half * w;
    });
  }
  return { nodes, weights };
}

/** An integral is settled when its remaining error is estimated to be below this share of its scale. */
const SETTLED = 1e-6;

/**
 * How far the last estimate is from the limit. If the changes shrink by a factor r each time, the changes
 * still to come add up to change * (r + r^2 + ...) = change * r / (1 - r). Until there are two changes to
 * compare, or if they do not shrink clearly, the last change itself is the only safe answer.
 */
function remaining(change, before) {
  const r = change / before;
  return r < 0.5 ? (change * r) / (1 - r) : change;
}

/**
 * Evaluate on finer and finer grids until two successive estimates agree.
 * `estimate(parts)` returns { name: [value, scale] }, where scale is the integral of the absolute value:
 * it says what counts as small when positive and negative parts cancel.
 * @returns {Record<string, {value: number | null, error: number, scale: number, settled: boolean}>}
 */
export function refine(levels, estimate) {
  let before = null;
  let result = null;
  const changes = {}; // sizes of the last step, by name
  for (const parts of levels) {
    const now = estimate(parts);
    if (before) {
      result = Object.fromEntries(Object.entries(now).map(([name, [value, scale]]) => {
        if (!Number.isFinite(value) || !Number.isFinite(scale)) return [name, { value: null, error: Infinity, scale, settled: false }];
        const change = Math.abs(value - before[name][0]);
        const error = remaining(change, changes[name]);
        changes[name] = change;
        // Rounding leaves about 1e-16 of the scale where the exact answer is 0.
        return [name, { value: Math.abs(value) <= 1e-13 * scale ? 0 : value, error, scale, settled: error <= SETTLED * scale }];
      }));
      if (Object.values(result).every(({ settled }) => settled)) break;
    }
    before = now;
  }
  return result;
}

