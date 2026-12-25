/**
 * On which side of a plane does a point lie? The answer is the sign of a determinant, and rounding can flip it
 * when the point is close to the plane. A hull built on contradictory answers falls apart: two faces may
 * each claim to be in front of the other.
 *
 * So the determinant is computed twice. The first time in ordinary arithmetic, together with a bound on its
 * rounding error. Only when the result is smaller than the bound is it computed again with whole numbers of any
 * length. That is exact, because every floating-point number is a whole number times a power of two.
 */
const ROUNDING = 2 ** -53;
const BOUND = (7 + 56 * ROUNDING) * ROUNDING; // Shewchuk's bound for this determinant

const view = new DataView(new ArrayBuffer(8));

/** x = mantissa * 2^exponent with whole numbers. */
function split(x) {
  view.setFloat64(0, x);
  const high = view.getUint32(0), low = view.getUint32(4);
  const stored = (high >>> 20) & 0x7ff;
  const mantissa = (BigInt((high & 0xfffff) | (stored ? 0x100000 : 0)) << 32n) | BigInt(low);
  return { mantissa: high >>> 31 ? -mantissa : mantissa, exponent: (stored || 1) - 1075 };
}

function exactSide(points) {
  const parts = points.flat().map(split);
  const lowest = Math.min(...parts.filter(({ mantissa }) => mantissa).map(({ exponent }) => exponent));
  const whole = parts.map(({ mantissa, exponent }) => (mantissa ? mantissa << BigInt(exponent - lowest) : 0n));
  const [ax, ay, az, bx, by, bz, cx, cy, cz] = [3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => whole[i] - whole[i % 3]);
  const volume = ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  return volume > 0n ? 1 : volume < 0n ? -1 : 0;
}

/**
 * 1 when p lies on the side of the plane abc from which a, b, c run anticlockwise, -1 on the other side, and 0
 * exactly on it.
 */
export function side(a, b, c, p) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const wx = p[0] - a[0], wy = p[1] - a[1], wz = p[2] - a[2];
  const yz = vy * wz, zy = vz * wy, zx = vz * wx, xz = vx * wz, xy = vx * wy, yx = vy * wx;
  const volume = ux * (yz - zy) + uy * (zx - xz) + uz * (xy - yx);
  const size = Math.abs(ux) * (Math.abs(yz) + Math.abs(zy)) + Math.abs(uy) * (Math.abs(zx) + Math.abs(xz)) + Math.abs(uz) * (Math.abs(xy) + Math.abs(yx));
  return Math.abs(volume) > BOUND * size ? Math.sign(volume) : exactSide([a, b, c, p]);
}
