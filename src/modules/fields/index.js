import { examples } from './examples.js';
import { gradientType, levelType, scalarFieldType, vectorFieldType } from './field-types.js';
import { createFieldView } from './field-view.js';
import { flowType } from './flow-type.js';
import { createFlowView } from './flow-view.js';
import { fluxType } from './flux-type.js';
import { createFluxView } from './flux-view.js';
import { createLevelView } from './level-view.js';
import { probeType } from './probe-type.js';
import { createProbeView } from './probe-view.js';

/** Fill each reference with the selected object where its kind fits, and otherwise with the first that does. */
const connect = (type) => ({ document, selected }) => Object.fromEntries(Object.entries(type.props)
  .filter(([, spec]) => spec.kind === 'ref')
  .map(([prop, { accepts }]) => {
    const fitting = document.all().filter((object) => document.registry.get(object.type).valueKind === accepts);
    return [prop, (fitting.find(({ id }) => id === selected) ?? fitting[0])?.id ?? null];
  }));

export function install({ registry, addExamples }) {
  registry.register(scalarFieldType);
  for (const [type, createView] of [
    [vectorFieldType, createFieldView], [gradientType, createFieldView], [levelType, createLevelView],
    [probeType, createProbeView], [flowType, createFlowView], [fluxType, createFluxView],
  ]) registry.register({ ...type, createView, initialProps: connect(type) });
  addExamples(examples);
}
