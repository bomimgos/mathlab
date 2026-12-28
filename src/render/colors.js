/** Colour scales, as [red, green, blue] from 0 to 1 in the renderer's linear space. */
import { Color } from 'three';
import { COLOR_SETS, SIGN_GRADIENTS, STRENGTH_GRADIENTS } from '../core/looks.js';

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

/** The gradients and hues in use, from core/looks.js. Views read them while they build, so rebuild them after a change. */
let strength = STRENGTH_GRADIENTS[0], sign = SIGN_GRADIENTS[0], hues = COLOR_SETS[0].hues;
let STRENGTH = scale(strength.stops), SIGNED = scale(sign.stops);

export function useColors(next) {
  ({ strength, sign, hues } = next);
  STRENGTH = scale(strength.stops);
  SIGNED = scale(sign.stops);
}
/** What the ends of the gradients are called, for captions. */
export const strengthNames = () => strength;
export const signNames = () => sign;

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
export const hue = (i) => hues[i % hues.length];
