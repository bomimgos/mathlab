/** The flux of a vector field through any surface, with both sides of the matching integral theorem. */
import { boundary } from '../../math/boundary.js';
import { fluxIntegrals } from '../../math/flux.js';

export const fluxType = {
  type: 'fields.flux',
  title: 'Flux',
  valueKind: 'flux',
  props: {
    field: { kind: 'ref', label: 'Vector field', accepts: 'field', default: null, group: 'Flow of' },
    surface: { kind: 'ref', label: 'Surface', accepts: 'surface', default: null, group: 'Flow of' },
    flip: { kind: 'bool', label: 'Reverse n', default: false, group: 'Flow of' },
    arrows: { kind: 'number', label: 'Arrows per side', default: 12, min: 0, max: 30, step: 1, integer: true, display: true, group: 'Appearance' },
    opacity: { kind: 'number', label: 'Opacity', default: 1, min: 0.1, max: 1, step: 0.05, display: true, group: 'Appearance' },
  },

  compute({ field, surface, flip }) {
    const sign = flip ? -1 : 1, shape = boundary(surface);
    let integrals;
    // The integrals are for the panel only, so they are worked out when it asks for them. The picture does not wait.
    return { ...shape, surface, field, sign, get integrals() { return (integrals ??= integrate(surface, field, sign, shape)); } };
  },

  readoutTitle: 'Integrals',
  readouts({ oneSided, closed, integrals: { area, flux, curl, circulation, volume, div } }) {
    const areaRow = row('area', area, 'Area of the surface', 'The surface is undefined in places');
    if (oneSided) return [{ label: 'flux', value: null, note: 'This surface has only one side, so “through” has no direction and flux has no meaning' }, areaRow];
    const rows = [row('∫∫ F · n dS', flux, 'Flux: flow along n, minus flow against it', 'F or the surface is undefined in places')];
    if (closed) {
      rows.push(
        row('∫∫∫ div F dV', div, matches(flux, div)
          ? 'The same as the flux: whatever flows out is produced inside'
          : 'Differs from the flux, so F must be undefined somewhere inside. The divergence theorem needs F at every point there', 'F is undefined in places inside'),
        row('volume', { ...volume, value: volume.value && Math.abs(volume.value) }, 'Volume inside', ''),
      );
    } else {
      rows.push(
        row('∫∫ curl F · n dS', curl, 'Flux of the curl: all the small spins added up', 'The derivatives of F are undefined in places'),
        row('∫ F · dr', circulation, matches(curl, circulation)
          ? 'Circulation around the edge. The same number: spins inside cancel against their neighbours'
          : 'Differs from the flux of the curl, so F must be undefined somewhere on the surface', 'F is undefined in places on the edge'),
      );
    }
    return [...rows, areaRow];
  },
};

function integrate(surface, field, sign, shape) {
  const result = fluxIntegrals(surface, field, shape);
  // Turning n round changes the sign of everything that depends on a direction.
  const turned = Object.fromEntries(['flux', 'curl', 'circulation', 'div'].filter((name) => result[name])
    .map((name) => [name, { ...result[name], value: result[name].value && sign * result[name].value }]));
  return { ...result, ...turned };
}

/** Whether two integrals agree. When either has not settled there is no evidence that they differ. */
export function matches(a, b) {
  if (!a.settled || !b.settled) return true;
  return Math.abs(a.value - b.value) <= 1e-5 * Math.max(a.scale, b.scale);
}

function row(label, { value, error, settled }, note, undefinedNote) {
  if (value === null) return { label, value, note: undefinedNote };
  if (settled) return { label, value, note };
  return { label, value: Number(value.toPrecision(3)), note: `Only a rough estimate, off by about ${error.toPrecision(1)}: F changes too sharply here` };
}
