/** The area between a graph and an axis or another graph, exactly or by the sums that lead to the integral. */
import { refine, quadrature } from '../../math/integrate.js';
import { parse } from '../../math/parser.js';
import { needGraph } from './expression-type.js';
import { movable, rounded } from './drag.js';
import { startOnCurve } from './tangent-type.js';

const LEVELS = [8, 16, 32, 64, 128, 256, 512, 1024];

/** Where each strip takes its height from: this is all that tells the sums apart. */
const SAMPLE = { left: 0, middle: 0.5, right: 1 };

function strips(gap, from, to, count, method) {
  const step = (to - from) / count;
  const edges = Float64Array.from({ length: count + 1 }, (_, i) => from + i * step);
  if (method === 'trapezoid') {
    const heights = gap(edges);
    return Array.from({ length: count }, (_, i) => ({ from: edges[i], to: edges[i + 1], heights: [heights[i], heights[i + 1]] }));
  }
  const heights = gap(Float64Array.from({ length: count }, (_, i) => from + (i + SAMPLE[method]) * step));
  return Array.from(heights, (height, i) => ({ from: edges[i], to: edges[i + 1], heights: [height, height] }));
}

export const area = {
  type: 'plane.area',
  title: 'Area under a curve',
  valueKind: 'area',
  home: 'plane',
  props: {
    curve: { kind: 'ref', label: 'Curve', accepts: 'curve', default: null },
    second: { kind: 'ref', label: 'Down to', accepts: 'curve', default: null, optional: true, none: 'The axis' },
    from: { kind: 'expr', label: 'From', default: '0' },
    to: { kind: 'expr', label: 'To', default: '2' },
    method: { kind: 'enum', label: 'Show', default: 'exact', options: [['exact', 'The area'], ['left', 'Left rectangles'], ['middle', 'Middle rectangles'], ['right', 'Right rectangles'], ['trapezoid', 'Trapezoids']], group: 'Sum' },
    count: { kind: 'number', label: 'How many', default: 8, min: 1, max: 500, integer: true, group: 'Sum' },
    color: { kind: 'color', label: 'Colour', default: '#02b999', display: true, group: 'Look' },
    fill: { kind: 'number', label: 'Shading', default: 0.3, min: 0, max: 1, step: 0.05, display: true, group: 'Look' },
  },
  initialProps: startOnCurve,
  uses: ({ method }) => ({ count: method !== 'exact' }),
  compute({ curve: source, second, from, to, method, count }) {
    const curve = needGraph(source, 'An area');
    const base = second && needGraph(second, 'An area');
    if (base && base.along !== curve.along) throw new Error('Both curves have to be graphs over the same axis');
    const gap = (at) => {
      const top = curve.column(at)[0];
      if (!base) return top;
      const low = base.column(at)[0];
      return Float64Array.from(top, (value, i) => value - low[i]);
    };
    const { signed, size } = refine(LEVELS, (parts) => {
      const { nodes, weights } = quadrature([from, to], parts);
      const values = gap(nodes);
      let total = 0, scale = 0;
      values.forEach((value, i) => { total += value * weights[i]; scale += Math.abs(value * weights[i]); });
      return { signed: [total, scale], size: [scale, scale] };
    });
    const pieces = method === 'exact' ? null : strips(gap, from, to, count, method);
    const sum = pieces?.reduce((total, { from: a, to: b, heights }) => total + ((b - a) * (heights[0] + heights[1])) / 2, 0);
    return { curve, base, from, to, signed, size, pieces, sum };
  },
  readoutTitle: 'Area',
  readouts({ curve, signed, size, pieces, sum }) {
    const unsure = signed.settled ? '' : 'This did not settle, so the true value may be infinite.';
    return [
      { label: 'Integral', value: signed.value, note: unsure || `Parts below ${curve.along === 'x' ? 'the lower edge' : 'the left edge'} count as negative.` },
      { label: 'Total area', value: size.value },
      ...(pieces ? [{ label: 'This sum', value: sum }, { label: 'Off by', value: sum - signed.value }] : []),
    ];
  },
  picture({ object: { props }, value: { curve, base, from, to, pieces }, window, selected }) {
    const { color, fill } = props;
    const flat = (at, value) => (curve.along === 'x' ? [at, value] : [value, at]);
    const low = (at) => (base ? base.column(Float64Array.of(at))[0][0] : 0);
    if (pieces) {
      const areas = pieces.filter(({ heights }) => heights.every(Number.isFinite)).map(({ from: a, to: b, heights }) => {
        const middle = low((a + b) / 2);
        const [la, lb] = heights[0] === heights[1] ? [middle, middle] : [low(a), low(b)];
        return Float64Array.from([...flat(a, la), ...flat(a, la + heights[0]), ...flat(b, lb + heights[1]), ...flat(b, lb)]);
      });
      const outlines = areas.map((each) => Float64Array.from([...each, each[0], each[1]]));
      return [{ type: 'area', areas, color, alpha: fill }, { type: 'line', lines: outlines, color, width: 1, dash: null }];
    }
    // The curve inside the window, joined to its base going back.
    const [a, b] = [Math.min(from, to), Math.max(from, to)];
    const [w0, w1] = curve.along === 'x' ? [window.x0, window.x1] : [window.y0, window.y1];
    const start = Math.max(a, w0), end = Math.min(b, w1);
    const areas = [];
    if (start < end) {
      const at = Float64Array.from({ length: 401 }, (_, i) => start + ((end - start) * i) / 400);
      const top = curve.column(at)[0], bottom = base ? base.column(at)[0] : new Float64Array(at.length);
      let run = [];
      const flush = () => {
        if (run.length > 1) areas.push(Float64Array.from([...run.flatMap((i) => flat(at[i], top[i])), ...run.toReversed().flatMap((i) => flat(at[i], bottom[i]))]));
        run = [];
      };
      at.forEach((_, i) => (Number.isFinite(top[i]) && Number.isFinite(bottom[i]) ? run.push(i) : flush()));
      flush();
    }
    const edge = (x) => { const value = curve.column(Float64Array.of(x))[0][0]; return Number.isFinite(value) ? [Float64Array.from([...flat(x, low(x)), ...flat(x, value)])] : []; };
    return [{ type: 'area', areas, color, alpha: fill }, { type: 'line', lines: [...edge(from), ...edge(to)], color, width: selected ? 2.5 : 1.5, dash: null }];
  },
  handles({ object, value, document }) {
    return ['from', 'to'].flatMap((prop) => {
      const text = object.props[prop];
      const way = movable(document, parse(text), text);
      if (!way) return [];
      const at = value[prop], height = value.base ? value.base.column(Float64Array.of(at))[0][0] : 0;
      const upright = value.curve.along === 'x';
      return [{
        x: upright ? at : height, y: upright ? height : at, color: object.props.color,
        move(to, unitsPerPixel) {
          const next = rounded(to[upright ? 0 : 1], unitsPerPixel);
          return [way.parameter ? { id: way.parameter, patch: { value: next } } : { id: object.id, patch: { [prop]: next } }];
        },
      }];
    });
  },
};
