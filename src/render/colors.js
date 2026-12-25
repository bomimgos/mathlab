/** Colour scales, as [red, green, blue] from 0 to 1 in the renderer's linear space. */
import { Color } from 'three';

const STEPS = 255;
/** A table of evenly spaced colours, because surfaces look up thousands of them for every slider step. */
function scale(stops) {
  const colors = stops.map((hex) => new Color(hex)), mixed = new Color(), table = new Float32Array(3 * (STEPS + 1));
  for (let n = 0; n <= STEPS; n++) {
    const x = (n / STEPS) * (colors.length - 1), i = Math.min(colors.length - 2, Math.floor(x));
    mixed.lerpColors(colors[i], colors[i + 1], x - i).toArray(table, 3 * n);
  }
  return table;
}
const place = (t) => 3 * Math.round(Math.max(0, Math.min(1, t)) * STEPS);

/** Dark to bright, so that order can be read from lightness alone, without telling hues apart. */
const STRENGTH = scale(['#4a5fae', '#2f94b4', '#46b98a', '#b5cf52', '#ffe27a']);
/** Two hues that meet in grey: the hue is the sign, the saturation is the size. */
const SIGNED = scale(['#3f8cff', '#7d9cc4', '#8d9197', '#cf9468', '#ff8a3d']);

/** @param {number} t from 0 (weak) to 1 (strong) */
export const strengthColor = (t) => [...STRENGTH.subarray(place(t), place(t) + 3)];

/** Colours for signed numbers, as one array of red, green, blue. `strong` gets the full hue; undefined numbers are grey. */
export function paintSigned(values, strong) {
  const out = new Float32Array(3 * values.length);
  for (let i = 0; i < values.length; i++) {
    const from = place(Number.isFinite(values[i]) ? (values[i] / strong + 1) / 2 : 0.5);
    out[3 * i] = SIGNED[from]; out[3 * i + 1] = SIGNED[from + 1]; out[3 * i + 2] = SIGNED[from + 2];
  }
  return out;
}

/**
 * The size below which the given share of the numbers lies, whatever their sign. One spike then cannot dim everything else.
 * This only sets a colour scale, so a thousand evenly spaced numbers are enough to estimate it.
 */
export function percentile(values, share) {
  const step = Math.ceil(values.length / 1000);
  const some = Float64Array.from({ length: Math.ceil(values.length / (step || 1)) }, (_, i) => Math.abs(values[i * step])).filter(Number.isFinite).sort();
  return some.length ? some[Math.min(some.length - 1, Math.floor(share * some.length))] : 0;
}

/** Colours for things that only need to look different. */
const HUES = ['#6aa9ff', '#ffb454', '#5fd3a5', '#e98bd0', '#f0787a', '#b9a3ff', '#d9e06b', '#6fd6e8', '#c99a6b', '#9aa7b8'];
export const hue = (i) => HUES[i % HUES.length];
