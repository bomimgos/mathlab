/** Three-component vectors as plain arrays. For single points; bulk data uses typed arrays instead. */
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a) => Math.hypot(a[0], a[1], a[2]);
export const isFinite3 = (a) => Number.isFinite(a[0]) && Number.isFinite(a[1]) && Number.isFinite(a[2]);

/**
 * Solve x*a + y*b + z*c = d by Cramer's rule. Each unknown is a ratio of signed volumes: replacing a
 * column by d scales the box spanned by the columns by exactly that unknown. Returns null when the
 * columns are flat to working precision.
 */
export function solve3(a, b, c, d) {
  const bc = cross(b, c);
  const volume = dot(a, bc);
  if (!(Math.abs(volume) > 1e-14 * length(a) * length(b) * length(c))) return null;
  return [dot(d, bc) / volume, dot(a, cross(d, c)) / volume, dot(a, cross(b, d)) / volume];
}
