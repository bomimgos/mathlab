/** A surface given by four formulas, seen as its shadow in three dimensions. */
import { positive } from '../../core/checks.js';
import { ShadowSurface } from '../../math/surface4.js';
import { surfaceAppearance } from '../../render/surface-props.js';
import { projectionProps, turnProps, turnsOf } from './turning.js';

const coordinate = (label, source) => ({ kind: 'expr', label, default: source, locals: ['u', 'v'], group: 'r(u, v)' });
const bound = (label, source) => ({ kind: 'expr', label, default: source, group: 'Domain' });
const { color: _, ...look } = surfaceAppearance('#5b8def'); // the hidden coordinate sets the colour

export const surface4Type = {
  type: 'dimensions.surface',
  title: 'Surface in 4D',
  valueKind: 'surface',
  props: {
    x: coordinate('x', 'cos(u)'),
    y: coordinate('y', 'sin(u)'),
    z: coordinate('z', 'cos(v)'),
    w: coordinate('w', 'sin(v)'),
    uMin: bound('u from', '0'), uMax: bound('u to', '2pi'), vMin: bound('v from', '0'), vMax: bound('v to', '2pi'),
    ...turnProps,
    ...projectionProps,
    eye: { kind: 'expr', label: 'Distance', default: '4', group: 'Shadow in three dimensions' },
    ...look,
  },
  uses: ({ projection }) => ({ eye: projection === 'perspective' }),

  compute({ x, y, z, w, uMin, uMax, vMin, vMax, projection, eye, parameters, ...angles }, previous) {
    if (!(uMin < uMax)) throw Object.assign(new Error('u must end after it starts'), { prop: 'uMax' });
    if (!(vMin < vMax)) throw Object.assign(new Error('v must end after it starts'), { prop: 'vMax' });
    const before = previous?.inputs;
    const same = before && Object.entries({ x, y, z, w }).every(([name, tree]) => before[name] === tree)
      && Object.keys(before.parameters).join() === Object.keys(parameters).join();
    return new ShadowSurface([x, y, z, w], { u: [uMin, uMax], v: [vMin, vMax] }, parameters, {
      turns: turnsOf(angles), eye: projection === 'perspective' ? positive(eye, 'eye') : Infinity, program: same ? previous.value.program : undefined,
    });
  },
};
