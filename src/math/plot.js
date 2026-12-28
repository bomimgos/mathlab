/**
 * Graphs in the plane: from a relation (see relation.js) to lines and areas, for the part of the plane in view.
 *
 * A window is { x0, x1, y0, y1, width, height }: the ranges in view, and the size in pixels they are drawn at. Pixels
 * matter because they say how closely a curve has to be followed, and when two values differ enough to be a jump.
 *
 * Every outline is a list of polylines, and a polyline is a flat array x, y, x, y, ...
 */
import { FormulaError } from './parser.js';
import { Program } from './program.js';
import { PLANE_NAMES } from './relation.js';

const names = (parameters) => Object.keys(parameters);
const numbers = (parameters) => Object.values(parameters);
const minus = (a, b) => ({ op: 'sub', args: [a, b] });

/** left < right and left > right as one number that is positive where the comparison holds. */
function margins({ sides, compares }) {
  return compares.map((compare, i) => (compare === '<' || compare === '≤' ? minus(sides[i + 1], sides[i]) : minus(sides[i], sides[i + 1])));
}

/** The { … } at the end of a line, as one test on points. Returns null when there is none. */
function conditionTest(conditions, parameters) {
  if (!conditions.length) return null;
  const equal = conditions.find(({ compares }) => compares.includes('='));
  if (equal) throw new FormulaError('Conditions in { } use < and >', equal.sides[0].start);
  const program = new Program(conditions.flatMap(margins), PLANE_NAMES, names(parameters));
  const values = numbers(parameters);
  /** @param {Record<string, ArrayLike<number>>} columns by name; what is not given is undefined, and nothing holds for it */
  return (columns, count) => {
    const blank = new Float64Array(count).fill(NaN);
    const results = program.evaluate(PLANE_NAMES.map((name) => columns[name] ?? blank), values, count);
    return Uint8Array.from({ length: count }, (_, i) => (results.every(([margin]) => margin[i] > 0) ? 1 : 0));
  };
}

const MAX_POINTS = 60_000;
const BISECTIONS = 26;

/**
 * Follow a curve p(t) = (x, y) from one end to the other. It starts from evenly spaced steps and halves a step until the
 * curve is as good as straight there. Where halving does not bring the two ends together, the curve has a jump, and
 * where only one end has a value, the curve stops; both places are narrowed down and the line is cut there.
 *
 * @param {(ts: Float64Array) => {x: ArrayLike<number>, y: ArrayLike<number>}} at many points at once
 */
function trace(at, from, to, steps, window) {
  const sx = window.width / (window.x1 - window.x0), sy = window.height / (window.y1 - window.y0);
  const far = 4 * (window.width + window.height); // pixels beyond which it does not matter where a point is
  let ts = Float64Array.from({ length: steps + 1 }, (_, i) => from + ((to - from) * i) / steps);
  let { x, y } = at(ts);
  const px = (v) => (v - window.x0) * sx, py = (v) => (v - window.y0) * sy;
  const known = (X, Y) => Number.isFinite(X) && Number.isFinite(Y);
  const outside = (X, Y) => X < -far || X > window.width + far || Y < -far || Y > window.height + far;

  // Refine in rounds, so that each round is one batch.
  let open = Uint8Array.from({ length: steps }, () => 1);
  let budget = MAX_POINTS - ts.length;
  const cuts = new Set(); // parameter values after which the line starts again
  for (let round = 0; round < BISECTIONS && budget > 0; round++) {
    const middles = [];
    for (let i = 0; i < open.length; i++) if (open[i]) middles.push(i);
    if (!middles.length) break;
    if (middles.length > budget) break;
    budget -= middles.length;
    const mt = Float64Array.from(middles, (i) => (ts[i] + ts[i + 1]) / 2);
    const mid = at(mt);
    const size = ts.length + mt.length;
    const nt = new Float64Array(size), nx = new Float64Array(size), ny = new Float64Array(size), nopen = new Uint8Array(size - 1);
    let k = 0, m = 0;
    for (let i = 0; i < ts.length; i++) {
      nt[k] = ts[i]; nx[k] = x[i]; ny[k] = y[i];
      const here = k++;
      if (m >= middles.length || middles[m] !== i) continue;
      nt[k] = mt[m]; nx[k] = mid.x[m]; ny[k] = mid.y[m];
      const a = known(x[i], y[i]), b = known(mid.x[m], mid.y[m]), c = known(x[i + 1], y[i + 1]);
      const ax = px(x[i]), ay = py(y[i]), bx = px(mid.x[m]), by = py(mid.y[m]), cx = px(x[i + 1]), cy = py(y[i + 1]);
      if (a && b && c) {
        const out = outside(ax, ay) && outside(bx, by) && outside(cx, cy);
        const crosses = out && (Math.sign(ay) !== Math.sign(cy) || Math.sign(ax) !== Math.sign(cx)); // it may be a pole
        // Distance of the middle from the chord, and how unevenly the step was split.
        const length = Math.hypot(cx - ax, cy - ay);
        const bend = length > 1e-9 ? Math.abs((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / length : Math.hypot(bx - ax, by - ay);
        const first = Math.hypot(bx - ax, by - ay), second = Math.hypot(cx - bx, cy - by);
        const uneven = Math.max(first, second) > 3 && Math.min(first, second) < 0.2 * Math.max(first, second);
        const split = (!out || crosses) && (bend > 0.15 || uneven || crosses);
        nopen[here] = split && first > 0.5 ? 1 : 0;
        nopen[k] = split && second > 0.5 ? 1 : 0;
      } else {
        // Only the half with one known end holds the edge.
        nopen[here] = a !== b ? 1 : 0;
        nopen[k] = b !== c ? 1 : 0;
        if (!a && !b && !c && round < 2) nopen[here] = nopen[k] = 1; // a short piece may hide between
      }
      k++; m++;
    }
    ts = nt; x = nx; y = ny; open = nopen;
  }
  // Steps that are still open after all the halving are jumps.
  for (let i = 0; i < open.length; i++) if (open[i] && known(x[i], y[i]) && known(x[i + 1], y[i + 1]) && Math.hypot(px(x[i + 1]) - px(x[i]), py(y[i + 1]) - py(y[i])) > 2) cuts.add(i);

  const lines = [];
  let line = [];
  const finish = () => { if (line.length >= 4) lines.push(Float64Array.from(line)); line = []; };
  const clampX = (v) => Math.max(window.x0 - far / sx, Math.min(window.x1 + far / sx, v));
  const clampY = (v) => Math.max(window.y0 - far / sy, Math.min(window.y1 + far / sy, v));
  for (let i = 0; i < ts.length; i++) {
    if (known(x[i], y[i])) line.push(clampX(x[i]), clampY(y[i]));
    else finish();
    if (cuts.has(i)) finish();
  }
  finish();
  return lines;
}

/** y = g(x) or x = g(y), and the area on one side of it. */
export class ExplicitCurve {
  constructor({ tree, along, compare = '=', conditions = [], variable = along }, parameters = {}) {
    Object.assign(this, { tree, along, compare, variable });
    this.program = new Program([tree], [variable], names(parameters));
    this.values = numbers(parameters);
    this.parameters = parameters;
    this.test = conditionTest(conditions, parameters);
  }

  /** The value and its first two derivatives at one place. */
  jet(at, order = 2) { return this.program.at([at], this.values, order)[0]; }

  /** Values, or [values, slopes, ...] for a higher order. A place that a condition excludes has no value. */
  column(at, order = 0) {
    const [result] = this.program.evaluate([at], this.values, at.length, order);
    if (this.test) {
      const holds = this.test({ [this.along]: at, [this.along === 'x' ? 'y' : 'x']: result[0] }, at.length);
      for (const part of result) for (let i = 0; i < at.length; i++) if (!holds[i]) part[i] = NaN;
    }
    return result;
  }

  lines(window) {
    const upright = this.along === 'x';
    const at = upright ? (ts) => ({ x: ts, y: this.column(ts)[0] }) : (ts) => ({ x: this.column(ts)[0], y: ts });
    const [from, to, size] = upright ? [window.x0, window.x1, window.width] : [window.y0, window.y1, window.height];
    return trace(at, from, to, Math.max(16, Math.ceil(size / 2)), window);
  }

  /** The area under or over the curve, up to the edge of the window. */
  areas(window, lines = this.lines(window)) {
    if (this.compare === '=') return [];
    const less = this.compare === '<' || this.compare === '≤';
    const upright = this.along === 'x';
    const edge = upright ? (less ? window.y0 : window.y1) : less ? window.x0 : window.x1;
    return lines.map((line) => {
      const [ax, ay] = line, bx = line.at(-2), by = line.at(-1);
      return Float64Array.from([...line, ...(upright ? [bx, edge, ax, edge] : [edge, by, edge, ay])]);
    });
  }

  get strict() { return this.compare === '<' || this.compare === '>'; }
}

/** (x(t), y(t)) and r(θ). */
export class PathCurve {
  constructor({ x, y, r, conditions = [] }, range, parameters = {}) {
    this.range = range;
    this.name = r ? 'theta' : 't';
    this.values = numbers(parameters);
    this.program = new Program(r ? [r] : [x, y], [this.name], names(parameters));
    this.polar = Boolean(r);
    this.test = conditionTest(conditions, parameters);
  }

  points(ts) {
    const results = this.program.evaluate([ts], this.values, ts.length);
    let [[x], [y] = []] = results;
    const columns = { [this.name]: ts };
    if (this.polar) {
      const r = columns.r = x;
      x = Float64Array.from(r, (value, i) => value * Math.cos(ts[i]));
      y = Float64Array.from(r, (value, i) => value * Math.sin(ts[i]));
    }
    if (this.test) {
      const holds = this.test({ ...columns, x, y }, ts.length);
      x = Float64Array.from(x, (value, i) => (holds[i] ? value : NaN));
    }
    return { x, y };
  }

  lines(window) {
    const [from, to] = this.range;
    const turns = Math.abs(to - from) / (2 * Math.PI);
    return trace((ts) => this.points(ts), from, to, Math.min(8000, Math.max(200, Math.ceil(120 * turns))), window);
  }
}

/** A condition on x and y: a curve such as x² + y² = 4, or the area where an inequality holds. */
export class Region {
  constructor({ sides, compares, conditions = [] }, parameters = {}) {
    this.equation = compares[0] === '=';
    this.strict = compares.some((compare) => compare === '<' || compare === '>');
    this.trees = this.equation ? [minus(sides[0], sides[1])] : margins({ sides, compares });
    this.program = new Program(this.trees, ['x', 'y'], names(parameters));
    this.parameters = parameters;
    this.values = numbers(parameters);
    this.test = conditionTest(conditions, parameters);
  }

  #grid(window, cell) {
    const columns = Math.max(8, Math.ceil(window.width / cell)), rows = Math.max(8, Math.ceil(window.height / cell));
    // A grid line that runs exactly along a solution, such as x = 0 for x·y = 0, would hide it from a test of signs.
    const nudge = 0.0137;
    const step = [(window.x1 - window.x0) / columns, (window.y1 - window.y0) / rows];
    const xs = Float64Array.from({ length: columns + 3 }, (_, i) => window.x0 + (i - 1 + nudge) * step[0]);
    const ys = Float64Array.from({ length: rows + 3 }, (_, i) => window.y0 + (i - 1 + nudge) * step[1]);
    const levels = this.program.evaluateGrid(xs, ys, this.values).map(([values]) => values);
    let holds = null;
    if (this.test) {
      const count = xs.length * ys.length;
      const x = new Float64Array(count), y = new Float64Array(count);
      for (let j = 0, k = 0; j < ys.length; j++) for (let i = 0; i < xs.length; i++, k++) { x[k] = xs[i]; y[k] = ys[j]; }
      holds = this.test({ x, y }, count);
    }
    return { xs, ys, levels, holds };
  }

  /** @returns {{lines: Float64Array[], areas: Float64Array[]}} */
  outline(window, cell = 4) {
    const { xs, ys, levels, holds } = this.#grid(window, cell);
    const lines = levels.flatMap((level, which) => {
      const others = levels.filter((_, i) => i !== which);
      const inside = (k) => (!holds || holds[k]) && others.every((other) => other[k] >= 0);
      return contour(xs, ys, level, others.length || holds ? inside : null, (x, y) => this.program.at([x, y], this.values)[which][0]);
    });
    if (this.equation) return { lines, areas: [] };
    const depth = Float64Array.from(levels[0], (value, k) => (holds && !holds[k] ? -1e-300 : Math.min(value, ...levels.slice(1).map((level) => level[k]))));
    return { lines, areas: filled(xs, ys, depth) };
  }
}

/**
 * Where a function on a grid is zero ("marching squares"). A sign change along an edge of a cell means that the line
 * crosses that edge. Joining the crossings of each cell gives short pieces, and pieces that share a crossing join up
 * into lines.
 */
function contour(xs, ys, f, inside, exact) {
  const w = xs.length, h = ys.length;
  const points = new Map(); // edge -> [x, y] or null
  const crossing = (i, j, across) => {
    const key = 2 * (j * w + i) + (across ? 0 : 1);
    if (points.has(key)) return key;
    const a = j * w + i, b = across ? a + 1 : a + w;
    let point = null;
    if (f[a] >= 0 !== f[b] >= 0 && Number.isFinite(f[a]) && Number.isFinite(f[b])) {
      let [ax, ay, bx, by] = across ? [xs[i], ys[j], xs[i + 1], ys[j]] : [xs[i], ys[j], xs[i], ys[j + 1]];
      let fa = f[a], fb = f[b];
      const size = Math.min(Math.abs(fa), Math.abs(fb));
      // A few safeguarded secant steps put the point on the curve itself. They also tell a zero from a pole.
      for (let n = 0; n < 7; n++) {
        const t = n % 3 === 2 ? 0.5 : Math.max(0.02, Math.min(0.98, fa / (fa - fb)));
        const x = ax + t * (bx - ax), y = ay + t * (by - ay), value = exact(x, y);
        if (!Number.isFinite(value)) { fa = Infinity; break; }
        if (value >= 0 === fa >= 0) { ax = x; ay = y; fa = value; } else { bx = x; by = y; fb = value; }
        if (Math.min(Math.abs(fa), Math.abs(fb)) <= 1e-6 * size) break;
      }
      const t = fa / (fa - fb);
      if (Math.min(Math.abs(fa), Math.abs(fb)) <= size) point = [ax + t * (bx - ax), ay + t * (by - ay)];
    }
    points.set(key, point);
    return key;
  };

  const links = new Map(); // edge -> edges it is joined to
  const join = (p, q) => {
    if (!points.get(p) || !points.get(q)) return;
    for (const [a, b] of [[p, q], [q, p]]) links.has(a) ? links.get(a).push(b) : links.set(a, [b]);
  };
  for (let j = 0; j < h - 1; j++) {
    for (let i = 0; i < w - 1; i++) {
      const k = j * w + i;
      const a = f[k], b = f[k + 1], c = f[k + w + 1], d = f[k + w];
      const code = (a >= 0 ? 1 : 0) | (b >= 0 ? 2 : 0) | (c >= 0 ? 4 : 0) | (d >= 0 ? 8 : 0);
      if (code === 0 || code === 15) continue;
      if (inside && !(inside(k) || inside(k + 1) || inside(k + w + 1) || inside(k + w))) continue;
      const bottom = () => crossing(i, j, true), top = () => crossing(i, j + 1, true), left = () => crossing(i, j, false), right = () => crossing(i + 1, j, false);
      if (code === 5 || code === 10) { // two pieces: the sign in the middle says which corners belong together
        const middle = a + b + c + d >= 0;
        if ((code === 5) === middle) { join(left(), top()); join(bottom(), right()); } else { join(left(), bottom()); join(top(), right()); }
        continue;
      }
      const edges = [];
      if (a >= 0 !== b >= 0) edges.push(bottom());
      if (b >= 0 !== c >= 0) edges.push(right());
      if (c >= 0 !== d >= 0) edges.push(top());
      if (d >= 0 !== a >= 0) edges.push(left());
      join(...edges);
    }
  }

  const lines = [];
  const walk = (start) => {
    const line = [...points.get(start)];
    let at = start;
    while (links.get(at)?.length) {
      const next = links.get(at).pop();
      const back = links.get(next);
      back.splice(back.indexOf(at), 1);
      line.push(...points.get(next));
      at = next;
    }
    if (line.length >= 4) lines.push(Float64Array.from(line));
  };
  for (const [edge, joined] of links) if (joined.length === 1) walk(edge); // lines with ends first, then closed ones
  for (const [edge, joined] of links) if (joined.length) walk(edge);
  return lines;
}

/** The area where a function on a grid is positive: whole cells joined into strips, and the cut ones as polygons. */
function filled(xs, ys, f) {
  const w = xs.length, h = ys.length, areas = [];
  const value = (k) => (Number.isFinite(f[k]) ? f[k] : f[k] === Infinity ? 1e300 : -1e300);
  for (let j = 0; j < h - 1; j++) {
    let start = -1;
    const flush = (end) => {
      if (start >= 0) areas.push(Float64Array.of(xs[start], ys[j], xs[end], ys[j], xs[end], ys[j + 1], xs[start], ys[j + 1]));
      start = -1;
    };
    for (let i = 0; i < w - 1; i++) {
      const k = j * w + i;
      const corner = [[xs[i], ys[j], value(k)], [xs[i + 1], ys[j], value(k + 1)], [xs[i + 1], ys[j + 1], value(k + w + 1)], [xs[i], ys[j + 1], value(k + w)]];
      const inside = corner.filter(([, , v]) => v > 0).length;
      if (inside === 4) { if (start < 0) start = i; continue; }
      flush(i);
      if (!inside) continue;
      const polygon = [];
      corner.forEach(([x, y, v], n) => {
        const [X, Y, V] = corner[(n + 1) % 4];
        if (v > 0) polygon.push(x, y);
        if (v > 0 !== V > 0) { const t = v / (v - V); polygon.push(x + t * (X - x), y + t * (Y - y)); }
      });
      areas.push(Float64Array.from(polygon));
    }
    flush(w - 1);
  }
  return areas;
}

/** Places where a sampled function changes sign, narrowed down by halving. A pole changes sign too, and is left out. */
export function signChanges(f, from, to, steps = 800) {
  const at = Float64Array.from({ length: steps + 1 }, (_, i) => from + ((to - from) * (i + 0.00137)) / steps);
  const values = f(at), found = [];
  for (let i = 0; i < steps; i++) {
    let a = at[i], b = at[i + 1], fa = values[i], fb = values[i + 1];
    if (!Number.isFinite(fa) || !Number.isFinite(fb) || fa === 0 || fa > 0 === fb > 0) { if (fa === 0) found.push(a); continue; }
    const size = Math.max(Math.abs(fa), Math.abs(fb));
    for (let n = 0; n < 60 && Math.abs(b - a) > 1e-15 * Math.max(1, Math.abs(a)); n++) {
      const middle = (a + b) / 2, [value] = f(Float64Array.of(middle));
      if (!Number.isFinite(value)) { fa = Infinity; break; }
      if (value > 0 === fa > 0) { a = middle; fa = value; } else { b = middle; fb = value; }
    }
    if (Math.min(Math.abs(fa), Math.abs(fb)) <= size) found.push(tidy((a + b) / 2, (to - from) / steps));
  }
  return found;
}

/** 0.99999999999 is 1: take a short number when it lies within rounding of the one that was found. */
function tidy(x, scale) {
  const short = Number(x.toPrecision(11));
  return Math.abs(x) < 1e-9 * scale ? 0 : short;
}

/**
 * The points worth reading off y = g(x) or x = g(y) in a window: where it meets the axes, and where it turns.
 * @returns {{kind: 'zero' | 'start' | 'maximum' | 'minimum', x: number, y: number}[]}
 */
export function features(curve, window) {
  const upright = curve.along === 'x';
  const [from, to] = upright ? [window.x0, window.x1] : [window.y0, window.y1];
  const point = (kind, at, value) => (upright ? { kind, x: at, y: value } : { kind, x: value, y: at });
  const found = signChanges((at) => curve.column(at)[0], from, to).map((at) => point('zero', at, 0));
  if (from < 0 && to > 0) {
    const [[value]] = curve.column(Float64Array.of(0));
    if (Number.isFinite(value)) found.push(point('start', 0, value));
  }
  for (const at of signChanges((places) => curve.column(places, 1)[1], from, to)) {
    const [[value], , [bend]] = curve.column(Float64Array.of(at), 2);
    if (Number.isFinite(value) && Math.abs(bend) > 1e-9) found.push(point(bend < 0 ? 'maximum' : 'minimum', at, tidy(value, 1)));
  }
  return found;
}

/** Where y = g(x) meets another curve. Putting g into the other equation leaves one unknown, so this is a search for zeros. */
export function crossings(curve, other, window) {
  const upright = curve.along === 'x';
  const [from, to] = upright ? [window.x0, window.x1] : [window.y0, window.y1];
  let gap;
  if (other instanceof ExplicitCurve && other.along === curve.along) {
    gap = (at) => { const a = curve.column(at)[0], b = other.column(at)[0]; return Float64Array.from(a, (value, i) => value - b[i]); };
  } else if (other instanceof ExplicitCurve) {
    gap = (at) => { const across = curve.column(at)[0], b = other.column(across)[0]; return Float64Array.from(b, (value, i) => at[i] - value); };
  } else if (other instanceof Region && other.equation) {
    gap = (at) => { const across = curve.column(at)[0]; return other.program.evaluate(upright ? [at, across] : [across, at], other.values, at.length)[0][0]; };
  } else return [];
  return signChanges(gap, from, to).map((at) => {
    const [[value]] = curve.column(Float64Array.of(at));
    return upright ? { kind: 'crossing', x: at, y: tidy(value, 1) } : { kind: 'crossing', x: tidy(value, 1), y: at };
  });
}
