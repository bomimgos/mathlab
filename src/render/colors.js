/** Colour scales, as [red, green, blue] from 0 to 1 in the renderer's linear space. */
import { Color } from 'three';

const stops = (list) => list.map((hex) => new Color(hex).toArray());
/** Dark to bright, so that order can be read from lightness alone, without telling hues apart. */
const STRENGTH = stops(['#4a5fae', '#2f94b4', '#46b98a', '#b5cf52', '#ffe27a']);
/** Two hues that meet in grey: the hue is the sign, the saturation is the size. */
const SIGNED = stops(['#3f8cff', '#7d9cc4', '#8d9197', '#cf9468', '#ff8a3d']);

function along(scale, t, out, start) {
  const x = Math.max(0, Math.min(1, t)) * (scale.length - 1), i = Math.min(scale.length - 2, Math.floor(x)), s = x - i;
  for (let c = 0; c < 3; c++) out[start + c] = scale[i][c] * (1 - s) + scale[i + 1][c] * s;
  return out;
}
/** @param {number} t from 0 (weak) to 1 (strong) */
export const strengthColor = (t) => along(STRENGTH, t, [], 0);
/** Write the colour of t, from -1 to 1, into an array. */
export const writeSignedColor = (t, out, start) => along(SIGNED, (t + 1) / 2, out, start);

/** The value below which the given share of the numbers lies. One spike then cannot dim everything else. */
export function percentile(values, share) {
  const sorted = Float64Array.from(values).filter(Number.isFinite).sort();
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))] : 0;
}
