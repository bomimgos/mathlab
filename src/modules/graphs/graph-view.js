/** Draws a graph: dots, lines and names. */
import { Color, Group } from 'three';
import { components, neighbours } from '../../math/graph.js';
import { spectrum } from '../../math/layout.js';
import { paintSigned, strengthColor } from '../../render/colors.js';
import { Lines } from '../../render/lines.js';
import { Dots } from '../../render/marks.js';
import { hue } from './looks.js';

const MOST_NAMES = 60; // more would cover the picture

function vertexColors(graph, show) {
  if (show === 'degree') {
    const degrees = neighbours(graph).map((list) => list.length), least = Math.min(...degrees), most = Math.max(...degrees);
    return degrees.map((degree) => new Color(...strengthColor(most > least ? (degree - least) / (most - least) : 0.5)));
  }
  if (show === 'vibration' && graph.names.length > 1) {
    const vector = spectrum(graph).vectors[1];
    const paint = paintSigned(vector, Math.max(...vector.map(Math.abs)));
    return graph.names.map((_, i) => new Color(paint[3 * i], paint[3 * i + 1], paint[3 * i + 2]));
  }
  // The largest piece gets the first colour, so that a growing one keeps it.
  const { piece, count } = components(graph);
  const sizes = Array.from({ length: count }, () => 0);
  for (const k of piece) sizes[k]++;
  const order = [...sizes.keys()].sort((i, j) => sizes[j] - sizes[i] || i - j), rank = [];
  order.forEach((k, i) => { rank[k] = i; });
  return piece.map((k) => new Color(sizes[k] === 1 && count > 1 ? '#7d8794' : hue(rank[k])));
}

export function createGraphView({ id, labels }) {
  const lines = new Lines({ vertexColors: true, transparent: true, opacity: 0.6 });
  const dots = new Dots();
  const group = new Group().add(lines);
  let shown = {};
  let named = 0;

  function clearLabels() {
    for (let i = 0; i < named; i++) labels.delete(`${id}:${i}`);
    named = 0;
  }

  return {
    object3D: group,

    update({ object: { props: { show, numbers } }, value: graph, selected, visible }) {
      if (graph !== shown.graph || show !== shown.show || selected !== shown.selected) {
        const colors = vertexColors(graph, show);
        const ends = graph.edges.flat();
        lines.set(ends.map((i) => graph.points[i]), ends.map((i) => colors[i].toArray()));
        dots.set(graph.points.map((point, i) => ({ point, color: colors[i], pixels: selected ? 5.5 : 4.5 })), group);
        shown = { graph, show, selected };
      }
      clearLabels();
      if (visible && numbers && graph.names.length <= MOST_NAMES) {
        graph.names.forEach((text, i) => labels.set(`${id}:${i}`, { point: graph.points[i], text, color: '#aeb6c1', offset: [9, -10] }));
        named = graph.names.length;
      }
    },

    frame: (pixelSize) => dots.frame(pixelSize),

    pick(raycaster, pixelSize) {
      const dot = dots.pick(raycaster, pixelSize);
      if (dot) return { ...dot, vertex: dot.index };
      raycaster.params.Line.threshold = 4 * pixelSize(group.position);
      const [hit] = raycaster.intersectObject(lines, false);
      return hit ? { distance: hit.distance, point: hit.point.toArray() } : null;
    },

    dispose() {
      clearLabels();
      lines.dispose();
      dots.dispose();
    },
  };
}
