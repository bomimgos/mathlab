/** Paints a surface by how much of a field passes through it, and marks its edge with a direction. */
import { BufferAttribute, BufferGeometry, Group, LineBasicMaterial, LineSegments, Mesh } from 'three';
import { normalComponent } from '../../math/flux.js';
import { tessellate } from '../../math/surface.js';
import { roughBounds } from '../../render/bounds.js';
import { paintSigned, percentile } from '../../render/colors.js';
import { ArrowSet } from '../../render/shapes.js';
import { styleSurface, surfaceMaterial } from '../../render/surface-view.js';

const CELLS = 128; // the starting value for surfaces, so that both can share one set of samples
const EDGE = '#ffd35c';
const EDGE_COLOR = [1, 0.66, 0.11];

export function createFluxView({ id, labels }) {
  const geometry = new BufferGeometry();
  const material = surfaceMaterial();
  material.uniforms.usePaint.value = 1;
  // In front of the surface it covers, which is pushed back further.
  material.polygonOffset = false;
  const mesh = new Mesh(geometry, material);
  const edge = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: EDGE }));
  mesh.frustumCulled = edge.frustumCulled = false;
  const edgeHeads = new ArrowSet({ pixels: 15 });
  const arrows = new ArrowSet();
  const group = new Group().add(mesh, edge, edgeHeads, arrows);
  let value = null;
  let perSide = null;

  function repaint() {
    const { surface, field, sign } = value;
    const { positions, normals, indices, parameters } = tessellate(surface, CELLS, CELLS);
    const through = normalComponent(field, positions, normals);
    const strong = percentile(through.map(Math.abs), 0.98) || 1;
    const paint = paintSigned(through, sign * strong);
    geometry.dispose();
    for (const [name, array, size] of [['position', positions, 3], ['normal', normals, 3], ['uv', parameters, 2], ['paint', paint, 3]]) {
      geometry.setAttribute(name, new BufferAttribute(array, size));
    }
    geometry.setIndex(new BufferAttribute(indices, 1));
    geometry.boundingBox = null;
    geometry.boundingSphere = roughBounds(positions);
    const { u, v } = surface.domain;
    material.uniforms.low.value.set(u[0], v[0]);
    material.uniforms.span.value.set(u[1] - u[0], v[1] - v[0]);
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
      styleSurface(material, { opacity: props.opacity, lines: true }, selected);
      labels.delete(id);
      if (visible && selected && !value.oneSided) labels.set(id, { point: topOf(geometry), text: 'orange: along n, blue: against n', color: '#c9ced6', className: 'legend', offset: [0, -44] });
    },

    frame(pixelSize) { edgeHeads.frame(pixelSize); },

    pick(raycaster) {
      const [hit] = raycaster.intersectObject(mesh, false);
      // It lies exactly on the surface, so count it as slightly nearer.
      return hit ? { distance: hit.distance * (1 - 1e-6) - 1e-9, point: hit.point.toArray() } : null;
    },

    dispose() {
      labels.delete(id);
      for (const each of [geometry, material, edge.geometry, edge.material, edgeHeads, arrows]) each.dispose();
    },
  };
}

function topOf(geometry) {
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  return [(min.x + max.x) / 2, (min.y + max.y) / 2, max.z];
}
