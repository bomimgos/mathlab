/** Curvature over a whole surface, and what it adds up to. */
import { gaussBonnet } from '../../math/curvature.js';

export const mapType = {
  type: 'curvature.map',
  title: 'Curvature map',
  valueKind: 'curvatureMap',
  props: {
    surface: { kind: 'ref', label: 'Surface', accepts: 'surface', default: null, group: 'Curvature of' },
    show: {
      kind: 'enum', label: 'Colour by', default: 'K', display: true, group: 'Appearance',
      options: [['K', 'Gaussian, K'], ['H', 'Mean, H'], ['k1', 'Largest, k1'], ['k2', 'Smallest, k2']],
    },
    crosses: { kind: 'number', label: 'Directions per side', default: 14, min: 0, max: 40, step: 2, integer: true, display: true, group: 'Appearance' },
    opacity: { kind: 'number', label: 'Opacity', default: 1, min: 0.1, max: 1, step: 0.05, display: true, group: 'Appearance' },
  },
  /** The sums are for the panel only, so they are worked out when it asks for them. The picture does not wait. */
  compute({ surface }) {
    let sums;
    return { surface, get sums() { return (sums ??= gaussBonnet(surface)); } };
  },

  readoutTitle: 'What it adds up to',
  readouts({ sums: { chi, area, total, edge, corners, tips, seams, closed } }) {
    const parts = [total, edge, corners, tips, seams];
    const rows = [row('∫∫ K dA', total, 'Total Gaussian curvature')];
    if (!closed && edge.value !== 0) rows.push(row('∫ k_g ds', edge, 'Turning along the edge, as felt within the surface'));
    if (corners.value !== 0) rows.push(row('corners', corners, 'Turning at the corners of the edge: π minus the angle inside'));
    if (tips.value !== 0) rows.push(row('tips', tips, 'Curvature concentrated in a point: 2π minus the angle around it'));
    if (Math.abs(seams.value) > 1e-6) rows.push(row('seam', seams, 'Turning along a crease where two sides of the domain meet'));
    const sum = parts.reduce((s, part) => s + part.value, 0);
    const known = parts.every((part) => part.value !== null), settled = parts.every((part) => part.settled);
    const agrees = known && Math.abs(sum - 2 * Math.PI * chi) < 1e-4;
    rows.push(
      { label: 'χ', value: chi, note: `Euler characteristic, by counting vertices, edges and faces. 2πχ = ${short(2 * Math.PI * chi)}` },
      {
        label: 'sum', value: known ? sum : null,
        note: agrees ? 'Equal to 2πχ, however the surface is bent. This is the Gauss–Bonnet theorem'
          : settled ? 'Not equal to 2πχ, so the surface has creases or tips inside, where K is undefined' : 'Curvature changes too sharply here for a reliable sum',
      },
      row('area', area, 'Area of the surface'),
    );
    return rows;
  },
};

const short = (x) => String(Number(x.toPrecision(6))).replace('-', '−');

function row(label, { value, error, settled }, note) {
  if (value === null) return { label, value, note: 'Undefined in places' };
  return settled ? { label, value, note } : { label, value: Number(value.toPrecision(3)), note: `Only a rough estimate, off by about ${error.toPrecision(1)}` };
}
