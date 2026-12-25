/** Draws a drop before and after it has followed the field, with the field and its curl at the centre. */
import { Group, Matrix4, Mesh, MeshBasicMaterial, SphereGeometry } from 'three';
import { literalValue } from '../../core/literal.js';
import { add } from '../../math/vec3.js';
import { grab, moveFacing, roundedText } from '../../render/handles.js';
import { Arrow, Dot } from '../../render/shapes.js';
import { styleSurface, surfaceMaterial } from '../../render/surface-view.js';

const VECTORS = [['value', 'F', '#ffd35c'], ['curl', 'curl F', '#d7a3ff']];
const AXES = ['x', 'y', 'z'];

export function createProbeView({ id, labels }) {
  const ball = new SphereGeometry(1, 48, 32);
  const material = surfaceMaterial();
  const drop = new Mesh(ball, material);
  drop.matrixAutoUpdate = false;
  const start = new Mesh(new SphereGeometry(1, 16, 10), new MeshBasicMaterial({ color: '#9aa1ab', wireframe: true, transparent: true, opacity: 0.22 }));
  const centre = new Dot('#ffffff', 6);
  const arrows = VECTORS.map(([, , color]) => new Arrow(color));
  const group = new Group().add(start, drop, ...arrows, centre);
  const clearLabels = () => VECTORS.forEach(([key]) => labels.delete(`${id}:${key}`));
  let current = null;

  return {
    object3D: group,

    update({ object, value, selected, visible }) {
      current = object;
      const { size, color, vectors } = object.props;
      const { point, change } = value;
      centre.position.fromArray(point);
      start.position.fromArray(point);
      start.scale.setScalar(size);
      drop.visible = change !== null;
      if (change) {
        const rows = change.flatMap((row, i) => [...row.map((x) => x * size), point[i]]);
        drop.matrix.copy(new Matrix4().set(...rows, 0, 0, 0, 1));
      }
      styleSurface(material, { color, opacity: 0.75, lines: true }, selected);
      clearLabels();
      VECTORS.forEach(([key, text, tint], i) => {
        const vector = vectors ? value[key] : null;
        arrows[i].set(point, vector ?? [0, 0, 0]);
        if (visible && arrows[i].visible) labels.set(`${id}:${key}`, { point: add(point, vector), text, color: tint, className: 'vector', offset: [14, -12] });
      });
    },

    frame(pixelSize) {
      centre.frame(pixelSize);
      for (const arrow of arrows) if (arrow.visible) arrow.frame(pixelSize);
    },

    pick(raycaster, pixelSize) {
      const marker = grab(raycaster, pixelSize, [centre]);
      if (marker) return marker;
      const [hit] = drop.visible ? raycaster.intersectObject(drop, false) : [];
      return hit ? { distance: hit.distance, point: hit.point.toArray() } : null;
    },

    draggable: () => AXES.every((axis) => literalValue(current.props[axis]) !== null),
    drag(raycaster) {
      const place = moveFacing(raycaster, centre.position);
      return place && Object.fromEntries(AXES.map((axis, i) => [axis, roundedText(place[i])]));
    },

    dispose() {
      clearLabels();
      for (const each of [ball, material, start.geometry, start.material, centre, ...arrows]) each.dispose();
    },
  };
}
