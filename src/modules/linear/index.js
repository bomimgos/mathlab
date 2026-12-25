import { createSurfaceView } from '../../render/surface-view.js';
import { examples } from './examples.js';
import { matrixType } from './matrix-type.js';
import { createMatrixView } from './matrix-view.js';
import { transformedType } from './transformed-type.js';

export function install({ registry, addExamples }) {
  registry.register({ ...matrixType, createView: createMatrixView });
  registry.register({
    ...transformedType,
    createView: createSurfaceView,
    /** Use the selected surface or matrix where there is one, and the first of the other kind. */
    initialProps({ document, selected }) {
      const find = (kind) => {
        const all = document.all().filter((object) => document.registry.get(object.type).valueKind === kind);
        return (all.find((object) => object.id === selected) ?? all[0])?.id ?? null;
      };
      return { surface: find('surface'), matrix: find('linearMap') };
    },
  });
  addExamples(examples);
}
