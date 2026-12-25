/** Curves that follow a vector field from a row of starting points. */
import { Flow } from '../../math/flow.js';

const from = (label, value) => ({ kind: 'expr', label, default: value, group: 'First starting point' });
const to = (label, value) => ({ kind: 'expr', label, default: value, group: 'Last starting point' });

export const flowType = {
  type: 'fields.flow',
  title: 'Flow lines',
  valueKind: 'flowLines',
  props: {
    field: { kind: 'ref', label: 'Vector field', accepts: 'field', default: null, group: 'Follow' },
    time: { kind: 'expr', label: 'Time', default: '5', group: 'Follow' },
    reach: { kind: 'number', label: 'Stop at distance', default: 8, min: 0.01, max: 1e6, step: 1, group: 'Follow' },
    count: { kind: 'number', label: 'Lines', default: 8, min: 1, max: 60, step: 1, integer: true, group: 'Follow' },
    x: from('x', '0.4'), y: from('y', '0'), z: from('z', '0'),
    x2: to('x', '2'), y2: to('y', '0'), z2: to('z', '0'),
    heads: { kind: 'bool', label: 'Show direction', default: true, display: true, group: 'Appearance' },
  },

  compute({ field, time, reach, count, x, y, z, x2, y2, z2 }, previous) {
    const seeds = Array.from({ length: count }, (_, i) => {
      const s = count > 1 ? i / (count - 1) : 0;
      return [x + s * (x2 - x), y + s * (y2 - y), z + s * (z2 - z)];
    });
    // Only the time changed: continue or cut the lines that are there.
    const before = previous?.inputs;
    const same = before && Object.entries({ field, reach, count, x, y, z, x2, y2, z2 }).every(([name, value]) => Object.is(before[name], value));
    const flow = same && time < 0 === before.time < 0 ? previous.value.flow : new Flow(field, seeds, { reach, backwards: time < 0 });
    return { seeds, time, flow, lines: flow.until(Math.abs(time)) };
  },

  readoutTitle: 'Lines',
  readouts({ lines, time }) {
    const total = (reason) => lines.filter((line) => line.reason === reason).length;
    const stopped = [
      ['left', 'reached the stopping distance'], ['undefined', 'ran into a place where F is undefined'], ['steps', 'grew too long to draw and were cut'],
    ].filter(([reason]) => total(reason)).map(([reason, text]) => ({ label: 'stopped', value: total(reason), note: `Lines that ${text}` }));
    const [first] = lines;
    return [
      { label: 'r(t)', value: first.end, note: first.reason === 'time' ? `Where the first line is at t = ${short(time)}` : `Where the first line stopped, at t = ${short(first.time)}` },
      ...stopped,
    ];
  },
};

const short = (x) => String(Number(x.toPrecision(4))).replace('-', '−');
