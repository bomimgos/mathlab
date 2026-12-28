/** Creates the parts of the app and connects them. Nothing else knows about all of them. */
import { Appearance, recolor } from './core/appearance.js';
import { MathDocument } from './core/document.js';
import { Evaluator } from './core/evaluator.js';
import { insertObject, openExample } from './core/insert.js';
import { uniqueName } from './core/naming.js';
import { Registry } from './core/registry.js';
import { Selection } from './core/selection.js';
import { Autosave, fromText, toText } from './core/storage.js';
import * as curvature from './modules/curvature/index.js';
import * as dimensions from './modules/dimensions/index.js';
import * as fields from './modules/fields/index.js';
import * as graphs from './modules/graphs/index.js';
import * as linear from './modules/linear/index.js';
import * as parameters from './modules/parameters/index.js';
import * as surfaces from './modules/surfaces/index.js';
import { useColors } from './render/colors.js';
import { createGizmo } from './render/gizmo.js';
import { SceneSync } from './render/scene-sync.js';
import { lightSurfaces } from './render/surface-view.js';
import { Viewport } from './render/viewport.js';
import { createAppearanceWindow } from './ui/appearance.js';
import { Commands } from './ui/commands.js';
import { formatNumber, h, mathText } from './ui/dom.js';
import { createInspector } from './ui/inspector.js';
import { createOutliner } from './ui/outliner.js';
import { createPalette } from './ui/palette.js';
import { createShell } from './ui/shell.js';

const root = document.getElementById('app');

// Mathematics and document. A new module needs one import above and one entry here.
const registry = new Registry();
const examples = [];
for (const module of [parameters, surfaces, linear, fields, curvature, graphs, dimensions]) module.install({ registry, addExamples: (list) => examples.push(...list) });
const doc = new MathDocument(registry);
const evaluator = new Evaluator(doc);
const selection = new Selection(doc);
const rememberedLook = new Autosave('mathlab.appearance');
const appearance = new Appearance();
appearance.restore(rememberedLook.read());
const parts = { document: doc, evaluator, selection, get colors() { return appearance.get('colors').objects; } };

// Interface.
let shell;
const report = (text) => shell.report(text);
const commands = new Commands((error) => report(error.message));
const defineParameter = (name) => {
  const id = selection.id;
  try { insertObject(parts, 'parameters.number', { name }); } catch (error) { report(error.message); }
  selection.set(id); // stay with the object whose formula needed the parameter
};
const palette = createPalette(commands);
const looks = createAppearanceWindow({ appearance, onColorDone: () => doc.closeMerge() });
const gizmoHolder = h('div', { class: 'gizmo-holder' });
shell = createShell({
  root, commands,
  outliner: createOutliner({ ...parts, defineParameter }),
  inspector: createInspector({ ...parts, defineParameter, commands, report }),
  palette: palette.element,
  looks: looks.element,
  gizmo: gizmoHolder,
});

// 3D view. The numbers along the axes are painted once, so their typeface has to be there first.
await document.fonts.load('12px Inter').catch(() => {});
let viewport;
try {
  viewport = new Viewport(shell.viewport, mathText);
} catch (error) {
  shell.viewport.append(h('p', { class: 'fatal' }, 'The 3D view could not start because WebGL is not available. Turn on hardware acceleration in your browser settings, or try another browser.'));
  throw error;
}
viewport.content = new SceneSync({ ...parts, scene: viewport.scene, labels: viewport.labels, invalidate: viewport.invalidate });
gizmoHolder.append(createGizmo(viewport));

/** Hand the chosen look to everything that draws. */
function applyLook() {
  const gradient = appearance.get('strength');
  useColors({ strength: gradient, sign: appearance.get('sign'), hues: appearance.get('colors').hues });
  lightSurfaces({ byHeight: appearance.get('surfaces').id === 'height', gradient, light: appearance.get('light') });
  viewport.setEnvironment(appearance.get('environment'));
}
applyLook();
appearance.on('change', ({ name, before }) => {
  applyLook();
  if (name === 'colors') recolor(doc, before, appearance.get('colors').objects, { merge: 'appearance.colors' });
  if (['colors', 'strength', 'sign'].includes(name)) viewport.content.rebuild();
  rememberedLook.write(appearance.toText());
});

selection.on('change', (id) => viewport.content.select(id));
viewport.on('click', (found) => selection.set(found?.id ?? null));
viewport.on('hover', (found) => {
  if (!found) return shell.setHover('');
  const { u, v, point } = found.hit;
  const place = `(${point.map((x) => formatNumber(Number(x.toFixed(4)))).join(', ')})`;
  shell.setHover(u === undefined ? `${doc.get(found.id).name}  ${place}` : `${doc.get(found.id).name}  u = ${formatNumber(Number(u.toFixed(4)))}, v = ${formatNumber(Number(v.toFixed(4)))}  →  ${place}`);
});
viewport.on('drag', ({ id, patch }) => {
  selection.set(id);
  doc.transact('Drag', (edit) => edit.setProps(id, patch), { merge: `${id}.drag` });
});
viewport.on('dragend', () => doc.closeMerge());
viewport.on('drawn', () => shell.setStats(`${viewport.drawInfo.triangles.toLocaleString('en')} triangles`));

// Saving. The camera belongs to the file but not to the undo history.
const autosave = new Autosave('mathlab.document');
let saveTimer;
let warned = false;
const saveSoon = () => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 500);
};
function saveNow() {
  clearTimeout(saveTimer);
  if (autosave.write(toText(doc, viewport.rig.save())) || warned) return;
  warned = true;
  report('This browser is not keeping your work. Use File, Save to a file.');
}
addEventListener('pagehide', saveNow);

function open(text) {
  const { objects, view } = fromText(text, registry); // throws before anything is replaced
  doc.load(objects);
  selection.set(null);
  if (view) viewport.rig.restore(view);
  else viewport.frame();
  viewport.invalidate();
}

function startExample(example) {
  openExample(parts, example);
  viewport.rig.home();
  viewport.frame();
}

// Commands.
const hasSelection = () => selection.id !== null;
const add = (group, list) => list.forEach((command) => commands.add({ group, ...command }));

add('File', [
  { id: 'file.new', title: 'New document', enabled: () => doc.size > 0, run: () => doc.transact('New document', (edit) => doc.all().forEach(({ id }) => edit.remove(id))) },
  {
    id: 'file.open', title: 'Open a file…', keys: ['Mod+O'],
    run: () => {
      const input = h('input', { type: 'file', accept: '.json,application/json' });
      input.addEventListener('change', async () => {
        try { if (input.files[0]) open(await input.files[0].text()); } catch (error) { report(error.message); }
      });
      input.click();
    },
  },
  {
    id: 'file.save', title: 'Save to a file', keys: ['Mod+S'],
    run: () => {
      const url = URL.createObjectURL(new Blob([toText(doc, viewport.rig.save())], { type: 'application/json' }));
      h('a', { href: url, download: 'mathlab.json' }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    },
  },
  {
    id: 'file.copy', title: 'Copy document as text',
    run: async () => { await navigator.clipboard.writeText(toText(doc, viewport.rig.save())); report('Copied. Save the text as a .json file to open it later.'); },
  },
]);
add('Edit', [
  { id: 'edit.undo', title: 'Undo', keys: ['Mod+Z'], enabled: () => doc.undoLabel !== null, describe: () => `Undo ${doc.undoLabel ?? ''}`, run: () => doc.undo() },
  { id: 'edit.redo', title: 'Redo', keys: ['Mod+Shift+Z', 'Mod+Y'], enabled: () => doc.redoLabel !== null, describe: () => `Redo ${doc.redoLabel ?? ''}`, run: () => doc.redo() },
  { id: 'object.delete', title: 'Delete selected object', keys: ['Delete', 'Backspace'], enabled: hasSelection, run: () => doc.transact('Delete', (edit) => edit.remove(selection.id)) },
  {
    id: 'object.duplicate', title: 'Duplicate selected object', keys: ['Mod+D'], enabled: hasSelection,
    run: () => {
      const { type, name, visible, props } = doc.get(selection.id);
      const { symbol } = registry.get(type);
      selection.set(doc.transact('Duplicate', (edit) => edit.add({ type, visible, props, name: uniqueName(doc, name, { symbol }) })));
    },
  },
  { id: 'object.deselect', title: 'Clear selection', keys: ['Escape'], enabled: hasSelection, run: () => selection.set(null) },
]);
add('Add', registry.all().map(({ type, title }) => ({ id: `add.${type}`, title, run: () => insertObject(parts, type) })));
add('Example', examples.map((example) => ({ id: `example.${example.title}`, title: example.title, about: example.about, run: () => startExample(example) })));
const look = (yaw, pitch) => () => { viewport.rig.look(yaw, pitch); viewport.invalidate(); };
add('View', [
  { id: 'view.fit', title: 'Fit selection or everything', keys: ['F'], run: () => viewport.frame(selection.id) },
  { id: 'view.home', title: 'Reset view', keys: ['0'], run: () => { viewport.rig.home(); viewport.invalidate(); } },
  { id: 'view.top', title: 'From above', keys: ['7'], run: look(-Math.PI / 2, Math.PI / 2) },
  { id: 'view.front', title: 'From the front', keys: ['1'], run: look(-Math.PI / 2, 0) },
  { id: 'view.side', title: 'From the side', keys: ['3'], run: look(0, 0) },
  {
    id: 'view.orthographic', title: 'Orthographic projection', keys: ['5'], checked: () => viewport.rig.orthographic,
    run: () => { viewport.rig.orthographic = !viewport.rig.orthographic; viewport.invalidate(); },
  },
  { id: 'view.grid', title: 'Grid and axes', keys: ['G'], checked: () => viewport.grid.visible, run: () => viewport.setGridVisible(!viewport.grid.visible) },
  { id: 'view.appearance', title: 'Appearance', keys: ['A'], checked: () => looks.isOpen, run: () => looks.toggle() },
  { id: 'view.objects', title: 'Show or hide the object list', keys: ['['], run: () => shell.togglePanel('left') },
  { id: 'view.properties', title: 'Show or hide the properties', keys: [']'], run: () => shell.togglePanel('right') },
]);
commands.add({ id: 'app.commands', group: 'App', title: 'Search commands', keys: ['Mod+K'], run: () => palette.open() });

const refresh = () => shell.refresh();
evaluator.on('evaluated', () => { refresh(); saveSoon(); });
viewport.on('drawn', saveSoon);
refresh();

// Start with the last session, or with an example on the first visit.
try {
  const saved = autosave.read();
  if (saved) open(saved);
  else startExample(examples[0]);
} catch (error) {
  startExample(examples[0]);
  report(`The last session could not be restored. ${error.message}`);
}
doc.clearHistory();
viewport.rig.update(Infinity);
refresh();
