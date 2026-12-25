import { solidView } from '../../render/solid-view.js';
import { createSurfaceView } from '../../render/surface-view.js';
import { examples } from './examples.js';
import { polytopeType } from './polytope-type.js';
import { createPolytopeView } from './polytope-view.js';
import { sliceType } from './slice-type.js';
import { surface4Type } from './surface-type.js';
import { dragToTurn } from './drag-to-turn.js';

/** The selected polytope, or else the first one in four dimensions. */
function choosePolytope({ document, evaluator, selected }) {
  const found = document.all().filter(({ id, type }) => type === polytopeType.type && evaluator.result(id).value?.polytope.dimension === 4);
  return { source: (found.find(({ id }) => id === selected) ?? found[0])?.id ?? null };
}

/** The usual surface view, which can also be pulled through the fourth dimension. */
function createShadowView(context) {
  const view = createSurfaceView(context), turn = dragToTurn(() => 2);
  return {
    ...view,
    update(state) { turn.update(state); view.update(state); },
    pick: (...args) => turn.picked(view.pick(...args)),
    draggable: () => turn.draggable(),
    drag: (raycaster) => turn.drag(raycaster),
  };
}

export function install({ registry, addExamples }) {
  registry.register({ ...polytopeType, createView: createPolytopeView });
  registry.register({ ...sliceType, createView: solidView(), initialProps: choosePolytope });
  registry.register({ ...surface4Type, createView: createShadowView });
  addExamples(examples);
}
