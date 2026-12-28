/** Colours a surface by curvature and marks the principal directions with small crosses. */
import { BufferAttribute, BufferGeometry, Color, Group, LineBasicMaterial, LineSegments } from 'three';
import { curvatures, frameAt, principal } from '../../math/curvature.js';
import { tessellate } from '../../math/surface.js';
import { percentile, signNames } from '../../render/colors.js';
import { PaintedSurface } from '../../render/painted-surface.js';

const CELLS = 128; // the starting value for surfaces, so that both can share one set of samples
const SAMPLES = CELLS / 2; // second derivatives cost the most, and colours between these points are interpolated
const FIRST = new Color('#fff3c4').toArray(), SECOND = new Color('#1b1f27').toArray();
const NAMES = { K: 'K', H: 'H', k1: 'k_1', k2: 'k_2' };

const ticks = ([low, high]) => Float64Array.from({ length: SAMPLES + 1 }, (_, i) => (i === SAMPLES ? high : low + ((high - low) * i) / SAMPLES));

/** Where the parametrization collapses, take the value next to it, so that a pole is not a grey dot. */
function fillCollapsedSides(values) {
  const width = SAMPLES + 1;
  for (const [side, inside] of [[0, 1], [SAMPLES, SAMPLES - 1]]) {
    for (let i = 0; i < width; i++) {
      if (Number.isNaN(values[side * width + i])) values[side * width + i] = values[inside * width + i];
      if (Number.isNaN(values[i * width + side])) values[i * width + side] = values[i * width + inside];
    }
  }
}

/** Values on the grid twice as fine: averages of the two or four nearest ones. */
function halfway(coarse) {
  const width = SAMPLES + 1;
  const fine = new Float64Array((CELLS + 1) ** 2);
  for (let j = 0, at = 0; j <= CELLS; j++) {
    const low = (j >> 1) * width, high = ((j + 1) >> 1) * width;
    for (let i = 0; i <= CELLS; i++, at++) {
      const left = i >> 1, right = (i + 1) >> 1;
      fine[at] = (coarse[low + left] + coarse[low + right] + coarse[high + left] + coarse[high + right]) / 4;
    }
  }
  return fine;
}

export function createMapView({ id, labels }) {
  const painted = new PaintedSurface();
  const crosses = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ vertexColors: true }));
  crosses.frustumCulled = false;
  const group = new Group().add(painted, crosses);
  let shown = {};
  let caption = '';

  function repaint(surface, show) {
    const mesh = tessellate(surface, CELLS, CELLS);
    const { K, H } = curvatures(surface.sample(ticks(surface.domain.u), ticks(surface.domain.v), 2));
    const root = (i) => Math.sqrt(Math.max(0, H[i] * H[i] - K[i]));
    const coarse = show === 'K' ? K : show === 'H' ? H : H.map((h, i) => (show === 'k1' ? h + root(i) : h - root(i)));
    fillCollapsedSides(coarse);
    const values = halfway(coarse);
    const strong = percentile(values, 0.96);
    // Rounding must not be coloured: compare with the size of the surface, whose own curvature is about 1 / size.
    let size = 0;
    for (const x of mesh.positions) if (Math.abs(x) > size) size = Math.abs(x);
    size ||= 1;
    const flat = strong < 1e-9 / (show === 'K' ? size * size : size);
    painted.paint(mesh, surface.domain, values, flat ? Infinity : strong);
    caption = flat ? `${NAMES[show]} = 0 everywhere` : `${NAMES[show]}: ${signNames().high} for positive, ${signNames().low} for negative, full colour from ±${Number(strong.toPrecision(2))}`;
  }

  function drawCrosses(surface, perSide) {
    const { u: [u0, u1], v: [v0, v1] } = surface.domain;
    const du = (u1 - u0) / perSide, dv = (v1 - v0) / perSide;
    const middles = (low, step) => Float64Array.from({ length: perSide }, (_, i) => low + (i + 0.5) * step);
    const sample = surface.sample(middles(u0, du), middles(v0, dv), 2);
    const points = [], colors = [];
    for (let i = 0; i < perSide * perSide; i++) {
      const frame = frameAt(sample, i);
      if (!frame) continue;
      const { directions, umbilic } = principal(frame);
      if (umbilic) continue; // every direction is principal, so none is marked
      const reach = 0.32 * Math.min(Math.sqrt(frame.E) * du, Math.sqrt(frame.G) * dv);
      directions.forEach((d, k) => {
        for (const side of [-1, 1]) {
          points.push(...frame.p.map((x, a) => x + side * reach * d[a]));
          colors.push(...(k ? SECOND : FIRST));
        }
      });
    }
    crosses.geometry.dispose();
    crosses.geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
    crosses.geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
    crosses.geometry.boundingBox = crosses.geometry.boundingSphere = null;
  }

  return {
    object3D: group,

    update({ object: { props }, value: { surface }, selected, visible }) {
      const { show, crosses: perSide } = props;
      if (surface !== shown.surface || show !== shown.show) repaint(surface, show);
      if (surface !== shown.surface || perSide !== shown.perSide) drawCrosses(surface, perSide);
      shown = { surface, show, perSide };
      painted.style(props.opacity, selected);
      labels.delete(id);
      if (visible && selected) labels.set(id, { point: painted.top(), text: caption, color: '#c9ced6', className: 'legend', offset: [0, -30] });
    },

    pick: (raycaster) => painted.hit(raycaster),

    dispose() {
      labels.delete(id);
      for (const each of [painted, crosses.geometry, crosses.material]) each.dispose();
    },
  };
}
