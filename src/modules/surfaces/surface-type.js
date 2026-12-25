/** The parametric surface as a document object: its properties and how its value is computed. */
import { ParametricSurface } from '../../math/surface.js';
import { surfaceAppearance } from '../../render/surface-props.js';

const coordinate = (name, source) => ({
  kind: 'expr', label: name, default: source, locals: ['u', 'v'], group: 'r(u, v)',
});
const bound = (label, source) => ({ kind: 'expr', label, default: source, group: 'Domain' });

export const surfaceType = {
  type: 'surfaces.parametric',
  title: 'Surface',
  valueKind: 'surface',
  props: {
    x: coordinate('x', 'u'),
    y: coordinate('y', 'v'),
    z: coordinate('z', '0'),
    uMin: bound('u from', '-2'),
    uMax: bound('u to', '2'),
    vMin: bound('v from', '-2'),
    vMax: bound('v to', '2'),
    ...surfaceAppearance('#5b8def'),
  },

  compute({ x, y, z, uMin, uMax, vMin, vMax, parameters }, previous) {
    for (const [name, low, high, prop] of [['u', uMin, uMax, 'uMax'], ['v', vMin, vMax, 'vMax']]) {
      if (low >= high) throw Object.assign(new Error(`${name} must end after it starts (${format(low)} to ${format(high)})`), { prop });
    }
    // Equal text parses to the identical tree, so comparing trees tells whether the compiled program
    // still applies. Dragging a slider changes numbers only and never recompiles.
    const before = previous?.inputs;
    const reusable = before && before.x === x && before.y === y && before.z === z
      && Object.keys(before.parameters).join() === Object.keys(parameters).join();
    return new ParametricSurface([x, y, z], { u: [uMin, uMax], v: [vMin, vMax] }, parameters,
      reusable ? previous.value.program : undefined);
  },

  readoutTitle: 'Derivatives',
  readouts(surface) {
    const formulas = surface.formulas();
    if (!formulas) return [];
    return [
      { label: 'r_u', formula: formulas.ru, note: 'Velocity along the surface as u increases' },
      { label: 'r_v', formula: formulas.rv, note: 'Velocity along the surface as v increases' },
      { label: 'r_u × r_v', formula: formulas.normal, note: 'Perpendicular to both. Its length is the area stretch' },
      { label: 'E', formula: formulas.E, note: 'r_u · r_u' },
      { label: 'F', formula: formulas.F, note: 'r_u · r_v, zero where the u and v lines cross at right angles' },
      { label: 'G', formula: formulas.G, note: 'r_v · r_v' },
    ];
  },
};

const format = (x) => String(Number(x.toPrecision(4)));
