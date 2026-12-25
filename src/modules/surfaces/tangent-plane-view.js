/** Draws the tangent plane, the two tangent vectors and the unit normal. The contact point can be dragged. */
import { BufferAttribute, BufferGeometry, DoubleSide, Group, LineBasicMaterial, LineLoop, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { literalValue } from '../../core/literal.js';
import { add, cross, length, scale } from '../../math/vec3.js';
import { Arrow, Dot } from '../../render/shapes.js';

const VECTORS = [['ru', 'r_u', '#ff8f7a'], ['rv', 'r_v', '#8fd694'], ['n', 'n', '#9cc3ff']];
const GRAB_PIXELS = 14;

export function createTangentPlaneView({ id, labels, pick }) {
  const corners = new BufferAttribute(new Float32Array(12), 3);
  const quad = new BufferGeometry().setAttribute('position', corners).setIndex([0, 1, 2, 0, 2, 3]);
  const fill = new Mesh(quad, new MeshBasicMaterial({ transparent: true, opacity: 0.3, side: DoubleSide, depthWrite: false }));
  const outline = new LineLoop(new BufferGeometry().setAttribute('position', corners), new LineBasicMaterial());
  fill.frustumCulled = outline.frustumCulled = false;
  const contact = new Dot('#ffffff', 6);
  const arrows = Object.fromEntries(VECTORS.map(([key, , color]) => [key, new Arrow(color)]));
  const group = new Group().add(fill, outline, contact, ...Object.values(arrows));
  const removeLabels = () => VECTORS.forEach(([key]) => labels.delete(`${id}:${key}`));
  let current = null;

  return {
    object3D: group,

    update({ object, value: frame, visible }) {
      current = object;
      const { props } = object;
      contact.position.fromArray(frame.p);
      fill.visible = outline.visible = frame.regular;
      if (frame.regular) {
        // An orthonormal pair in the plane, with one side along r_u.
        const e1 = scale(frame.ru, props.size / 2 / length(frame.ru));
        const e2 = cross(frame.n, e1);
        [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([a, b], i) =>
          corners.setXYZ(i, ...add(frame.p, add(scale(e1, a), scale(e2, b)))));
        corners.needsUpdate = true;
        quad.computeBoundingSphere();
      }
      fill.material.color.set(props.color);
      outline.material.color.set(props.color);
      removeLabels();
      for (const [key, text, color] of VECTORS) {
        const vector = props.vectors ? frame[key] : null;
        arrows[key].set(frame.p, vector ?? [0, 0, 0]);
        if (visible && arrows[key].visible) {
          labels.set(`${id}:${key}`, { point: add(frame.p, vector), text, color, className: 'vector', offset: [12, -10] });
        }
      }
    },

    frame(pixelSize) {
      contact.frame(pixelSize);
      for (const arrow of Object.values(arrows)) if (arrow.visible) arrow.frame(pixelSize);
    },

    pick(raycaster, pixelSize) {
      const { ray } = raycaster;
      toContact.copy(contact.position).sub(ray.origin);
      const along = toContact.dot(ray.direction);
      const reach = GRAB_PIXELS * pixelSize(contact.position);
      // The marker wins over the surface it lies on, so it is counted as slightly nearer.
      if (along > 0 && ray.distanceToPoint(contact.position) < reach) {
        return { distance: along - reach, point: contact.position.toArray() };
      }
      const [hit] = fill.visible ? raycaster.intersectObject(fill, false) : [];
      return hit ? { distance: hit.distance, point: hit.point.toArray() } : null;
    },

    /** Dragging writes plain numbers, so it is offered only when that would not erase a formula. */
    draggable: () => ['u', 'v'].every((name) => literalValue(current.props[name]) !== null),

    drag(raycaster) {
      const hit = pick(current.props.surface, raycaster);
      return hit && { u: decimal(hit.u, hit.domain.u), v: decimal(hit.v, hit.domain.v) };
    },

    dispose() {
      removeLabels();
      quad.dispose();
      outline.geometry.dispose();
      for (const each of [fill.material, outline.material, contact, ...Object.values(arrows)]) each.dispose();
    },
  };
}

const toContact = new Vector3();
/** Five decimals are finer than a pixel at ordinary zoom. Rounding must not step outside the domain. */
function decimal(x, [low, high]) {
  const scaled = x * 1e5;
  let rounded = Math.round(scaled) / 1e5;
  if (rounded > high) rounded = Math.floor(scaled) / 1e5;
  if (rounded < low) rounded = Math.ceil(scaled) / 1e5;
  return String(rounded);
}
