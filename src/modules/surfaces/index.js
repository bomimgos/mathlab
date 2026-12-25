import { createSurfaceView } from '../../render/surface-view.js';
import { examples } from './examples.js';
import { surfaceType } from './surface-type.js';
import { tangentPlaneType } from './tangent-plane-type.js';
import { createTangentPlaneView } from './tangent-plane-view.js';

/** The types without their views live in their own files, so tests can use them without Three.js. */
export function install({ registry, addExamples }) {
  registry.register({ ...surfaceType, createView: createSurfaceView });
  registry.register({
    ...tangentPlaneType,
    createView: createTangentPlaneView,
    /** Attach a new plane to the selected surface, or to the first one, at the middle of its domain. */
    initialProps({ document, evaluator, selected }) {
      const surfaces = document.all().filter((object) => document.registry.get(object.type).valueKind === 'surface');
      const surface = surfaces.find((object) => object.id === selected) ?? surfaces[0];
      if (!surface) return {};
      const domain = evaluator.result(surface.id).value?.domain;
      const middle = ([low, high]) => String(Number(((low + high) / 2).toPrecision(4)));
      return { surface: surface.id, ...(domain && { u: middle(domain.u), v: middle(domain.v) }) };
    },
  });
  addExamples(examples);
}
