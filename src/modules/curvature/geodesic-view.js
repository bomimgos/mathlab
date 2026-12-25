/** Draws geodesics. One marker moves their start along the surface, the other turns them. */
import { BufferAttribute, BufferGeometry, Group, LineBasicMaterial, LineSegments } from 'three';
import { literalValue } from '../../core/literal.js';
import { add, dot, scale, sub } from '../../math/vec3.js';
import { grab, onSurface, roundedText } from '../../render/handles.js';
import { Arrow, Dot } from '../../render/shapes.js';

export function createGeodesicView({ pick }) {
  const curves = new LineSegments(new BufferGeometry(), new LineBasicMaterial());
  const front = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: '#ffffff' }));
  curves.frustumCulled = front.frustumCulled = false;
  const start = new Dot('#ffffff', 6), handle = new Dot('#ffd35c', 5), arrow = new Arrow('#ffd35c');
  const group = new Group().add(curves, front, start, arrow, handle);
  let current = null;
  let value = null;
  let grabbed = 0;

  const fill = ({ geometry }, points) => {
    geometry.dispose();
    geometry.setAttribute('position', new BufferAttribute(points, 3));
    geometry.boundingBox = geometry.boundingSphere = null;
  };

  function rebuild() {
    const { fan: { frame, basis }, lines, whole, angle } = value;
    const pieces = lines.reduce((total, { points }) => total + points.length / 3 - 1, 0);
    const positions = new Float32Array(6 * pieces);
    let used = 0;
    for (const { points } of lines) for (let i = 3; i < points.length; i += 3) for (let c = -3; c < 3; c++) positions[used++] = points[i + c];
    fill(curves, positions);
    const ends = lines.map(({ points }) => points.slice(-3));
    const joined = lines.length < 3 ? [] : ends.flatMap((p, i) => (i + 1 < ends.length ? [...p, ...ends[i + 1]] : whole ? [...p, ...ends[0]] : []));
    fill(front, new Float32Array(joined));

    start.position.fromArray(frame.p);
    // The arrow is a fixed share of the surface's local scale, not of the curves, which may have length 0.
    const direction = add(scale(basis[0], Math.cos(angle)), scale(basis[1], Math.sin(angle)));
    const tip = scale(direction, 0.7);
    arrow.set(frame.p, tip);
    handle.position.fromArray(add(frame.p, tip));
  }

  return {
    object3D: group,

    update({ object, value: next }) {
      current = object;
      if (next !== value) { value = next; rebuild(); }
      const { color, front: showFront } = object.props;
      curves.material.color.set(color);
      arrow.material.color.set(color);
      handle.material.color.set(color);
      front.visible = showFront;
    },

    frame(pixelSize) {
      for (const each of [start, handle, arrow]) each.frame(pixelSize);
    },

    pick(raycaster, pixelSize) {
      const marker = grab(raycaster, pixelSize, [start, handle]);
      grabbed = marker?.index ?? null;
      if (marker) return marker;
      raycaster.params.Line.threshold = 5 * pixelSize(start.position);
      const [hit] = raycaster.intersectObject(curves, false);
      return hit ? { distance: hit.distance - 6 * pixelSize(hit.point), point: hit.point.toArray() } : null;
    },

    draggable: () => grabbed !== null && (grabbed ? ['angle'] : ['u', 'v']).every((name) => literalValue(current.props[name]) !== null),

    drag(raycaster) {
      if (!grabbed) return onSurface(pick(current.props.surface, raycaster));
      // Where the pointer's ray meets the tangent plane, seen from the start.
      const { p, n } = value.fan.frame, [e1, e2] = value.fan.basis;
      const origin = raycaster.ray.origin.toArray(), direction = raycaster.ray.direction.toArray();
      const slope = dot(direction, n);
      if (Math.abs(slope) < 1e-3) return null;
      const d = sub(add(origin, scale(direction, dot(sub(p, origin), n) / slope)), p);
      return { angle: roundedText(Math.atan2(dot(d, e2), dot(d, e1))) };
    },

    dispose() {
      for (const each of [curves.geometry, curves.material, front.geometry, front.material, start, handle, arrow]) each.dispose();
    },
  };
}
