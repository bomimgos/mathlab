/** The tangent line at a point of a graph. The point can be dragged along the curve. */
import { formatNumber } from '../../core/format.js';
import { needGraph } from './expression-type.js';
import { movable, rounded } from './drag.js';
import { parse } from '../../math/parser.js';

const place = (along, at, value) => (along === 'x' ? [at, value] : [value, at]);

function equation({ along, at, value, slope }) {
  const other = along === 'x' ? 'y' : 'x';
  const start = value - slope * at;
  const size = Math.abs(start) < 1e-12 ? '' : ` ${start < 0 ? '−' : '+'} ${formatNumber(Math.abs(start), 5)}`;
  return `${other} = ${formatNumber(slope, 5)} ${along}${size}`;
}

export const tangent = {
  type: 'plane.tangent',
  title: 'Tangent line',
  valueKind: 'tangentLine',
  home: 'plane',
  props: {
    curve: { kind: 'ref', label: 'Curve', accepts: 'curve', default: null },
    at: { kind: 'expr', label: 'At', default: '1' },
    normal: { kind: 'bool', label: 'Show the normal', default: false, display: true, group: 'Look' },
    color: { kind: 'color', label: 'Colour', default: '#e58803', display: true, group: 'Look' },
    width: { kind: 'number', label: 'Thickness', default: 2, min: 0.5, max: 12, step: 0.5, display: true, group: 'Look' },
  },
  initialProps: startOnCurve,
  compute({ curve: source, at }) {
    const curve = needGraph(source, 'A tangent line');
    const [value, slope, bend] = curve.jet(at);
    if (!Number.isFinite(value)) throw new Error('The curve has no point here');
    if (!Number.isFinite(slope)) throw new Error('The curve has no tangent line here');
    return { along: curve.along, at, value, slope, bend };
  },
  readoutTitle: 'Tangent line',
  readouts: (value) => [
    { label: 'Point', value: place(value.along, value.at, value.value) },
    { label: 'Slope', value: value.slope },
    { label: 'Equation', value: equation(value) },
    { label: 'Curvature', value: Math.abs(value.bend) / (1 + value.slope ** 2) ** 1.5 },
  ],
  picture({ object: { props }, value: { along, at, value, slope }, window, selected }) {
    const { color, width } = props;
    // Long enough to leave the window in every direction.
    const reach = (window.x1 - window.x0 + window.y1 - window.y0) * 2;
    const [x, y] = place(along, at, value), [dx, dy] = place(along, 1, slope);
    const through = (a, b) => { const size = reach / Math.hypot(a, b); return Float64Array.of(x - a * size, y - b * size, x + a * size, y + b * size); };
    return [
      { type: 'line', lines: [through(dx, dy)], color, width: width + (selected ? 1 : 0), dash: null },
      ...(props.normal ? [{ type: 'line', lines: [through(-dy, dx)], color, width: 1.5, dash: [6, 5] }] : []),
      { type: 'dot', x, y, radius: selected ? 6.5 : 5.5, color },
    ];
  },
  handles({ object, value, document }) {
    const text = object.props.at;
    const way = movable(document, parse(text), text);
    if (!way) return [];
    const [x, y] = place(value.along, value.at, value.value);
    return [{
      x, y,
      move(to, unitsPerPixel) {
        const next = rounded(to[value.along === 'x' ? 0 : 1], unitsPerPixel);
        return [way.parameter ? { id: way.parameter, patch: { value: next } } : { id: object.id, patch: { at: next } }];
      },
    }];
  },
};

/** Start on the selected curve, or on the first one there is. */
export function startOnCurve({ document, evaluator, selected }) {
  const graphs = document.all().filter(({ type, id }) => document.registry.get(type).valueKind === 'curve' && evaluator.result(id)?.value?.curve?.along);
  return { curve: (graphs.find(({ id }) => id === selected) ?? graphs[0])?.id ?? null };
}
