/** Straightest curves on a surface, from one point in one or many directions. */
import { GeodesicFan } from '../../math/geodesic.js';
import { contact, startAtMiddle } from './contact.js';

export const geodesicType = {
  type: 'curvature.geodesic',
  title: 'Geodesics',
  valueKind: 'geodesics',
  props: {
    ...contact,
    angle: { kind: 'expr', label: 'Angle from r_u', default: '0.6', group: 'Direction' },
    spread: { kind: 'expr', label: 'Spread', default: '0.4', group: 'Direction' },
    count: { kind: 'number', label: 'Curves', default: 1, min: 1, max: 60, step: 1, integer: true, group: 'Direction' },
    distance: { kind: 'expr', label: 'Length', default: '4', group: 'Direction' },
    front: { kind: 'bool', label: 'Join the ends', default: false, display: true, group: 'Appearance' },
    color: { kind: 'color', label: 'Colour', default: '#ffd35c', display: true, group: 'Appearance' },
  },
  initialProps: startAtMiddle,

  compute({ surface, u, v, angle, spread, count, distance }, previous) {
    if (!surface.contains(u, v)) throw Object.assign(new Error('Outside the surface’s domain'), { prop: 'u' });
    if (distance < 0) throw Object.assign(new Error('Length must not be negative'), { prop: 'distance' });
    // Longer or shorter curves continue the ones that are there.
    const before = previous?.inputs;
    const same = before && Object.entries({ surface, u, v, angle, spread, count }).every(([name, value]) => Object.is(before[name], value));
    const whole = Math.abs(spread) >= 2 * Math.PI - 1e-9; // a full turn has no last curve, or it would repeat the first
    const angles = Array.from({ length: count }, (_, i) => angle + (count > 1 ? spread * (i / (whole ? count : count - 1) - 0.5) : 0));
    const fan = same ? previous.value.fan : new GeodesicFan(surface, u, v, angles);
    return { fan, whole, angle, lines: fan.until(distance) };
  },

  readoutTitle: 'Curves',
  readouts({ lines, whole }) {
    const rows = [];
    const first = lines[0];
    const stopped = lines.filter(({ reason }) => reason === 'left').length, lost = lines.filter(({ reason }) => reason === 'undefined' || reason === 'steps').length;
    if (lines.length === 1) {
      rows.push({ label: 'end', value: first.points.slice(-3), note: 'Where the curve ends' });
      const start = first.points.slice(0, 3), straight = Math.hypot(...first.points.slice(-3).map((x, i) => x - start[i]));
      rows.push({ label: 'length', value: first.time, note: `Along the surface. Straight through space it is ${short(straight)}` });
    } else if (whole && lines.length >= 24 && !stopped && !lost) {
      const ends = lines.map(({ points }) => points.slice(-3));
      const around = ends.reduce((total, p, i) => { const q = ends[(i + 1) % ends.length]; return total + Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); }, 0);
      const flat = 2 * lines.length * first.time * Math.sin(Math.PI / lines.length);
      rows.push({ label: 'circle', value: flat && around / flat, note: 'Length of the circle through the ends, compared with a flat one of this radius. Below 1 means K is mostly positive inside' });
    }
    if (stopped) rows.push({ label: 'stopped', value: stopped, note: 'Curves that reached an edge or a tip' });
    if (lost) rows.push({ label: 'lost', value: lost, note: 'Curves that came too close to a point where the parametrization breaks down' });
    return rows;
  },
};

const short = (x) => String(Number(x.toPrecision(5)));
