import { Color } from 'three';
import { stepsFrom } from '../../math/graph.js';
import { hue } from '../../render/colors.js';
import { solidView } from '../../render/solid-view.js';
import { examples } from './examples.js';
import { familyType, layoutType, listType } from './graph-types.js';
import { createGraphView } from './graph-view.js';
import { createNetView } from './net-view.js';
import { runType } from './run-type.js';
import { createRunView } from './run-view.js';
import { cutType, hullType, netType, solidType } from './solid-types.js';

/** The selected graph or polyhedron, or else the first one that will do. */
const chooseSource = (fits) => ({ document, evaluator, selected }) => {
  const found = document.all().filter(({ id, type }) => {
    const value = document.registry.get(type).valueKind === 'cellComplex' && evaluator.result(id).value;
    return value && fits(value);
  });
  return { source: (found.find(({ id }) => id === selected) ?? found[0])?.id ?? null };
};
const anything = chooseSource(() => true), withFaces = chooseSource((complex) => complex.faces.length > 0);

/** Search from the first vertex to one of the farthest. */
function startRun(context) {
  const { source } = anything(context);
  const complex = source && context.evaluator.result(source).value;
  if (!complex) return { source };
  const steps = stepsFrom(complex, 0).map((x) => (x < Infinity ? x : -1));
  return { source, start: complex.names[0], goal: complex.names[steps.indexOf(Math.max(...steps))] };
}

const cutColor = (kind) => new Color(hue(kind)); // 0: what is left of an old face, 1: a new one

export function install({ registry, addExamples }) {
  for (const type of [familyType, listType]) registry.register({ ...type, createView: createGraphView });
  registry.register({ ...layoutType, createView: createGraphView, initialProps: anything });
  registry.register({ ...runType, createView: createRunView, initialProps: startRun });
  for (const type of [solidType, hullType]) registry.register({ ...type, createView: solidView() });
  registry.register({ ...cutType, createView: solidView(cutColor), initialProps: withFaces });
  registry.register({ ...netType, createView: createNetView, initialProps: withFaces });
  addExamples(examples);
}
