/**
 * Flow lines: curves that follow a vector field, r'(t) = F(r(t)).
 *
 * METHOD. Dormand and Prince's pair of orders 4 and 5. Seven evaluations of F give two estimates of the
 * next point. Their difference estimates the error, which behaves like h^5, so the step size that would
 * just meet the tolerance is known: h (tolerance / error)^(1/5). Steps become short where the field bends
 * sharply and long where it is calm, without anyone choosing them.
 *
 * All lines advance together, each with its own step size, because evaluating a formula at many points at
 * once costs far less than evaluating it once per point.
 *
 * DRAWING. Steps are long, so each is filled in with the cubic curve that has the right position and
 * velocity at both ends.
 */
const A = [
  [],
  [1 / 5],
  [3 / 40, 9 / 40],
  [44 / 45, -56 / 15, 32 / 9],
  [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729],
  [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656],
  [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84], // also the 5th-order result
];
/** 5th-order weights minus 4th-order weights. */
const ERROR = [71 / 57600, 0, -71 / 16695, 71 / 1920, -17253 / 339200, 22 / 525, -1 / 40];

const MAX_ROUNDS = 6000;
const MAX_POINTS = 20_000; // drawn points of one line
const TURN = 0.08; // largest angle, in radians, between neighbouring drawn pieces

/**
 * @param {{sample: Function}} field
 * @param {number[][]} seeds starting points
 * @param {number} time how long to follow the field; negative runs backwards
 * @param {{reach?: number, tolerance?: number}} [options] stop a line this far from the origin
 * @returns {{points: number[], end: number[], time: number, reason: 'time' | 'left' | 'undefined' | 'steps'}[]}
 */
export function traceFlow(field, seeds, time, { reach = 1e9, tolerance = 1e-7 } = {}) {
  const direction = Math.sign(time) || 1, duration = Math.abs(time);
  // Positions and velocities of all lines are stored as x, y, z, x, y, z, ...
  const evaluate = (points, count) => {
    const axes = [0, 1, 2].map((a) => Float64Array.from({ length: count }, (_, i) => points[3 * i + a]));
    const F = field.sample(...axes);
    const out = new Float64Array(3 * count);
    for (let a = 0; a < 3; a++) for (let i = 0; i < count; i++) out[3 * i + a] = direction * F[a][0][i];
    return out;
  };
  const first = evaluate(seeds.flat(), seeds.length);
  const lines = seeds.map((p, i) => ({ p: [...p], k: [...first.subarray(3 * i, 3 * i + 3)], t: 0, h: 0, points: [...p], reason: null }));
  for (const line of lines) {
    const speed = Math.hypot(...line.k);
    if (!Number.isFinite(speed)) line.reason = 'undefined';
    else if (duration === 0) line.reason = 'time';
    line.h = Math.min(duration, 0.01 * (1 + Math.hypot(...line.p)) / (speed || 1));
  }

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const active = lines.filter((line) => !line.reason);
    if (!active.length) break;
    const size = 3 * active.length;
    const start = new Float64Array(size), steps = new Float64Array(size), next = new Float64Array(size);
    const k = [new Float64Array(size)];
    active.forEach((line, i) => { start.set(line.p, 3 * i); k[0].set(line.k, 3 * i); steps.fill(line.h, 3 * i, 3 * i + 3); });
    for (let stage = 1; stage < 7; stage++) {
      for (let c = 0; c < size; c++) {
        let slope = 0;
        for (let j = 0; j < stage; j++) slope += A[stage][j] * k[j][c];
        next[c] = start[c] + steps[c] * slope;
      }
      k.push(evaluate(next, active.length));
    }
    active.forEach((line, i) => {
      const { h } = line;
      let error = 0;
      for (let c = 3 * i; c < 3 * i + 3; c++) {
        let difference = 0;
        for (let j = 0; j < 7; j++) difference += ERROR[j] * k[j][c];
        error = Math.max(error, Math.abs(h * difference) / (tolerance * (1 + Math.abs(start[c]))));
      }
      if (!Number.isFinite(error)) { // stepped onto a point where the field is undefined
        line.h = h / 8;
        if (line.h < 1e-12 * (1 + duration)) line.reason = 'undefined';
        return;
      }
      const factor = Math.min(5, Math.max(0.2, 0.9 * error ** -0.2));
      if (error > 1) {
        line.h = h * factor;
        if (line.h < 1e-14 * (1 + duration)) line.reason = 'undefined';
        return;
      }
      const end = [next[3 * i], next[3 * i + 1], next[3 * i + 2]];
      const velocity = [k[6][3 * i], k[6][3 * i + 1], k[6][3 * i + 2]]; // also the first stage of the next step
      fillIn(line.points, line.p, line.k, end, velocity, h);
      line.p = end;
      line.k = velocity;
      line.t += h;
      if (line.t >= duration * (1 - 1e-13)) line.reason = 'time';
      else if (Math.hypot(...end) > reach) line.reason = 'left';
      else if (line.points.length > 3 * MAX_POINTS) line.reason = 'steps';
      line.h = Math.min(h * factor, duration - line.t);
    });
  }
  return lines.map(({ points, p, t, reason }) => ({ points, end: p, time: direction * t, reason: reason ?? 'steps' }));
}

/** Append points of the cubic with positions p, q and velocities a, b at the ends of a step of length h. */
function fillIn(points, p, a, q, b, h) {
  const cosine = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b) || 1);
  const pieces = Math.min(24, Math.max(1, Math.ceil(Math.acos(Math.max(-1, Math.min(1, cosine))) / TURN)));
  for (let i = 1; i <= pieces; i++) {
    const s = i / pieces, r = 1 - s;
    if (i === pieces) points.push(q[0], q[1], q[2]);
    else for (let c = 0; c < 3; c++) points.push(r * r * (1 + 2 * s) * p[c] + s * s * (3 - 2 * s) * q[c] + h * s * r * (r * a[c] - s * b[c]));
  }
}
