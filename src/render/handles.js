/** Points that can be grabbed and moved in space with a two-dimensional pointer. */
import { Plane, Vector3 } from 'three';

const GRAB_PIXELS = 14;
const offset = new Vector3(), target = new Vector3(), plane = new Plane();

/**
 * The marker nearest to the pointer, as a pick result with its `index`, or null. Its distance is reduced
 * a little, so that a marker wins over the surface it lies on.
 */
export function grab(raycaster, pixelSize, dots) {
  const { ray } = raycaster;
  let best = null;
  dots.forEach((dot, index) => {
    if (!dot.visible) return;
    const along = offset.copy(dot.position).sub(ray.origin).dot(ray.direction);
    const reach = GRAB_PIXELS * pixelSize(dot.position);
    const miss = ray.distanceToPoint(dot.position);
    if (along <= 0 || miss > reach || (best && best.miss < miss)) return;
    best = { distance: along - reach, point: dot.position.toArray(), miss, index };
  });
  return best;
}

/** Where the pointer moves a point, staying in the plane through it that faces the camera. */
export function moveFacing(raycaster, position) {
  raycaster.camera.getWorldDirection(offset);
  plane.setFromNormalAndCoplanarPoint(offset, position);
  return raycaster.ray.intersectPlane(plane, target)?.toArray() ?? null;
}

/** Two decimals, written so that -0 never appears. */
export const roundedText = (x) => String(Math.round(x * 100) / 100 + 0);

/** Property values that put a point where a surface was hit, or null when the pointer missed it. */
export const onSurface = (hit) => hit && { u: decimal(hit.u, hit.domain.u), v: decimal(hit.v, hit.domain.v) };

/** Five decimals are finer than a pixel at ordinary zoom. Rounding must not step outside the domain. */
function decimal(x, [low, high]) {
  const scaled = x * 1e5;
  let rounded = Math.round(scaled) / 1e5;
  if (rounded > high) rounded = Math.floor(scaled) / 1e5;
  if (rounded < low) rounded = Math.ceil(scaled) / 1e5;
  return String(rounded);
}
