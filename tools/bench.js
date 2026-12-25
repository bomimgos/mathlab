/** Times surface sampling, the work behind every slider step. Run with `npm run bench`. */
import { FormulaField } from '../src/math/field.js';
import { Flow } from '../src/math/flow.js';
import { fluxIntegrals } from '../src/math/flux.js';
import { parse } from '../src/math/parser.js';
import { ParametricSurface, tessellate } from '../src/math/surface.js';

const turn = [0, 2 * Math.PI];
const cases = {
  torus: [['(R+a*cos(v))*cos(u)', '(R+a*cos(v))*sin(u)', 'a*sin(v)'], { u: turn, v: turn }, { R: 2, a: 0.7 }],
  ripple: [['u', 'v', 'h*cos(k*sqrt(u^2+v^2))*exp(-0.25*(u^2+v^2))'], { u: [-3, 3], v: [-3, 3] }, { h: 0.6, k: 3 }],
};
for (const [name, [formulas, domain, parameters]] of Object.entries(cases)) {
  const trees = formulas.map(parse);
  const { program } = new ParametricSurface(trees, domain, parameters);
  for (const n of [64, 128, 256]) {
    const times = Array.from({ length: 80 }, () => {
      const start = performance.now();
      tessellate(new ParametricSurface(trees, domain, parameters, program), n, n); // as after a slider moves
      return performance.now() - start;
    }).slice(20).sort((a, b) => a - b); // the first runs only warm up the compiler
    console.log(`${name.padEnd(7)} ${n} x ${n}: median ${times[30].toFixed(2)} ms, 90th percentile ${times[54].toFixed(2)} ms`);
  }
}

const time = (name, run) => {
  const times = Array.from({ length: 80 }, () => { const start = performance.now(); run(); return performance.now() - start; }).slice(20).sort((a, b) => a - b);
  console.log(`${name}: median ${times[30].toFixed(2)} ms, 90th percentile ${times[54].toFixed(2)} ms`);
};
const charge = new FormulaField(['x', 'y', 'z'].map((axis) => parse(`${axis}/(x^2+y^2+z^2)^1.5`)));
const ball = new ParametricSurface(['0.5+cos(v)*cos(u)', 'cos(v)*sin(u)', 'sin(v)'].map(parse), { u: turn, v: [-Math.PI / 2, Math.PI / 2] });
time('flux of a point charge', () => fluxIntegrals(ball, charge));
const lorenz = new FormulaField(['10(y-x)', 'x*(28-10z)-y', '10x*y-8/3*z'].map(parse));
time('8 Lorenz lines from the start', () => new Flow(lorenz, Array.from({ length: 8 }, (_, i) => [0.1 + i / 1e4, 0, 2]), { reach: 20 }).until(12));
