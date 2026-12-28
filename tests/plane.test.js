import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MathDocument } from '../src/core/document.js';
import { Evaluator } from '../src/core/evaluator.js';
import { insertObject, lineToParameter, openExample } from '../src/core/insert.js';
import { renameObject } from '../src/core/naming.js';
import { Registry } from '../src/core/registry.js';
import { Selection } from '../src/core/selection.js';
import { fromText, toText } from '../src/core/storage.js';
import * as parameters from '../src/modules/parameters/index.js';
import * as plane from '../src/modules/plane/index.js';
import { examples as surfaceExamples } from '../src/modules/surfaces/examples.js';
import { surfaceType } from '../src/modules/surfaces/surface-type.js';
import { tangentPlaneType } from '../src/modules/surfaces/tangent-plane-type.js';
import { toPdf } from '../src/plane/paint-pdf.js';
import { PlaneScene } from '../src/plane/scene.js';
import { close } from './helpers.js';

function workspace() {
  const registry = new Registry();
  for (const module of [parameters, plane]) module.install({ registry });
  for (const type of [surfaceType, tangentPlaneType]) registry.register(type); // their views need WebGL, so the module is not installed whole
  const document = new MathDocument(registry), evaluator = new Evaluator(document), selection = new Selection(document);
  const context = { document, evaluator, selection };
  return {
    ...context, context, registry,
    line: (text, props) => insertObject(context, 'plane.expression', { props: { line: text, ...props } }),
    result: (id) => evaluator.result(id),
    set: (id, props) => document.transact('Set', (edit) => edit.setProps(id, props)),
    find: (name) => document.all().find((object) => object.name === name)?.id,
  };
}
const window = { x0: -10, x1: 10, y0: -8, y1: 8, width: 1000, height: 800 };
const jet = (w, id, x) => w.result(id).value.curve.jet(x)[0];

test('a function can be used by other lines, by its derivative, and by a surface', () => {
  const w = workspace();
  insertObject(w.context, 'parameters.number', { name: 'a', props: { value: '2' } });
  const f = w.line('f(s) = a s^2');
  const g = w.line('y = f(x + 1) - f(x)');
  const slope = w.line("y = f'(x)"), bend = w.line("f''(x) + 0x");
  assert.equal(w.result(g).error, null);
  close(jet(w, f, 3), 18);
  close(jet(w, g, 3), 14);
  close(jet(w, slope, 3), 12);
  close(jet(w, bend, 3), 4);
  const s = insertObject(w.context, 'surfaces.parametric', { props: { x: 'u', y: 'v', z: 'f(u) + v' } });
  assert.equal(w.result(s).error, null);
  // A slider moves everything that is built on it, also through a function.
  w.set(w.find('a'), { value: '3' });
  close(jet(w, g, 3), 21);
  close(jet(w, slope, 3), 18);
  // Take the function away, and f(x) is a product with a name that nothing defines.
  w.set(f, { line: 'y = 1' });
  assert.equal(w.result(g).error.unknownName, 'f');
});

test('functions of two inputs, wrong use, circles and repeated names', () => {
  const w = workspace();
  w.line('h(p, q) = p q + 1');
  close(jet(w, w.line('y = h(x, 2)'), 5), 11);
  assert.match(w.result(w.line('y = h(x)')).error.message, /takes 2 numbers/);
  const k = w.line('k(x) = k(x - 1)');
  assert.match(w.result(k).error.message, /Circular/);
  assert.match(w.result(w.line('h(x) = 1')).error.message, /already defined/);
});

test('a line a = 2 becomes a slider, and renaming it rewrites the lines that use it', () => {
  const w = workspace();
  const curve = w.line('y = a x {x < a}'), assign = w.line('a = 12');
  const slider = lineToParameter(w.context, assign);
  assert.deepEqual(w.document.get(slider).props, { value: '12', min: -100, max: 100 });
  close(jet(w, curve, 2), 24);
  renameObject(w.document, slider, 'steep');
  assert.equal(w.document.get(curve).props.line, 'y = steep x {x < steep}');
  assert.equal(lineToParameter(w.context, curve), null);
});

test('dragging a point writes numbers where numbers were typed, and moves sliders named there', () => {
  const w = workspace();
  insertObject(w.context, 'parameters.number', { name: 'a', props: { value: '1' } });
  const id = w.line('(a, -2), (0.5, a + 1)');
  const [first, second] = new PlaneScene(w.context).handles();
  assert.deepEqual(first.move([3.14159, 4.2], 0.02).map(({ patch }) => patch), [{ line: '(a, 4.2), (0.5, a + 1)' }, { value: '3.14' }].reverse().sort((a) => ('line' in a ? 1 : -1)));
  assert.deepEqual(second.move([7, 7], 0.02), [{ id, patch: { line: '(a, -2), (7, a + 1)' } }]);
});

test('tangent lines and areas follow their curve', () => {
  const w = workspace();
  const curve = w.line('y = x^2');
  const tangent = w.result(insertObject(w.context, 'plane.tangent', { props: { at: '3' } })).value;
  assert.deepEqual([tangent.value, tangent.slope], [9, 6]);
  const area = insertObject(w.context, 'plane.area', { props: { curve, from: '0', to: '3', method: 'left', count: 3 } });
  close(w.result(area).value.signed.value, 9);
  close(w.result(area).value.sum, 5);
  w.set(area, { second: w.line('y = 3x') });
  close(w.result(area).value.signed.value, -4.5, 1e-9);
  assert.match(w.result(insertObject(w.context, 'plane.tangent', { props: { curve: w.line('x^2 + y^2 = 1') } })).error.message, /needs a graph/);
});

test('every example works, and leaves the other tool alone', () => {
  const w = workspace();
  openExample(w.context, surfaceExamples[0]);
  const kept = w.document.all().filter(({ type }) => type.startsWith('surfaces')).length;
  for (const example of plane.planeExamples) {
    openExample(w.context, example, 'plane');
    for (const { id, name } of w.document.all()) assert.equal(w.result(id).error, null, `${example.title}: ${name}`);
    assert.equal(w.document.all().filter(({ type }) => type.startsWith('surfaces')).length, kept);
    const items = new PlaneScene(w.context).objects(window);
    assert.ok(items.some(({ lines }) => lines?.length));
    assert.ok(items.flatMap(({ lines, areas }) => lines ?? areas ?? []).every((line) => line.every(Number.isFinite)));
  }
});

test('files keep every tool, and files from before there were tools still open', () => {
  const w = workspace();
  w.line('y = x');
  const { objects, tools } = fromText(toText(w.document, null, { latex: { source: 'hi' } }), w.registry);
  assert.equal(objects.length, 1);
  assert.equal(tools.latex.source, 'hi');
  assert.deepEqual(fromText('{"format":"mathlab","version":1,"objects":[]}', w.registry).tools, {});
});

test('a picture becomes a PDF whose table points at its objects', () => {
  const w = workspace();
  w.line('y = sin(x)', { label: 'wave (π)' });
  const text = Buffer.from(toPdf(new PlaneScene(w.context).picture(window, { line: '#2c3947', text: '#4c5661', grid: 1.6 }), window)).toString('latin1');
  const offsets = [...text.matchAll(/^(\d{10}) 00000 n/gm)].map(([, offset]) => Number(offset));
  offsets.forEach((offset, i) => assert.ok(text.startsWith(`${i + 1} 0 obj`, offset)));
  assert.ok(text.includes('(wave \\() Tj') && text.includes('/F2'));
});
