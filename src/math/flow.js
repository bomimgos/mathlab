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
 * Flow lines that remember their steps. Asking for a longer time continues them, and asking for a shorter
 * one cuts them, so dragging a time slider does not start over.
 */
export class Flow {
  /**
   * @param {{sample: Function}} field
   * @param {number[][]} seeds starting points
   * @param {{backwards?: boolean, reach?: number, tolerance?: number}} [options] stop a line this far from the origin
   */
  constructor(field, seeds, { backwards = false, reach = 1e9, tolerance = 1e-7 } = {}) {
    Object.assign(this, { field, direction: backwards ? -1 : 1, reach, tolerance });
    const first = this.#evaluate(seeds.flat(), seeds.length);
    this.lines = seeds.map((p, i) => {
      const k = [...first.subarray(3 * i, 3 * i + 3)];
      const speed = Math.hypot(...k);
      // `steps` holds every accepted state, with the number of drawn coordinates up to there.
      return {
        steps: [{ t: 0, p: [...p], k, drawn: 3 }], points: [...p],
        h: (0.01 * (1 + Math.hypot(...p))) / (speed || 1), reason: Number.isFinite(speed) ? null : 'undefined',
      };
    });
  }

  /** Positions and velocities are stored as x, y, z, x, y, z, ... */
  #evaluate(points, count) {
    const axes = [new Float64Array(count), new Float64Array(count), new Float64Array(count)];
    for (let a = 0; a < 3; a++) for (let i = 0; i < count; i++) axes[a][i] = points[3 * i + a];
    const F = this.field.sample(axes[0], axes[1], axes[2]);
    const out = new Float64Array(3 * count);
    for (let a = 0; a < 3; a++) { const values = F[a][0]; for (let i = 0; i < count; i++) out[3 * i + a] = this.direction * values[i]; }
    return out;
  }

  /** One step for each state, of its own length h. Returns the new points and all seven velocities. */
  #step(states, lengths) {
    const size = 3 * states.length;
    const start = new Float64Array(size), h = new Float64Array(size), next = new Float64Array(size);
    const k = [new Float64Array(size)];
    states.forEach((state, i) => { start.set(state.p, 3 * i); k[0].set(state.k, 3 * i); h.fill(lengths[i], 3 * i, 3 * i + 3); });
    for (let stage = 1; stage < 7; stage++) {
      const weights = A[stage];
      for (let c = 0; c < size; c++) {
        let slope = 0;
        for (let j = 0; j < stage; j++) slope += weights[j] * k[j][c];
        next[c] = start[c] + h[c] * slope;
      }
      k.push(this.#evaluate(next, states.length));
    }
    return { next, k };
  }

  #advance(duration) {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const active = this.lines.filter((line) => !line.reason && line.steps.at(-1).t < duration);
      if (!active.length) return;
      const states = active.map((line) => line.steps.at(-1));
      const { next, k } = this.#step(states, active.map((line) => line.h));
      active.forEach((line, i) => this.#accept(line, states[i], i, next, k));
    }
    for (const line of this.lines) if (line.steps.at(-1).t < duration) line.reason ??= 'steps';
  }

  #accept(line, { p, k: velocity, t }, i, next, k) {
    const { h } = line;
    let error = 0;
    for (let a = 0; a < 3; a++) {
      let difference = 0;
      for (let j = 0; j < 7; j++) difference += ERROR[j] * k[j][3 * i + a];
      const share = Math.abs(h * difference) / (this.tolerance * (1 + Math.abs(p[a])));
      if (!(share <= error)) error = share; // written so that an undefined share is kept
      if (Number.isNaN(share)) break;
    }
    if (!Number.isFinite(error)) { // stepped onto a point where the field is undefined
      line.h = h / 8;
      if (line.h < 1e-12 * (1 + t)) line.reason = 'undefined';
      return;
    }
    line.h = h * Math.min(5, Math.max(0.2, 0.9 * error ** -0.2));
    if (error > 1) {
      if (line.h < 1e-14 * (1 + t)) line.reason = 'undefined';
      return;
    }
    const end = [next[3 * i], next[3 * i + 1], next[3 * i + 2]];
    const arrival = [k[6][3 * i], k[6][3 * i + 1], k[6][3 * i + 2]]; // also the first stage of the next step
    fillIn(line.points, p, velocity, end, arrival, h);
    line.steps.push({ t: t + h, p: end, k: arrival, drawn: line.points.length });
    if (Math.hypot(...end) > this.reach) line.reason = 'left';
    else if (line.points.length > 3 * MAX_POINTS) line.reason = 'steps';
  }

  /**
   * The lines up to a time. The last piece is a shorter step of its own, so the end is as exact as the rest.
   * @returns {{points: number[], end: number[], time: number, reason: 'time' | 'left' | 'undefined' | 'steps'}[]}
   */
  until(duration) {
    this.#advance(duration);
    const states = this.lines.map(({ steps }) => {
      let low = 0, high = steps.length - 1; // the last step that starts in time
      while (low < high) { const middle = (low + high + 1) >> 1; if (steps[middle].t <= duration) low = middle; else high = middle - 1; }
      return steps[low];
    });
    const stopped = this.lines.map((line, i) => line.reason !== null && states[i] === line.steps.at(-1));
    const rest = states.map((state, i) => (stopped[i] ? 0 : duration - state.t));
    const { next, k } = this.#step(states, rest);
    return this.lines.map((line, i) => {
      const { p, k: velocity, t, drawn } = states[i];
      const points = line.points.slice(0, drawn);
      if (stopped[i]) return { points, end: p, time: this.direction * t, reason: line.reason };
      const end = [...next.subarray(3 * i, 3 * i + 3)];
      if (rest[i] > 0) fillIn(points, p, velocity, end, k[6].subarray(3 * i, 3 * i + 3), rest[i]);
      return { points, end, time: this.direction * duration, reason: 'time' };
    });
  }
}

/** Follow the field from each seed for a time, which may be negative. */
export const traceFlow = (field, seeds, time, options) => new Flow(field, seeds, { ...options, backwards: time < 0 }).until(Math.abs(time));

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
