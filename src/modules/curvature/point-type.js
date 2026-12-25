/** Curvature at one point: principal directions, and the curvature of the cut in any direction. */
import { principal } from '../../math/curvature.js';
import { localGeometry } from '../../math/surface.js';
import { contact, startAtMiddle } from './contact.js';

export const pointType = {
  type: 'curvature.point',
  title: 'Curvature at a point',
  valueKind: 'curvaturePoint',
  props: {
    ...contact,
    angle: { kind: 'expr', label: 'Angle from k_1', default: 'pi/5', group: 'Cut in the direction' },
    circles: { kind: 'bool', label: 'Show circles of k_1 and k_2', default: true, display: true, group: 'Appearance' },
    size: { kind: 'number', label: 'Largest radius drawn', default: 3, min: 0.01, max: 1000, step: 0.5, display: true, group: 'Appearance' },
  },
  initialProps: startAtMiddle,

  compute({ surface, u, v, angle }) {
    if (!surface.contains(u, v)) throw Object.assign(new Error('Outside the surface’s domain'), { prop: 'u' });
    const frame = localGeometry(surface, u, v);
    if (frame.K === null) throw new Error('Curvature is undefined for this parametrization here');
    const main = principal(frame);
    const c = Math.cos(angle), s = Math.sin(angle);
    const { directions: [d1, d2], k1, k2 } = main;
    return {
      ...main, p: frame.p, n: frame.n, K: frame.K, H: frame.H, angle,
      direction: d1.map((x, i) => c * x + s * d2[i]), normalCurvature: k1 * c * c + k2 * s * s,
    };
  },

  readoutTitle: 'At this point',
  readouts({ k1, k2, K, H, directions, umbilic, normalCurvature }) {
    const small = 1e-9 * (Math.abs(k1) + Math.abs(k2)) ** 2;
    const shape = Math.abs(k1) + Math.abs(k2) < 1e-12 ? 'Flat in every direction'
      : umbilic ? 'Bends equally in every direction, like a sphere'
        : K > small ? 'Bends to the same side in every direction, like a bowl'
          : K < -small ? 'Bends to both sides, like a saddle' : 'Straight in one direction, like a cylinder';
    const radius = (k) => (Math.abs(k) < 1e-12 ? 'A straight line' : `Circle of radius ${short(1 / Math.abs(k))}, ${k > 0 ? 'towards n' : 'away from n'}`);
    return [
      { label: 'k_1', value: k1, note: `Largest curvature. ${radius(k1)}` },
      { label: 'k_2', value: k2, note: `Smallest curvature. ${radius(k2)}` },
      ...(umbilic ? [] : directions.map((value, i) => ({ label: `e_${i + 1}`, value, note: i ? 'Always at a right angle to each other' : '' }))),
      { label: 'k', value: normalCurvature, note: 'In the chosen direction: k_1 cos²θ + k_2 sin²θ, by Euler’s formula' },
      { label: 'K', value: K, note: `k_1 k_2. ${shape}` },
      { label: 'H', value: H, note: 'Average of k_1 and k_2, and of k over all directions' },
    ];
  },
};

const short = (x) => String(Number(x.toPrecision(4)));
