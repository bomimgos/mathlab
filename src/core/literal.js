/** The number that formula text spells out, or null when the text is a formula. */
export function literalValue(source) {
  const text = source.trim();
  return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(text) ? Number(text) : null;
}
