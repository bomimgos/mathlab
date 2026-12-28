/** The 2D calculator's objects: expressions, tangent lines and areas. */
import { area } from './area-type.js';
import { expression } from './expression-type.js';
import { tangent } from './tangent-type.js';

export { planeExamples } from './examples.js';

export function install({ registry }) {
  for (const type of [expression, tangent, area]) registry.register(type);
}
