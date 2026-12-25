/**
 * Flow lines: curves that follow a vector field, r'(t) = F(r(t)). Points may have any number of coordinates.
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
const AT_WALL = 1e-8; // how closely, in time, the crossing of a boundary is found
const TURN = 0.08; // largest angle, in radians, between neighbouring drawn pieces

/**
 * Flow lines that remember their steps. Asking for a longer time continues them, and asking for a shorter
 * one cuts them, so dragging a time slider does not start over.
 */
export class Flow {
  /**
   * @param {{sample: Function}} field
   * @param {number[][]} seeds starting points
   * @param {{backwards?: boolean, reach?: number, outside?: (p: number[]) => boolean, tolerance?: number}} [options]
   *   stop a line `reach` from the origin, or exactly where it goes `outside`
   */
  constructor(field, seeds, { backwards = false, reach = 1e9, outside = () => false, tolerance = 1e-7 } = {}) {
    const size = seeds[0].length;
    Object.assign(this, { field, direction: backwards ? -1 : 1, reach, outside, tolerance, size, piece: Infinity, buffers: new Map() });
    const first = new Float64Array(size * seeds.length);
    this.#evaluate(seeds.flat(), seeds.length, first);
    this.lines = seeds.map((p, i) => {
      const k = pointAt(first, i, size);
      const speed = Math.hypot(...k);
      // `steps` holds every accepted state, with the number of drawn coordinates up to there.
      return {
        steps: [{ t: 0, p: [...p], k, drawn: size }], points: [...p], wall: Infinity,
        h: (0.01 * (1 + Math.hypot(...p))) / (speed || 1), reason: Number.isFinite(speed) ? null : 'undefined',
      };
    });
  }

  /** Working arrays for a number of points. They are kept, because a line takes hundreds of steps. */
  #workspace(count) {
    let buffer = this.buffers.get(count);
    if (!buffer) {
      const total = this.size * count, array = (length) => new Float64Array(length);
      buffer = {
        axes: Array.from({ length: this.size }, () => array(count)),
        start: array(total), h: array(total), next: array(total), k: Array.from({ length: 7 }, () => array(total)),
      };
      this.buffers.set(count, buffer);
    }
    return buffer;
  }

  /** Positions and velocities are stored one point after the other: x, y, z, x, y, z, ... Writes velocities to `out`. */
  #evaluate(points, count, out) {
    const { size } = this, { axes } = this.#workspace(count);
    for (let a = 0; a < size; a++) for (let i = 0; i < count; i++) axes[a][i] = points[size * i + a];
    const F = this.field.sample(...axes);
    for (let a = 0; a < size; a++) { const values = F[a][0]; for (let i = 0; i < count; i++) out[size * i + a] = this.direction * values[i]; }
  }

  /** One step for each state, of its own length h. Returns the new points and all seven velocities, until the next step. */
  #step(states, lengths) {
    const { size } = this, total = size * states.length;
    const { start, h, next, k } = this.#workspace(states.length);
    states.forEach((state, i) => { start.set(state.p, size * i); k[0].set(state.k, size * i); h.fill(lengths[i], size * i, size * i + size); });
    for (let stage = 1; stage < 7; stage++) {
      const weights = A[stage];
      for (let c = 0; c < total; c++) {
        let slope = 0;
        for (let j = 0; j < stage; j++) slope += weights[j] * k[j][c];
        next[c] = start[c] + h[c] * slope;
      }
      this.#evaluate(next, states.length, k[stage]);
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
    const { h } = line, { size } = this;
    let error = 0;
    for (let a = 0; a < size; a++) {
      let difference = 0;
      for (let j = 0; j < 7; j++) difference += ERROR[j] * k[j][size * i + a];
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
    const end = pointAt(next, i, size);
    if (this.outside(end)) { // close in on the crossing by halving
      line.wall = t + h;
      line.h = h / 2;
      if (h < AT_WALL * (1 + t)) line.reason = 'left';
      return;
    }
    const arrival = pointAt(k[6], i, size); // also the first stage of the next step
    if (line.wall < Infinity) line.h = Math.min(line.h, (line.wall - t - h) / 2);
    fillIn(line.points, p, velocity, end, arrival, h, this.#pieces(h));
    line.steps.push({ t: t + h, p: end, k: arrival, drawn: line.points.length });
    if (norm(end) > this.reach || line.wall - t - h < AT_WALL * (1 + t)) line.reason = 'left';
    else if (line.points.length > size * MAX_POINTS) line.reason = 'steps';
  }

  #pieces(h) { return Math.ceil(h / this.piece) || 1; }

  /**
   * The lines up to a time. The last piece is a shorter step of its own, so the end is as exact as the rest.
   * @param {number} [piece] longest time between drawn points, taken from the first call
   * @returns {{points: number[], end: number[], time: number, reason: 'time' | 'left' | 'undefined' | 'steps'}[]}
   */
  until(duration, piece = Infinity) {
    if (this.lines.every(({ steps }) => steps.length === 1)) this.piece = piece;
    const { size } = this;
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
      const end = pointAt(next, i, size);
      if (rest[i] > 0) fillIn(points, p, velocity, end, pointAt(k[6], i, size), rest[i], this.#pieces(rest[i]));
      return { points, end, time: this.direction * duration, reason: 'time' };
    });
  }
}

/** Follow the field from each seed for a time, which may be negative. */
export const traceFlow = (field, seeds, time, options) => new Flow(field, seeds, { ...options, backwards: time < 0 }).until(Math.abs(time));

/** Point i of an array that holds points of `size` numbers each. */
function pointAt(values, i, size) {
  const point = new Array(size);
  for (let a = 0; a < size; a++) point[a] = values[size * i + a];
  return point;
}

function norm(p) {
  let sum = 0;
  for (let a = 0; a < p.length; a++) sum += p[a] * p[a];
  return Math.sqrt(sum);
}

/** Append points of the cubic with positions p, q and velocities a, b at the ends of a step of length h. */
function fillIn(points, p, a, q, b, h, least) {
  let product = 0;
  for (let c = 0; c < p.length; c++) product += a[c] * b[c];
  const cosine = product / (norm(a) * norm(b) || 1);
  const pieces = Math.max(least, Math.min(24, Math.ceil(Math.acos(Math.max(-1, Math.min(1, cosine))) / TURN)));
  for (let i = 1; i <= pieces; i++) {
    const s = i / pieces, r = 1 - s;
    if (i === pieces) for (let c = 0; c < p.length; c++) points.push(q[c]);
    else for (let c = 0; c < p.length; c++) points.push(r * r * (1 + 2 * s) * p[c] + s * s * (3 - 2 * s) * q[c] + h * s * r * (r * a[c] - s * b[c]));
  }
}
