/** Radius and counts are formulas, so that sliders can drive them. */
export function positive(value, prop) {
  if (!(value > 0)) throw Object.assign(new Error('Must be greater than 0'), { prop });
  return value;
}
export function whole(value, prop, least, most = Infinity) {
  const n = Math.round(value);
  if (n < least || n > most) throw Object.assign(new Error(n < least ? `Must be at least ${least}` : `Must be at most ${most}`), { prop });
  return n;
}

/**
 * A slider moves smoothly, but a count changes only now and then. In between, hand out the previous value itself:
 * then nothing that depends on it is computed or drawn again.
 */
export function unlessSame(previous, settings, make) {
  const key = JSON.stringify(settings);
  return previous?.value.key === key ? previous.value : { ...make(), key };
}
