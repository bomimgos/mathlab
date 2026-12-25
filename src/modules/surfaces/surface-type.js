/** The parametric surface as a document object: its properties and how its value is computed. */
import { ParametricSurface } from '../../math/surface.js';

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
    color: { kind: 'color', label: 'Colour', default: '#5b8def', display: true, group: 'Appearance' },
    opacity: { kind: 'number', label: 'Opacity', default: 1, min: 0.1, max: 1, step: 0.05, display: true, group: 'Appearance' },
    lines: { kind: 'bool', label: 'Show u and v lines', default: true, display: true, group: 'Appearance' },
    resolution: { kind: 'number', label: 'Grid cells per side', default: 128, min: 8, max: 400, step: 8, integer: true, display: true, group: 'Appearance' },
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
};

const format = (x) => String(Number(x.toPrecision(4)));
