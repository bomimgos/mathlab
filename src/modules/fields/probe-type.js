/** A small drop of fluid: what a vector field does close to one point. */
import { curl, divergence } from '../../math/field.js';
import { determinant, exponential } from '../../math/linear.js';
import { isFinite3, length } from '../../math/vec3.js';

const at = (label, value) => ({ kind: 'expr', label, default: value, group: 'Centre' });

export const probeType = {
  type: 'fields.probe',
  title: 'Drop in a field',
  valueKind: 'fieldPoint',
  props: {
    field: { kind: 'ref', label: 'Vector field', accepts: 'field', default: null, group: 'Centre' },
    x: at('x', '1'), y: at('y', '0'), z: at('z', '0'),
    time: { kind: 'expr', label: 'Time', default: '0.4', group: 'Follow the drop for' },
    size: { kind: 'number', label: 'Drop radius', default: 0.35, min: 0.001, max: 100, step: 0.05, display: true, group: 'Appearance' },
    vectors: { kind: 'bool', label: 'Show F and curl F', default: true, display: true, group: 'Appearance' },
    color: { kind: 'color', label: 'Colour', default: '#20c6ea', display: true, group: 'Appearance' },
  },

  compute({ field, x, y, z, time }) {
    const point = [x, y, z];
    const { value, jacobian } = field.at(point);
    if (!isFinite3(value)) throw new Error('The field is undefined at this point');
    const differentiable = jacobian.every(isFinite3);
    const change = differentiable ? exponential(jacobian.map((row) => row.map((entry) => entry * time))) : null;
    return {
      point, value, time, formulas: field.formulas(),
      jacobian: differentiable ? jacobian : null,
      div: differentiable ? divergence(jacobian) : null,
      curl: differentiable ? curl(jacobian) : null,
      change: change?.every(isFinite3) ? change : null, // e^(tJ), or null once it is too large
    };
  },

  readoutTitle: 'At this point',
  readouts({ value, jacobian, div, curl: spin, change, formulas }) {
    const missing = 'The derivatives of F are undefined here';
    return [
      { label: 'F', value, note: 'Velocity of the drop as a whole' },
      { label: 'div F', value: div, formula: formulas?.div, note: jacobian ? 'Growth: the drop’s volume follows e^(t div F)' : missing },
      { label: 'curl F', value: spin, formula: formulas?.curl, note: jacobian ? 'Axis of spin, by the right-hand rule' : missing },
      { label: '|curl F| / 2', value: spin && length(spin) / 2, note: 'Rate of turning, in radians per unit of time' },
      { label: 'volume', value: change && determinant(change), note: 'Volume after this time, compared with the start. The shape uses only the derivatives at the centre' },
      ...(jacobian ?? []).map((row, i) => ({ label: `J_${i + 1}`, value: row, note: i === 2 ? 'Rows of the Jacobian: how F changes from point to point' : '' })),
    ];
  },
};
