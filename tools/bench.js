/** Times surface sampling, the work behind every slider step. Run with `npm run bench`. */
import { parse } from '../src/math/parser.js';
import { ParametricSurface, tessellate } from '../src/math/surface.js';

const turn = [0, 2 * Math.PI];
const cases = {
  torus: [['(R+a*cos(v))*cos(u)', '(R+a*cos(v))*sin(u)', 'a*sin(v)'], { u: turn, v: turn }, { R: 2, a: 0.7 }],
  ripple: [['u', 'v', 'h*cos(k*sqrt(u^2+v^2))*exp(-0.25*(u^2+v^2))'], { u: [-3, 3], v: [-3, 3] }, { h: 0.6, k: 3 }],
};
for (const [name, [formulas, domain, parameters]] of Object.entries(cases)) {
  const surface = new ParametricSurface(formulas.map(parse), domain, parameters);
  for (const n of [64, 128, 256]) {
    const times = Array.from({ length: 80 }, () => {
      const start = performance.now();
      tessellate(surface, n, n);
      return performance.now() - start;
    }).slice(20).sort((a, b) => a - b); // the first runs only warm up the compiler
    console.log(`${name.padEnd(7)} ${n} x ${n}: median ${times[30].toFixed(2)} ms, 90th percentile ${times[54].toFixed(2)} ms`);
  }
}
