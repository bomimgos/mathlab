/** Scalar fields, vector fields and gradients as document objects. */
import { FormulaField, GradientField, ScalarField, VARIABLES } from '../../math/field.js';

const component = (label, source) => ({ kind: 'expr', label, default: source, locals: VARIABLES, group: 'Formula' });
const shown = (label, group, more) => ({ label, group, display: true, ...more });
const count = (axis, start) => shown(`Arrows along ${axis}`, 'Appearance', { kind: 'number', default: start, min: 1, max: 15, step: 1, integer: true });

const arrows = {
  reach: shown('Box from the origin to', 'Appearance', { kind: 'number', default: 2, min: 0.01, max: 1000, step: 0.5 }),
  nx: count('x', 7),
  ny: count('y', 7),
  nz: count('z', 5),
  length: shown('Arrow length', 'Appearance', { kind: 'enum', default: 'same', options: [['same', 'All the same'], ['strength', 'Shows strength']] }),
};

/** Whether the compiled program still applies: equal text gives the identical tree. */
const reusable = (previous, inputs, names) => previous && names.every((name) => previous.inputs[name] === inputs[name])
  && Object.keys(previous.inputs.parameters).join() === Object.keys(inputs.parameters).join();

const localRows = ({ div, curl }) => [
  { label: 'div F', formula: div, note: 'Rate at which a small drop carried by F grows, per unit of volume' },
  { label: 'curl F', formula: curl, note: 'Axis of spin of a small drop. Its length is twice the rate of turning' },
];

export const scalarFieldType = {
  type: 'fields.scalar',
  title: 'Scalar field',
  valueKind: 'scalarField',
  props: { f: component('f', 'x^2 + y^2 + z^2') },
  compute: (inputs, previous) => new ScalarField(inputs.f, inputs.parameters, reusable(previous, inputs, ['f']) ? previous.value.program : undefined),

  readoutTitle: 'Derivatives',
  readouts(field) {
    const formulas = field.formulas();
    return formulas ? [
      { label: 'grad f', formula: formulas.gradient, note: 'Points the way f grows fastest. Its length is that rate of growth' },
      { label: 'Δf', formula: formulas.laplacian, note: 'The divergence of the gradient: positive where f is below the average around it' },
    ] : [];
  },
};

export const vectorFieldType = {
  type: 'fields.vector',
  title: 'Vector field',
  valueKind: 'field',
  props: { P: component('P', '-y'), Q: component('Q', 'x'), R: component('R', '0'), ...arrows },
  compute: (inputs, previous) => new FormulaField([inputs.P, inputs.Q, inputs.R], inputs.parameters,
    reusable(previous, inputs, ['P', 'Q', 'R']) ? previous.value.program : undefined),

  readoutTitle: 'Derivatives',
  readouts(field) {
    const formulas = field.formulas();
    return formulas ? localRows(formulas) : [];
  },
};

export const gradientType = {
  type: 'fields.gradient',
  title: 'Gradient field',
  valueKind: 'field',
  props: { source: { kind: 'ref', label: 'Scalar field', accepts: 'scalarField', default: null, group: 'Gradient of' }, ...arrows },
  compute: ({ source }) => new GradientField(source),

  readoutTitle: 'Derivatives',
  readouts(field) {
    const formulas = field.formulas();
    if (!formulas) return [];
    const [div, curl] = localRows(formulas);
    return [
      { label: 'F = grad f', formula: formulas.value, note: 'Perpendicular to the level surfaces of f' },
      div, { ...curl, note: 'Always zero: the order of two partial derivatives does not matter' },
    ];
  },
};

export const levelType = {
  type: 'fields.level',
  title: 'Level surface',
  valueKind: 'levelSurface',
  props: {
    source: { kind: 'ref', label: 'Scalar field', accepts: 'scalarField', default: null, group: 'All points where f = c' },
    level: { kind: 'expr', label: 'c', default: '1', group: 'All points where f = c' },
    reach: shown('Box from the origin to', 'Appearance', { kind: 'number', default: 2, min: 0.01, max: 1000, step: 0.5 }),
    cells: shown('Grid cells per side', 'Appearance', { kind: 'number', default: 36, min: 8, max: 80, step: 4, integer: true }),
    color: shown('Colour', 'Appearance', { kind: 'color', default: '#12a6e0' }),
    opacity: shown('Opacity', 'Appearance', { kind: 'number', default: 0.8, min: 0.1, max: 1, step: 0.05 }),
  },
  compute: ({ source, level }) => ({ field: source, level }),
};
