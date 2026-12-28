/**
 * Parameters: named numbers that any formula can use.
 *
 * A parameter's value is itself a formula, so `b = 2*a` is a parameter that follows another. Only a
 * plain number gets a slider, because dragging a derived value would overwrite its definition.
 */
export const parameter = {
  type: 'parameters.number',
  title: 'Parameter',
  valueKind: 'scalar',
  symbol: true,
  home: 'shared',
  props: {
    value: { kind: 'expr', label: 'Value', default: '1' },
    min: { kind: 'number', label: 'Slider from', default: -5, display: true, group: 'Slider' },
    max: { kind: 'number', label: 'Slider to', default: 5, display: true, group: 'Slider' },
  },
  compute: ({ value }) => value,
};

export function install({ registry }) {
  registry.register(parameter);
}
