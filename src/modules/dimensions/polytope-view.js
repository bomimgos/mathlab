/** Draws the shadow of a polytope. Colour shows the coordinate that the shadow hides. */
import { Color, Group } from 'three';
import { literalValue } from '../../core/literal.js';
import { paintSigned } from '../../render/colors.js';
import { Faces } from '../../render/faces.js';
import { Dots, Rods } from '../../render/marks.js';
import { dragToTurn } from './drag-to-turn.js';

const MOST_NAMES = 130;
const FILL = new Color('#ffd35c');

export function createPolytopeView({ id, labels }) {
  const rods = new Rods(), dots = new Dots(), faces = new Faces();
  const group = new Group().add(faces);
  const turn = dragToTurn((props) => literalValue(props.size) || 2);
  let value = null;
  let named = 0;

  function clearLabels() {
    for (let i = 0; i < named; i++) labels.delete(`${id}:${i}`);
    named = 0;
  }

  function rebuild() {
    const { points, edges, hidden, filled } = value;
    const ends = edges.map(([a, b]) => (hidden[a] + hidden[b]) / 2), many = edges.length > 300;
    const strong = Math.max(...hidden.map(Math.abs)) || 1;
    const tints = (list) => { const paint = paintSigned(list, strong); return list.map((_, i) => new Color(paint[3 * i], paint[3 * i + 1], paint[3 * i + 2])); };
    const edgeTints = tints(ends), dotTints = tints(hidden);
    rods.set(edges.map(([a, b], e) => ({ from: points[a], to: points[b], color: edgeTints[e], pixels: many ? 1.5 : 2.5 })), group);
    dots.set(many ? [] : points.map((point, i) => ({ point, color: dotTints[i], pixels: 4.5 })), group);
    faces.visible = filled.length > 0;
    faces.set(filled.map((face) => face.map((i) => points[i])), filled.map(() => FILL));
    faces.style(0.35, false);
  }

  return {
    object3D: group,

    update(state) {
      const { object, value: next, visible } = state;
      turn.update(state);
      if (next !== value) { value = next; rebuild(); }
      clearLabels();
      if (!visible || !object.props.names || value.points.length > MOST_NAMES) return;
      value.points.forEach((point, i) => labels.set(`${id}:${i}`, { point, text: value.names[i], color: '#aeb6c1', offset: [9, -10] }));
      named = value.points.length;
    },

    frame(pixelSize) { rods.frame(pixelSize); dots.frame(pixelSize); },

    pick(raycaster, pixelSize) {
      return turn.picked(dots.pick(raycaster, pixelSize, 9) ?? rods.pick(raycaster, pixelSize) ?? (faces.visible ? faces.hit(raycaster) : null));
    },
    draggable: () => turn.draggable(),
    drag: (raycaster) => turn.drag(raycaster),

    dispose() {
      clearLabels();
      for (const each of [rods, dots, faces]) each.dispose();
    },
  };
}
