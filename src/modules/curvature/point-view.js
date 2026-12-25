/** Draws the circles that fit the surface best in the principal directions and in a chosen one. */
import { BufferAttribute, BufferGeometry, Group, LineBasicMaterial, LineSegments } from 'three';
import { literalValue } from '../../core/literal.js';
import { add, scale } from '../../math/vec3.js';
import { grab, onSurface } from '../../render/handles.js';
import { Arrow, Dot } from '../../render/shapes.js';

const LOOKS = [['k_1', '#ff8f7a'], ['k_2', '#9cc3ff'], ['k', '#ffd35c']];
const PIECES = 96;

/** The circle of curvature k that leaves p along d and bends towards n; a segment when it is too large to draw. */
function circle(p, d, n, k, largest) {
  const points = [];
  const reach = 2 * Math.PI * Math.min(1 / Math.abs(k), largest); // length of the arc drawn
  for (let i = 0; i <= PIECES; i++) {
    const s = (i / PIECES - 0.5) * reach, t = k * s;
    // sin(t)/k and (1 - cos(t))/k, written so that they also hold for k = 0.
    const along = Math.abs(t) < 1e-6 ? s : Math.sin(t) / k, up = Math.abs(t) < 1e-6 ? (s * t) / 2 : (2 * Math.sin(t / 2) ** 2) / k;
    const point = add(p, add(scale(d, along), scale(n, up)));
    if (i > 1) points.push(...points.slice(-3));
    points.push(...point);
  }
  return new Float32Array(points);
}

export function createPointView({ id, labels, pick }) {
  const curves = LOOKS.map(([, color]) => new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color })));
  for (const curve of curves) curve.frustumCulled = false;
  const arrows = LOOKS.map(([, color]) => new Arrow(color));
  const contact = new Dot('#ffffff', 6);
  const group = new Group().add(...curves, ...arrows, contact);
  const clearLabels = () => LOOKS.forEach((_, i) => labels.delete(`${id}:${i}`));
  let current = null;

  return {
    object3D: group,

    update({ object, value, visible }) {
      current = object;
      const { size, circles } = object.props;
      const { p, n, directions, direction, k1, k2, normalCurvature } = value;
      contact.position.fromArray(p);
      clearLabels();
      [[directions[0], k1], [directions[1], k2], [direction, normalCurvature]].forEach(([d, k], i) => {
        const shown = i === 2 || circles;
        curves[i].visible = shown;
        curves[i].geometry.dispose();
        curves[i].geometry.setAttribute('position', new BufferAttribute(circle(p, d, n, k, size), 3));
        curves[i].geometry.boundingBox = curves[i].geometry.boundingSphere = null;
        const tip = scale(d, size / 3);
        arrows[i].set(p, shown ? tip : [0, 0, 0]);
        if (visible && shown) labels.set(`${id}:${i}`, { point: add(p, tip), text: LOOKS[i][0], color: LOOKS[i][1], className: 'vector', offset: [13, -11] });
      });
    },

    frame(pixelSize) {
      contact.frame(pixelSize);
      for (const arrow of arrows) if (arrow.visible) arrow.frame(pixelSize);
    },

    pick: (raycaster, pixelSize) => grab(raycaster, pixelSize, [contact]),
    draggable: () => ['u', 'v'].every((name) => literalValue(current.props[name]) !== null),
    drag: (raycaster) => onSurface(pick(current.props.surface, raycaster)),

    dispose() {
      clearLabels();
      for (const curve of curves) { curve.geometry.dispose(); curve.material.dispose(); }
      for (const each of [...arrows, contact]) each.dispose();
    },
  };
}
