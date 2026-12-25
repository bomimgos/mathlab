/** The tangent plane at a point of a surface, with the exact local quantities there. */
import { localGeometry } from '../../math/surface.js';
import { dot, isFinite3 } from '../../math/vec3.js';

export const tangentPlaneType = {
  type: 'surfaces.tangentPlane',
  title: 'Tangent plane',
  valueKind: 'tangentFrame',
  props: {
    surface: { kind: 'ref', label: 'Surface', accepts: 'surface', default: null, group: 'Point of contact' },
    u: { kind: 'expr', label: 'u', default: '0', group: 'Point of contact' },
    v: { kind: 'expr', label: 'v', default: '0', group: 'Point of contact' },
    size: { kind: 'number', label: 'Plane size', default: 1.6, min: 0.01, max: 1000, step: 0.1, display: true, group: 'Appearance' },
    color: { kind: 'color', label: 'Colour', default: '#f2b84b', display: true, group: 'Appearance' },
    vectors: { kind: 'bool', label: 'Show r_u, r_v and n', default: true, display: true, group: 'Appearance' },
  },

  compute({ surface, u, v }) {
    const { u: [u0, u1], v: [v0, v1] } = surface.domain;
    if (!surface.contains(u, v)) {
      const name = u < u0 || u > u1 ? 'u' : 'v';
      throw Object.assign(new Error(`${name} is outside the surface's domain`), { prop: name });
    }
    const frame = localGeometry(surface, u, v);
    if (!isFinite3(frame.p)) throw new Error('The surface is undefined at this point');
    return { ...frame, formulas: surface.formulas() };
  },

  readoutTitle: 'At this point',
  readouts(frame) {
    const { formulas } = frame;
    const undefinedHere = 'r_u and r_v do not span a plane at this point, so this parametrization has no tangent plane here';
    const smooth = frame.regular && frame.K === null ? 'The second derivatives are undefined here' : undefined;
    return [
      { label: 'r', value: frame.p, note: 'Point of contact' },
      { label: 'r_u', value: frame.ru, formula: formulas?.ru, note: 'Velocity along the surface as u increases' },
      { label: 'r_v', value: frame.rv, formula: formulas?.rv, note: 'Velocity along the surface as v increases' },
      { label: 'n', value: frame.n, note: frame.regular ? 'Unit normal, r_u × r_v scaled to length 1' : undefinedHere },
      { label: 'n · x', value: frame.regular ? dot(frame.n, frame.p) : null, note: 'The tangent plane is every point x where n · x has this value' },
      { label: '|r_u × r_v|', value: frame.area, note: 'Area stretch: how much surface a small patch of the (u, v) domain covers' },
      { label: 'E', value: frame.E, formula: formulas?.E, note: 'r_u · r_u. E, F and G together measure lengths within the surface' },
      { label: 'F', value: frame.F, formula: formulas?.F, note: 'r_u · r_v' },
      { label: 'G', value: frame.G, formula: formulas?.G, note: 'r_v · r_v' },
      { label: 'K', value: frame.K, note: smooth ?? 'Gaussian curvature: positive on a bowl, negative on a saddle' },
      { label: 'H', value: frame.H, note: smooth ?? 'Mean curvature: average bending. Its sign follows the direction of n' },
    ];
  },
};
