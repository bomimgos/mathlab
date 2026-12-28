/** Numbers as people read them. */
export function formatNumber(x, digits = 6) {
  if (x === null || Number.isNaN(x)) return 'undefined';
  if (!Number.isFinite(x)) return x > 0 ? '∞' : '−∞';
  const size = Math.abs(x);
  if (size === 0) return '0';
  if (size < 1e-12) return '≈ 0'; // rounding residue of an exact zero
  const text = size >= 1e6 || size < 1e-4 ? x.toExponential(4) : String(Number(x.toPrecision(digits)));
  return text.replaceAll('-', '−');
}
