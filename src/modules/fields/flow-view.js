/** Draws flow lines, with heads that show the direction and two markers that move the row of starting points. */
import { BufferAttribute, BufferGeometry, Group, LineBasicMaterial, LineSegments } from 'three';
import { literalValue } from '../../core/literal.js';
import { roughBounds } from '../../render/bounds.js';
import { strengthColor } from '../../render/colors.js';
import { grab, moveFacing, roundedText } from '../../render/handles.js';
import { ArrowSet, Dot } from '../../render/shapes.js';

const ENDS = [['x', 'y', 'z'], ['x2', 'y2', 'z2']];

export function createFlowView() {
  const geometry = new BufferGeometry();
  const curves = new LineSegments(geometry, new LineBasicMaterial({ vertexColors: true }));
  curves.frustumCulled = false;
  const heads = new ArrowSet({ pixels: 13 });
  const ends = [new Dot('#ffffff', 6), new Dot('#c9ced6', 5)];
  const group = new Group().add(curves, heads, ...ends);
  let current = null;
  let value = null;
  let grabbed = null;

  function rebuild({ lines, time }) {
    const pieces = lines.reduce((total, { points }) => total + points.length / 3 - 1, 0);
    const positions = new Float32Array(6 * pieces), colors = new Float32Array(6 * pieces);
    const arrows = [];
    let used = 0;
    lines.forEach(({ points }, n) => {
      const color = strengthColor(lines.length > 1 ? 0.15 + (0.85 * n) / (lines.length - 1) : 0.9);
      const count = points.length / 3;
      const travelled = [0];
      for (let i = 1; i < count; i++) {
        for (let c = 0; c < 6; c++) {
          positions[used + c] = points[3 * (i - 1) + c];
          colors[used + c] = color[c % 3];
        }
        used += 6;
        const dx = points[3 * i] - points[3 * i - 3], dy = points[3 * i + 1] - points[3 * i - 2], dz = points[3 * i + 2] - points[3 * i - 1];
        travelled.push(travelled[i - 1] + Math.sqrt(dx * dx + dy * dy + dz * dz));
      }
      for (const share of [0.33, 0.72]) {
        const i = travelled.findIndex((s) => s >= share * travelled.at(-1));
        if (i < 1) continue;
        // Time may run backwards, but heads always point the way the field does.
        const vector = [0, 1, 2].map((c) => (points[3 * i + c] - points[3 * i - 3 + c]) * (time < 0 ? -1 : 1));
        arrows.push({ point: points.slice(3 * i, 3 * i + 3), vector, color });
      }
    });
    geometry.dispose();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    geometry.boundingBox = null;
    geometry.boundingSphere = roughBounds(positions);
    heads.set(arrows);
  }

  return {
    object3D: group,

    update({ object, value: next }) {
      current = object;
      if (next !== value) {
        value = next;
        rebuild(value);
        ends[0].position.fromArray(value.seeds[0]);
        ends[1].position.fromArray(value.seeds.at(-1));
        ends[1].visible = value.seeds.length > 1;
      }
      heads.visible = object.props.heads;
    },

    frame(pixelSize) {
      heads.frame(pixelSize);
      for (const end of ends) end.frame(pixelSize);
    },

    pick(raycaster, pixelSize) {
      const marker = grab(raycaster, pixelSize, ends);
      grabbed = marker?.index ?? null;
      if (marker) return marker;
      raycaster.params.Line.threshold = 5 * pixelSize(ends[0].position);
      const [hit] = raycaster.intersectObject(curves, false);
      return hit ? { distance: hit.distance, point: hit.point.toArray() } : null;
    },

    draggable: () => grabbed !== null && ENDS[grabbed].every((prop) => literalValue(current.props[prop]) !== null),
    drag(raycaster) {
      const place = moveFacing(raycaster, ends[grabbed].position);
      return place && Object.fromEntries(ENDS[grabbed].map((prop, i) => [prop, roundedText(place[i])]));
    },

    dispose() {
      geometry.dispose();
      curves.material.dispose();
      heads.dispose();
      for (const end of ends) end.dispose();
    },
  };
}
