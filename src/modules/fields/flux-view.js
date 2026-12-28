/** Paints a surface by how much of a field passes through it, and marks its edge with a direction. */
import { BufferAttribute, BufferGeometry, Group, LineBasicMaterial, LineSegments } from 'three';
import { normalComponent } from '../../math/flux.js';
import { tessellate } from '../../math/surface.js';
import { percentile, signNames } from '../../render/colors.js';
import { PaintedSurface } from '../../render/painted-surface.js';
import { ArrowSet } from '../../render/shapes.js';

const CELLS = 128; // the starting value for surfaces, so that both can share one set of samples
const EDGE = '#ffd35c';
const EDGE_COLOR = [1, 0.66, 0.11];

export function createFluxView({ id, labels }) {
  const painted = new PaintedSurface();
  const edge = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: EDGE }));
  edge.frustumCulled = false;
  const edgeHeads = new ArrowSet({ pixels: 15 });
  const arrows = new ArrowSet();
  const group = new Group().add(painted, edge, edgeHeads, arrows);
  let value = null;
  let perSide = null;

  function repaint() {
    const { surface, field, sign } = value;
    const mesh = tessellate(surface, CELLS, CELLS);
    const through = normalComponent(field, mesh.positions, mesh.normals);
    painted.paint(mesh, surface.domain, through, sign * (percentile(through, 0.98) || 1));
  }

  /** The field itself on the surface, so that its angle to the surface can be seen. */
  function drawArrows() {
    const { surface, field } = value;
    if (!perSide) return arrows.set([]);
    const middle = ([low, high]) => Float64Array.from({ length: perSide }, (_, i) => low + ((high - low) * (i + 0.5)) / perSide);
    const r = surface.sample(middle(surface.domain.u), middle(surface.domain.v)).map((axis) => axis[0]);
    const F = field.sample(...r).map((axis) => axis[0]);
    const sizes = F[0].map((_, i) => Math.hypot(F[0][i], F[1][i], F[2][i]));
    const strong = percentile(sizes, 0.9) || 1;
    const span = Math.max(...r.map((axis) => { const good = axis.filter(Number.isFinite); return Math.max(...good) - Math.min(...good); }));
    const list = [];
    sizes.forEach((size, i) => {
      if (!(size > 1e-9 * strong && size < Infinity) || !r.every((axis) => Number.isFinite(axis[i]))) return;
      const drawn = (0.22 * span * Math.min(1.5, size / strong)) / size;
      list.push({ point: r.map((axis) => axis[i]), vector: F.map((axis) => axis[i] * drawn), color: [0.75, 0.79, 0.85] });
    });
    arrows.set(list);
  }

  function drawEdge() {
    const { edges, sign } = value;
    const lines = edges.map(({ points }) => (sign > 0 ? points : [...points].reverse()));
    const segments = lines.flatMap((points) => points.slice(1).flatMap((p, i) => [...points[i], ...p]));
    edge.geometry.dispose();
    edge.geometry.setAttribute('position', new BufferAttribute(new Float32Array(segments), 3));
    edgeHeads.set(lines.flatMap((points) => [0.25, 0.75].map((share) => {
      const i = Math.floor(share * (points.length - 1));
      return { point: points[i], vector: points[i + 1].map((x, a) => x - points[i][a]), color: EDGE_COLOR };
    })));
  }

  return {
    object3D: group,

    update({ object: { props }, value: next, selected, visible }) {
      const changed = next !== value;
      value = next;
      if (changed) {
        repaint();
        drawEdge();
      }
      if (changed || props.arrows !== perSide) {
        perSide = props.arrows;
        drawArrows();
      }
      painted.style(props.opacity, selected);
      labels.delete(id);
      if (visible && selected && !value.oneSided) labels.set(id, { point: painted.top(), text: `${signNames().high}: along n, ${signNames().low}: against n`, color: '#c9ced6', className: 'legend', offset: [0, -44] });
    },

    frame(pixelSize) { edgeHeads.frame(pixelSize); },

    pick: (raycaster) => painted.hit(raycaster),

    dispose() {
      labels.delete(id);
      for (const each of [painted, edge.geometry, edge.material, edgeHeads, arrows]) each.dispose();
    },
  };
}
