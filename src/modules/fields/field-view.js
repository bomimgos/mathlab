/** Draws a vector field as arrows on a grid. Colour shows strength. */
import { percentile, strengthColor, strengthNames } from '../../render/colors.js';
import { ArrowSet } from '../../render/shapes.js';

export function createFieldView({ id, labels }) {
  const arrows = new ArrowSet();
  let field = null;
  let settings = null;
  let range = [0, 0];

  function rebuild({ reach, nx, ny, nz, length }) {
    const ticks = (n) => Array.from({ length: n }, (_, i) => (n === 1 ? 0 : -reach + (2 * reach * i) / (n - 1)));
    const points = ticks(nz).flatMap((z) => ticks(ny).flatMap((y) => ticks(nx).map((x) => [x, y, z])));
    const F = field.sample(...[0, 1, 2].map((a) => Float64Array.from(points, (p) => p[a])));
    const sizes = points.map((_, i) => Math.hypot(F[0][0][i], F[1][0][i], F[2][0][i]));
    const strong = percentile(sizes, 0.95) || 1;
    const finite = sizes.filter(Number.isFinite);
    range = finite.length ? [Math.min(...finite), Math.max(...finite)] : null;
    const cell = (2 * reach) / Math.max(1, Math.max(nx, ny, nz) - 1);
    arrows.set(points.flatMap((p, i) => {
      if (!(sizes[i] > 1e-12 * strong) || sizes[i] === Infinity) return [];
      const strength = Math.min(1, sizes[i] / strong);
      const drawn = Math.min(cell, reach) * 0.8 * (length === 'same' ? 1 : strength) / sizes[i];
      const vector = [0, 1, 2].map((a) => F[a][0][i] * drawn);
      return [{ point: p.map((x, a) => x - vector[a] / 2), vector, color: strengthColor(strength) }];
    }));
  }

  return {
    object3D: arrows,

    update({ object: { props }, value, selected, visible }) {
      if (value !== field || props !== settings) {
        field = value;
        settings = props;
        rebuild(props);
      }
      labels.delete(id);
      if (!selected || !visible) return;
      const text = range ? `|F| from ${formatStrength(range[0])} (${strengthNames().low}) to ${formatStrength(range[1])} (${strengthNames().high})` : 'F is undefined at every arrow';
      labels.set(id, { point: [0, 0, props.nz > 1 ? props.reach : 0], text, color: '#c9ced6', className: 'legend', offset: [0, -44] });
    },

    pick(raycaster) {
      const [hit] = raycaster.intersectObject(arrows, true);
      return hit ? { distance: hit.distance, point: hit.point.toArray() } : null;
    },

    dispose() {
      labels.delete(id);
      arrows.dispose();
    },
  };
}

const formatStrength = (x) => String(Number(x.toPrecision(3)));
