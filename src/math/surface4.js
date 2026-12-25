/**
 * The three-dimensional shadow of a surface that lives in four dimensions.
 *
 * The formulas give x, y, z and w with all their derivatives. A turn is linear, so it acts on derivatives as it does on
 * points. The perspective factor g = eye / (eye - w) is not, but the chain and product rules give the derivatives of
 * the shadow exactly. So the shadow is a surface like any other: it has tangent planes, curvature and flux.
 */
import { Program } from './program.js';
import { turned } from './polytope.js';
import { Surface } from './surface.js';

const PAIRS = [[1, 1], [1, 2], [2, 2]]; // the second derivatives uu, uv, vv are components 3, 4, 5

export class ShadowSurface extends Surface {
  /**
   * @param {object[]} trees syntax trees for x, y, z, w
   * @param {{turns: [number, number, number][], eye: number, program?: Program}} options an infinite eye drops w
   */
  constructor(trees, domain, parameters, { turns, eye, program }) {
    super(domain);
    const names = Object.keys(parameters);
    this.program = program ?? new Program(trees, ['u', 'v'], names);
    this.values = names.map((name) => parameters[name]);
    this.eye = eye;
    // Row i holds how much of each old coordinate goes into the new coordinate i.
    const images = turned([0, 1, 2, 3].map((j) => [0, 1, 2, 3].map((i) => (i === j ? 1 : 0))), turns);
    this.rows = [0, 1, 2, 3].map((i) => images.map((image) => image[i]));
  }

  sample(us, vs, order = 1) { return this.#project(this.program.evaluateGrid(us, vs, this.values, order)); }
  sampleAt(us, vs, order = 2) { return this.#project(this.program.evaluate([us, vs], this.values, us.length, order)); }

  jet(u, v) {
    const [x, y, z] = this.sampleAt([u], [v], 2);
    const vector = (c) => [x[c][0], y[c][0], z[c][0]];
    return { p: vector(0), ru: vector(1), rv: vector(2), ruu: vector(3), ruv: vector(4), rvv: vector(5) };
  }

  /** Coordinate i after turning, for one component of the jet. */
  #turn(axes, i, c) {
    const [a, b, d, e] = this.rows[i], x = axes[0][c], y = axes[1][c], z = axes[2][c], w = axes[3][c];
    const out = new Float64Array(x.length);
    for (let p = 0; p < out.length; p++) out[p] = a * x[p] + b * y[p] + d * z[p] + e * w[p];
    return out;
  }

  /** The jets of the shadow. They also carry `hidden`, the coordinate that a shadow loses, for colouring. */
  #project(axes) {
    const parts = axes[0].map((_, c) => c), { eye } = this;
    const [X, Y, Z, W] = [0, 1, 2, 3].map((i) => parts.map((c) => this.#turn(axes, i, c)));
    if (eye !== Infinity) {
      const g = perspective(W, eye);
      for (const f of [X, Y, Z]) timesFactor(f, g);
    }
    return Object.assign([X, Y, Z], { hidden: W[0] });
  }
}

/** The factor eye / (eye - w) with its derivatives, from the derivatives of w. */
function perspective(W, eye) {
  const count = W[0].length, g = W.map(() => new Float64Array(count)), w = W[0], value = g[0];
  for (let p = 0; p < count; p++) {
    const h = eye - w[p];
    value[p] = h > 1e-6 * eye ? eye / h : NaN; // behind the eye there is no shadow
  }
  for (const i of W.length > 1 ? [1, 2] : []) {
    const out = g[i], wi = W[i];
    for (let p = 0; p < count; p++) out[p] = (value[p] * wi[p]) / (eye - w[p]);
  }
  if (W.length > 3) PAIRS.forEach(([i, j], k) => {
    const out = g[3 + k], wi = W[i], wj = W[j], wij = W[3 + k];
    for (let p = 0; p < count; p++) { const h = eye - w[p]; out[p] = (value[p] * (wij[p] + (2 * wi[p] * wj[p]) / h)) / h; }
  });
  return g;
}

/** Product rule, in place. The highest derivatives come first, because they need the lower ones unchanged. */
function timesFactor(f, g) {
  const count = f[0].length, f0 = f[0], g0 = g[0];
  if (f.length > 3) PAIRS.forEach(([i, j], k) => {
    const out = f[3 + k], fi = f[i], fj = f[j], gi = g[i], gj = g[j], gij = g[3 + k];
    for (let p = 0; p < count; p++) out[p] = out[p] * g0[p] + fi[p] * gj[p] + fj[p] * gi[p] + f0[p] * gij[p];
  });
  for (const i of f.length > 1 ? [1, 2] : []) {
    const out = f[i], gi = g[i];
    for (let p = 0; p < count; p++) out[p] = out[p] * g0[p] + f0[p] * gi[p];
  }
  for (let p = 0; p < count; p++) f0[p] *= g0[p];
}
