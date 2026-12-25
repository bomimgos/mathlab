/** Settings and measurements shared by every type whose value is a polyhedron. */
import { measure } from '../math/polyhedron.js';

export const solidLook = {
  angles: { kind: 'bool', label: 'Show missing angles', default: false, display: true, group: 'Appearance' },
  opacity: { kind: 'number', label: 'Opacity', default: 1, min: 0.1, max: 1, step: 0.05, display: true, group: 'Appearance' },
};

const degrees = (angle) => `${String(Number(((angle * 180) / Math.PI).toFixed(4))).replace('-', '−')}°`;

export function solidReadouts(value) {
  const { vertices, edges, faces, chi, total, area, volume } = measure(value);
  const sizes = [...Map.groupBy(value.faces, (face) => face.length)].sort(([a], [b]) => a - b).map(([sides, list]) => `${list.length} with ${sides} sides`);
  return [
    { label: 'V', value: vertices, note: 'Corners' },
    { label: 'E', value: edges, note: 'Edges' },
    { label: 'F', value: faces, note: `Faces: ${sizes.length > 4 ? `${sizes.length} different sizes` : sizes.join(', ')}` },
    { label: 'V − E + F', value: chi, note: chi === 2 ? 'Euler’s formula: 2 for every polyhedron without holes' : 'Not 2, because there is a hole. Each hole lowers it by 2' },
    { label: 'missing', value: degrees(total), note: `Angle missing at all corners together. Always 360° times V − E + F, which is ${degrees(2 * Math.PI * chi)}` },
    { label: 'area', value: area, note: 'Of the surface' },
    { label: 'volume', value: volume, note: '' },
  ];
}
