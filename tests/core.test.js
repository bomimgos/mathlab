import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MathDocument } from '../src/core/document.js';
import { Appearance, recolor } from '../src/core/appearance.js';
import * as looks from '../src/core/looks.js';
import { Evaluator } from '../src/core/evaluator.js';
import { insertObject, openExample } from '../src/core/insert.js';
import { nameProblem, renameObject, uniqueName } from '../src/core/naming.js';
import { Registry } from '../src/core/registry.js';
import { Selection } from '../src/core/selection.js';
import { fromText, toText } from '../src/core/storage.js';
import { examples as curvatureExamples } from '../src/modules/curvature/examples.js';
import { geodesicType } from '../src/modules/curvature/geodesic-type.js';
import { mapType } from '../src/modules/curvature/map-type.js';
import { pointType } from '../src/modules/curvature/point-type.js';
import { examples as dimensionExamples } from '../src/modules/dimensions/examples.js';
import { polytopeType } from '../src/modules/dimensions/polytope-type.js';
import { sliceType } from '../src/modules/dimensions/slice-type.js';
import { surface4Type } from '../src/modules/dimensions/surface-type.js';
import { examples as fieldExamples } from '../src/modules/fields/examples.js';
import { gradientType, levelType, scalarFieldType, vectorFieldType } from '../src/modules/fields/field-types.js';
import { flowType } from '../src/modules/fields/flow-type.js';
import { fluxType } from '../src/modules/fields/flux-type.js';
import { probeType } from '../src/modules/fields/probe-type.js';
import { examples as graphExamples } from '../src/modules/graphs/examples.js';
import { familyType, layoutType, listType } from '../src/modules/graphs/graph-types.js';
import { runType } from '../src/modules/graphs/run-type.js';
import { cutType, hullType, netType, solidType } from '../src/modules/graphs/solid-types.js';
import { examples as linearExamples } from '../src/modules/linear/examples.js';
import { matrixType } from '../src/modules/linear/matrix-type.js';
import { transformedType } from '../src/modules/linear/transformed-type.js';
import { parameter } from '../src/modules/parameters/index.js';
import { examples as surfaceExamples } from '../src/modules/surfaces/examples.js';
import { surfaceType } from '../src/modules/surfaces/surface-type.js';
import { tangentPlaneType } from '../src/modules/surfaces/tangent-plane-type.js';
import { keyName } from '../src/ui/commands.js';
import { close, random } from './helpers.js';

function workspace() {
  const registry = new Registry();
  const counts = {};
  for (const type of [parameter, surfaceType, tangentPlaneType, matrixType, transformedType,
    scalarFieldType, vectorFieldType, gradientType, levelType, flowType, fluxType, probeType,
    mapType, pointType, geodesicType,
    familyType, listType, layoutType, runType, solidType, hullType, cutType, netType, polytopeType, sliceType, surface4Type]) {
    registry.register({ ...type, compute(...args) { counts[type.type] = (counts[type.type] ?? 0) + 1; return type.compute(...args); } });
  }
  const document = new MathDocument(registry);
  const evaluator = new Evaluator(document);
  const add = (type, name, props) => document.transact('Add', (edit) => edit.add({ type, name, props }));
  return {
    registry, document, evaluator, counts,
    number: (name, value) => add('parameters.number', name, { value }),
    surface: (name, props) => add('surfaces.parametric', name, props),
    plane: (name, props) => add('surfaces.tangentPlane', name, props),
    set: (id, props, options) => document.transact('Edit', (edit) => edit.setProps(id, props), options),
    value: (id) => evaluator.result(id).value,
    error: (id) => evaluator.result(id).error,
  };
}

test('values follow their dependencies, in any order of creation', () => {
  const w = workspace();
  const b = w.number('b', '2*a');
  assert.equal(w.error(b).unknownName, 'a');
  const a = w.number('a', '3');
  assert.equal(w.value(b), 6);
  w.set(a, { value: '5' });
  assert.equal(w.value(b), 10);
});

test('only what depends on an edit is recomputed', () => {
  const w = workspace();
  const a = w.number('a', '1');
  w.number('c', '1');
  w.surface('uses a', { z: 'a*u' });
  const other = w.surface('uses c', { z: 'c*v' });
  const before = w.value(other);
  w.counts['surfaces.parametric'] = 0;
  w.set(a, { value: '2' });
  assert.equal(w.counts['surfaces.parametric'], 1);
  w.set(a, { value: '4/2' }); // different text, same number: stops at the parameter
  assert.equal(w.counts['surfaces.parametric'], 1);
  w.set(other, { color: '#ffffff' }); // appearance never recomputes
  assert.equal(w.value(other), before);
  assert.equal(w.counts['surfaces.parametric'], 1);
});

test('changing a number keeps the compiled program', () => {
  const w = workspace();
  const a = w.number('a', '1');
  const s = w.surface('s', { z: 'a*u' });
  const { program } = w.value(s);
  w.set(a, { value: '2' });
  assert.equal(w.value(s).program, program);
  w.set(s, { z: 'a*v' });
  assert.notEqual(w.value(s).program, program);
});

test('circular definitions are named, and recover when broken', () => {
  const w = workspace();
  const a = w.number('a', 'b+1'), b = w.number('b', 'c'), c = w.number('c', 'a'), d = w.number('d', 'a');
  assert.equal(w.error(a).message, 'Circular definition: “a” → “b” → “c” → “a”');
  assert.match(w.error(d).message, /^Uses “a”/);
  w.set(c, { value: '1' });
  assert.deepEqual([a, b, c, d].map(w.value), [2, 1, 1, 2]);
});

test('an object that used something deleted says so, and undo restores it', () => {
  const w = workspace();
  const s = w.surface('s', { z: 'u*v' });
  const p = w.plane('p', { surface: s });
  close(w.value(p).K, -1);
  w.document.transact('Delete', (edit) => edit.remove(s));
  assert.match(w.error(p).message, /deleted/);
  w.document.undo();
  close(w.value(p).K, -1);
});

test('a point outside the domain and a surface with an empty domain are errors', () => {
  const w = workspace();
  const s = w.surface('s', {});
  const p = w.plane('p', { surface: s, v: '9' });
  assert.equal(w.error(p).prop, 'v');
  w.set(s, { uMin: '3' });
  assert.equal(w.error(s).prop, 'uMax');
  assert.match(w.error(p).message, /Uses “s”/);
});

test('renaming a parameter rewrites formulas but not local variables', () => {
  const w = workspace();
  const a = w.number('a', '2');
  const s = w.surface('s', { z: 'a*u + sin( a )' });
  renameObject(w.document, a, 'height');
  assert.equal(w.document.get(s).props.z, 'height*u + sin( height )');
  assert.equal(w.error(s), null);
  w.document.undo();
  assert.equal(w.document.get(s).props.z, 'a*u + sin( a )');
  for (const bad of ['u', 'sin', 'pi', '2a', '']) assert.ok(nameProblem(w.document, bad, { symbol: true }), bad);
  assert.equal(uniqueName(w.document, 'a', { symbol: true }), 'a_2');
});

test('a failed transaction leaves no trace', () => {
  const w = workspace();
  const a = w.number('a', '1');
  const before = toText(w.document);
  assert.throws(() => w.document.transact('Broken', (edit) => { edit.setProps(a, { value: '9' }); edit.setProps(a, { nope: 1 }); }));
  assert.equal(toText(w.document), before);
  assert.equal(w.document.undoLabel, 'Add');
});

test('merged edits undo together', () => {
  const w = workspace();
  const a = w.number('a', '1');
  for (let i = 2; i < 50; i++) w.set(a, { value: `${i}` }, { merge: 'drag' });
  w.document.undo();
  assert.equal(w.value(a), 1);
  w.document.redo();
  assert.equal(w.value(a), 49);
});

test('random edits: undo and redo are exact, and incremental results equal a full recomputation', () => {
  const next = random(42);
  const pick = (list) => list[Math.floor(next() * list.length)];
  for (let round = 0; round < 20; round++) {
    const w = workspace();
    const states = [toText(w.document)];
    for (let step = 0; step < 60; step++) {
      const objects = w.document.all();
      const target = objects.length ? pick(objects) : null;
      const before = toText(w.document);
      w.document.transact('Edit', (edit) => {
        const action = next();
        if (!target || action < 0.35) {
          const kind = pick(['parameters.number', 'surfaces.parametric', 'surfaces.tangentPlane']);
          const name = kind === 'parameters.number' ? pick(['a', 'b', 'c', 'd']) : `o${step}`;
          edit.add({ type: kind, name });
        } else if (action < 0.5) edit.remove(target.id);
        else if (action < 0.55) edit.setVisible(target.id, !target.visible);
        else if (target.type === 'parameters.number') edit.setProps(target.id, { value: pick(['1', '2', 'a+1', 'b*2', 'c', '(', 'd-a']) });
        else if (target.type === 'surfaces.parametric') edit.setProps(target.id, { z: pick(['u*v', 'a*u', 'b+c*v', 'sin(']), uMax: pick(['2', 'a', '-5']) });
        else edit.setProps(target.id, { surface: pick(objects).id, u: pick(['0', 'a', '1']) });
      });
      const after = toText(w.document);
      if (after !== before) states.push(after);

      const fresh = workspace();
      fresh.document.load(fromText(after, fresh.registry).objects);
      for (const { id } of w.document.all()) {
        const mine = w.evaluator.result(id), full = fresh.evaluator.result(id);
        assert.deepEqual(mine.error, full.error);
        assert.deepEqual(mine.dependencies, full.dependencies);
        if (typeof mine.value === 'number') assert.equal(mine.value, full.value);
        else if (mine.value?.p) assert.deepEqual(mine.value, full.value);
        else if (mine.value) assert.deepEqual(mine.value.jet(0.3, 0.4), full.value.jet(0.3, 0.4));
      }
    }
    for (let i = states.length - 2; i >= 0; i--) { w.document.undo(); assert.equal(toText(w.document), states[i]); }
    assert.equal(w.document.undo(), false);
    for (let i = 1; i < states.length; i++) { w.document.redo(); assert.equal(toText(w.document), states[i]); }
  }
});

test('files are validated before use', () => {
  const w = workspace();
  w.number('a', '1');
  const good = JSON.parse(toText(w.document, { yaw: 1, pitch: 0, distance: 5, target: [0, 0, 0], orthographic: true }));
  const read = (change) => { const copy = structuredClone(good); change(copy); return fromText(JSON.stringify(copy), w.registry); };
  assert.equal(read(() => {}).view.orthographic, true);
  assert.equal(read((f) => { f.view.distance = -1; }).view, null);
  assert.throws(() => fromText('{', w.registry), /not valid JSON/);
  assert.throws(() => read((f) => { f.version = 99; }), /version 99/);
  assert.throws(() => read((f) => { f.objects[0].type = 'nope'; }), /unknown type/);
  assert.throws(() => read((f) => { f.objects[0].props.value = 3; }), /must be text/);
  assert.throws(() => read((f) => { f.objects[0].props.extra = 3; }), /no property/);
  assert.throws(() => read((f) => { f.objects.push(f.objects[0]); }), /repeated id/);
});

test('opening a file that reuses an id for another type of object starts clean', () => {
  const w = workspace();
  const id = w.number('a', '3');
  const other = workspace();
  assert.equal(other.surface('s', { z: 'u*v' }), id);
  const events = [];
  w.evaluator.on('evaluated', () => events.push(w.evaluator.result(id)?.value ?? null));
  w.document.load(fromText(toText(other.document), w.registry).objects);
  assert.equal(events[0], null);
  assert.equal(events[1].jet(2, 3).p[2], 6);
  assert.notEqual(w.number('a', '1'), id);
});

test('every example opens without errors, and undo removes it', () => {
  const w = workspace();
  const selection = new Selection(w.document);
  for (const example of [...surfaceExamples, ...linearExamples, ...fieldExamples, ...curvatureExamples, ...graphExamples, ...dimensionExamples]) {
    openExample({ document: w.document, selection }, example);
    for (const { id, name, type } of w.document.all()) {
      assert.equal(w.error(id), null, `${example.title}: ${name}`);
      for (const { label } of w.registry.get(type).readouts?.(w.value(id)) ?? []) assert.ok(label);
    }
    w.document.undo();
    assert.equal(w.document.size, 0);
  }
});

test('modules meet through value kinds: a tangent plane on a surface moved by a matrix', () => {
  const w = workspace();
  const a = w.number('a', '1');
  const s = w.surface('s', { z: 'u^2+v^2' });
  const add = (type, name, props) => w.document.transact('Add', (edit) => edit.add({ type, name, props }));
  const m = add('linear.matrix', 'm', { m33: 'a' });
  const image = add('linear.transformedSurface', 'i', { surface: s, matrix: m });
  const plane = w.plane('p', { surface: image });
  close(w.value(plane).K, 4);
  w.set(a, { value: '3' }); // three times as steep a bowl: K = (2*3)^2
  close(w.value(plane).K, 36);
  close(w.value(m).det, 3);
  w.set(image, { surface: image }); // a surface cannot be its own source
  assert.match(w.error(image).message, /Circular/);
});

test('flux works on a surface from any module, and each example shows what it claims', () => {
  const w = workspace();
  const selection = new Selection(w.document);
  const open = (title) => {
    openExample({ document: w.document, selection }, fieldExamples.find((example) => example.title.startsWith(title)));
    return (name) => w.document.all().find((object) => object.name === name).id;
  };
  let id = open('Gauss');
  close(w.value(id('Flux')).integrals.flux.value, 4 * Math.PI, 1e-7);
  const notes = () => fluxType.readouts(w.value(id('Flux'))).map(({ note }) => note).join();
  assert.match(notes(), /Differs from the flux/);
  w.set(id('d'), { value: '2.5' });
  close(w.value(id('Flux')).integrals.flux.value, 0, 1e-7);
  assert.match(notes(), /The same as the flux/);

  id = open('Stokes');
  const before = w.value(id('Flux')).integrals.curl.value;
  w.set(id('h'), { value: '-0.7' });
  close(w.value(id('Flux')).integrals.curl.value, before, 1e-9);
  w.set(id('Flux'), { flip: true });
  close(w.value(id('Flux')).integrals.circulation.value, -before, 1e-9);
  const add = (type, name, props) => w.document.transact('Add', (edit) => edit.add({ type, name, props }));
  const image = add('linear.transformedSurface', 'i', { surface: id('Dome'), matrix: add('linear.matrix', 'm', { m13: '2', m22: '3' }) });
  w.set(id('Flux'), { surface: image });
  const { curl, circulation } = w.value(id('Flux')).integrals;
  close(curl.value, circulation.value, 1e-8);

  id = open('Divergence and curl');
  const { change, div, time } = w.value(id('Drop'));
  close(div, 1.2);
  close(change[2][2], Math.exp(0.4 * time));
});

test('curvature works on a surface from any module, and each example shows what it claims', () => {
  const w = workspace();
  const selection = new Selection(w.document);
  const open = (title) => {
    openExample({ document: w.document, selection }, curvatureExamples.find((example) => example.title.startsWith(title)));
    return (name) => w.document.all().find((object) => object.name === name).id;
  };
  let id = open('Gauss');
  const row = (label) => mapType.readouts(w.value(id('Curvature'))).find((each) => each.label === label);
  for (const b of ['0', '-0.4', '0.4']) {
    w.set(id('b'), { value: b });
    close(row('sum').value, 4 * Math.PI, 1e-5);
    assert.match(row('sum').note, /Gauss–Bonnet/);
  }
  id = open('Where a cone');
  for (const h of ['0', '1.5', '4']) {
    w.set(id('h'), { value: h });
    close(row('∫∫ K dA').value, 0, 1e-9);
    close(row('sum').value, 2 * Math.PI, 1e-6);
    close(row('tips')?.value ?? 0, 2 * Math.PI * (1 - 2 / Math.hypot(2, Number(h))), 1e-6);
  }
  id = open('Straight lines on a sphere');
  w.set(id('L'), { value: String(2 * Math.PI) });
  const far = w.value(id('Geodesics')).lines.map(({ points }) => points.slice(-3));
  for (const p of far) p.forEach((x, i) => close(x, far[0][i], 1e-5));
  const add = (type, name, props) => w.document.transact('Add', (edit) => edit.add({ type, name, props }));
  const image = add('linear.transformedSurface', 'i', { surface: id('Sphere'), matrix: add('linear.matrix', 'm', { m13: '1', m22: '2' }) });
  const map = add('curvature.map', 'map', { surface: image });
  close(w.value(map).sums.total.value, 4 * Math.PI, 1e-5);
});

test('graphs and polyhedra meet through one value kind, and examples show what they claim', () => {
  const w = workspace();
  const selection = new Selection(w.document);
  const open = (title) => {
    openExample({ document: w.document, selection }, graphExamples.find((example) => example.title.startsWith(title)));
    return (name) => w.document.all().find((object) => object.name === name).id;
  };
  let id = open('Euler');
  assert.equal(w.document.get(id('Dodecahedron')).visible, false);
  assert.equal(netType.readouts(w.value(id('Paper model'))).at(-1).value, 2);
  id = open('Missing');
  for (const n of ['3', '7.4', '12']) {
    w.set(id('n'), { value: n });
    assert.equal(solidType.readouts(w.value(id('Antiprism'))).find(({ label }) => label === 'missing').value, '720°');
  }
  id = open('A random graph');
  const largest = (p) => { w.set(id('p'), { value: p }); return familyType.readouts(w.value(id('Random graph'))).find(({ label }) => label === 'pieces').value; };
  assert.ok(largest('0.005') > 60 && largest('0.05') < 8);

  // An algorithm runs on the edges of a polyhedron. Moving its progress slider does not run it again.
  id = open('Shortest path');
  const run = id('Shortest path'), before = w.value(run).steps;
  w.set(id('t'), { value: '0.3' });
  assert.equal(w.value(run).steps, before);
  assert.equal(w.value(run).shown.length, 18);
  w.set(run, { goal: '99' });
  assert.match(w.evaluator.result(run).error.message, /no vertex “99”/);

  const add = (type, name, props) => w.document.transact('Add', (edit) => edit.add({ type, name, props }));
  const list = add('graphs.list', 'list', { edges: 'a-b, b-' });
  assert.deepEqual([w.evaluator.result(list).error.prop, w.evaluator.result(list).error.position], ['edges', 5]);
  w.set(list, { edges: 'a-b, b-c' });
  assert.match(w.evaluator.result(add('graphs.cut', 'cut', { source: list })).error.message, /without faces/);
});

test('shadows and slices are ordinary objects for every other module', () => {
  const w = workspace();
  const add = (type, name, props) => w.document.transact('Add', (edit) => edit.add({ type, name, props }));
  const cube = add('dimensions.polytope', 'cube', { xw: '0.3', zw: '1' });
  const run = add('graphs.run', 'run', { source: cube, start: '1', goal: '16' });
  assert.equal(w.value(run).path.length, 4, 'opposite corners differ in all four coordinates');
  assert.match(w.error(add('graphs.cut', 'no', { source: cube })).message, /without faces/);

  const slice = add('dimensions.slice', 'slice', { source: cube });
  assert.deepEqual([w.value(slice).points.length, w.value(slice).faces.length], [6, 8]);
  const dual = add('graphs.cut', 'dual', { source: slice });
  assert.deepEqual([w.value(dual).points.length, w.value(dual).faces.length], [8, 6]);
  w.set(slice, { position: '1' });
  assert.match(w.error(slice).message, /only touches/);
  w.set(slice, { position: '0.2' });
  w.set(cube, { n: 5 });
  assert.match(w.error(slice).message, /4 dimensions/);
  w.set(cube, { eye: '1.2' });
  assert.equal(w.error(cube).prop, 'eye');

  // Turned a little and seen from close by, the shadow of the flat torus is a smooth torus, so its curvature adds up to 2πχ = 0.
  const torus = add('dimensions.surface', 'torus', { xw: '0.3', yw: '0.1', eye: '2' });
  const map = add('curvature.map', 'map', { surface: torus });
  const { total, chi } = w.value(map).sums;
  assert.equal(chi, 0);
  assert.ok(total.settled);
  close(total.value, 0, 1e-4);
  // Turned further, the light runs along the surface at some points. The shadow is pinched there, and K is undefined.
  w.set(torus, { xw: '0.7', yw: '0.2', eye: '3' });
  assert.equal(w.value(map).sums.total.settled, false, 'a sum over pinch points is not called reliable');
  assert.ok(w.value(add('surfaces.tangentPlane', 'plane', { surface: torus, u: '1', v: '2' })));
  const { program } = w.value(torus);
  w.set(torus, { xw: '0.8' });
  assert.equal(w.value(torus).program, program, 'turning does not compile again');
});

test('every type can be added from the menu', () => {
  const w = workspace();
  const selection = new Selection(w.document);
  for (const { type } of w.registry.all()) {
    assert.equal(w.document.get(insertObject({ ...w, selection }, type)).type, type);
  }
});

test('the catalogue of looks is complete, and gradients can be read in order', () => {
  const hex = /^#[0-9a-f]{6}$/;
  for (const { objects, hues } of looks.COLOR_SETS) {
    assert.deepEqual([objects.length, hues.length], [7, 10]);
    assert.ok([...objects, ...hues].every((color) => hex.test(color)));
    assert.equal(new Set(objects).size, 7, 'a repeated colour could not be told apart when the set changes');
  }
  const luminance = (color) => [1, 3, 5].reduce((sum, at, i) => sum + [0.2126, 0.7152, 0.0722][i] * (parseInt(color.slice(at, at + 2), 16) / 255) ** 2.2, 0);
  for (const { id, stops } of looks.STRENGTH_GRADIENTS) {
    assert.equal(stops.length, 5);
    stops.slice(1).forEach((color, i) => assert.ok(luminance(color) > luminance(stops[i]), `${id} gets lighter at every step`));
  }
  for (const { stops } of looks.SIGN_GRADIENTS) assert.deepEqual([stops.length, stops[2]], [5, looks.SIGN_GRADIENTS[0].stops[2]]);
});

test('changing the colour set recolours objects, but not colours picked by hand', () => {
  const w = workspace(), appearance = new Appearance(), selection = new Selection(w.document);
  appearance.on('change', ({ name, before }) => { if (name === 'colors') recolor(w.document, before, appearance.get('colors').objects, { merge: 'look' }); });
  const context = () => ({ ...w, selection, colors: appearance.get('colors').objects });
  const color = (id) => w.document.get(id).props.color;
  const [first, second, byHand] = [1, 2, 3].map(() => insertObject(context(), 'surfaces.parametric'));
  w.set(byHand, { color: '#123456' });
  appearance.choose('colors', 'pastel');
  const [{ objects: vivid }, , { objects: pastel }] = looks.COLOR_SETS;
  assert.deepEqual([first, second, byHand].map(color), [pastel[0], pastel[1], '#123456']);
  appearance.setColor(0, '#abcdef');
  assert.deepEqual([color(first), color(second), appearance.get('colors').id], ['#abcdef', pastel[1], 'custom']);
  w.document.undo();
  assert.deepEqual([first, second].map(color), [vivid[0], vivid[1]], 'one undo step');
  openExample(context(), surfaceExamples[0]);
  assert.ok(w.document.all().some(({ props }) => props.color === '#abcdef'), 'examples use the set too');
});

test('a site theme brings its own background, but keeps one that was picked', () => {
  const look = new Appearance();
  look.choose('theme', 'white');
  assert.equal(look.get('environment').id, 'white');
  look.choose('environment', 'midnight');
  look.choose('theme', 'black');
  assert.equal(look.get('environment').id, 'midnight');
  look.reset();
  assert.deepEqual([look.get('theme').id, look.get('environment').id], ['gray', 'slate']);
  for (const { environment } of looks.THEMES) assert.ok(looks.ENVIRONMENTS.some(({ id }) => id === environment));
});

test('a remembered look comes back, and damaged ones do no harm', () => {
  const one = new Appearance(), two = new Appearance();
  one.choose('environment', 'paper');
  one.setColor(2, '#010203');
  two.restore(one.toText());
  assert.deepEqual([two.get('environment').id, two.get('colors').objects], ['paper', one.get('colors').objects]);
  for (const text of [null, '', '{', 'null', '7', '{"light":"gone","custom":["red"]}']) {
    const three = new Appearance();
    three.restore(text);
    assert.deepEqual([three.get('light').id, three.get('colors').id], ['studio', 'vivid']);
  }
  one.reset();
  assert.equal(one.toText(), new Appearance().toText());
});

test('key presses are named by what is on the key, also where Alt types another character', () => {
  const press = (key, code, held = {}) => keyName({ key, code, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...held });
  assert.equal(press('¡', 'Digit1', { altKey: true }), 'Alt+1');
  assert.equal(press('1', 'Numpad1', { altKey: true }), 'Alt+1');
  assert.equal(press('1', 'Digit1'), '1');
  assert.equal(press('z', 'KeyZ', { metaKey: true, shiftKey: true }), 'Mod+Shift+Z');
  assert.equal(press('Escape', 'Escape'), 'Escape');
});
