import { Sphere } from 'three';

/**
 * A sphere around a list of points x, y, z, ... Three.js would compute a tighter one through several objects
 * per point, which takes longer than drawing. Undefined points are stored as zeros and do no harm.
 */
export function roughBounds(positions) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2];
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
    if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  const sphere = new Sphere();
  if (positions.length) {
    sphere.center.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    sphere.radius = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2;
  }
  return sphere;
}
