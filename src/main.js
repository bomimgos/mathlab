/** Creates the parts of the app and connects them. Nothing else knows about all of them. */
import { Appearance, recolor } from './core/appearance.js';
import { MathDocument } from './core/document.js';
import { Evaluator } from './core/evaluator.js';
import { insertObject, objectsOf, partOf, replacePart } from './core/insert.js';
import { uniqueName } from './core/naming.js';
import { Registry } from './core/registry.js';
import { Autosave, fromText, toText } from './core/storage.js';
import * as curvature from './modules/curvature/index.js';
import * as dimensions from './modules/dimensions/index.js';
import * as fields from './modules/fields/index.js';
import * as graphs from './modules/graphs/index.js';
import * as linear from './modules/linear/index.js';
import * as parameters from './modules/parameters/index.js';
import * as plane from './modules/plane/index.js';
import * as surfaces from './modules/surfaces/index.js';
import { TEMPLATES } from './latex/templates.js';
import { Desk } from './library/desk.js';
import { nodeExamples } from './nodes/examples.js';
import { useColors } from './render/colors.js';
import { lightSurfaces } from './render/surface-view.js';
import { createCalculatorTool } from './tools/calculator.js';
import { createLatexTool } from './tools/latex.js';
import { createLibraryTool } from './tools/library.js';
import { createNodesTool } from './tools/nodes.js';
import { createPlaneTool } from './tools/plane.js';
import { createSpaceTool } from './tools/space.js';
import { createAppearanceWindow } from './ui/appearance.js';
import { Commands } from './ui/commands.js';
import { h } from './ui/dom.js';
import { createPalette } from './ui/palette.js';
import { Shell } from './ui/shell.js';

// Mathematics and document. A new module needs one import above and one entry here.
const registry = new Registry();
const examples = [];
for (const module of [parameters, surfaces, linear, fields, curvature, graphs, dimensions, plane]) module.install({ registry, addExamples: (list) => examples.push(...list) });
const doc = new MathDocument(registry);
const evaluator = new Evaluator(doc);
const rememberedLook = new Autosave('mathlab.appearance');
const appearance = new Appearance();
appearance.restore(rememberedLook.read());

// Interface.
let shell;
const report = (text) => shell.report(text);
const commands = new Commands((error) => report(error.message), () => shell.active.id);
const palette = createPalette(commands);
const looks = createAppearanceWindow({ appearance, onColorDone: () => doc.closeMerge() });
shell = new Shell({ root: document.getElementById('app'), commands, floating: [looks.element, palette.element] });

/** What every tool is given. */
const parts = {
  document: doc, evaluator, registry,
  get colors() { return appearance.get('colors').objects; },
  /** Adds the parameter that a formula asks for, and stays with the object whose formula it is. */
  definer: (own) => (name) => {
    const { id } = own.selection;
    try { insertObject(own, 'parameters.number', { name }); } catch (error) { report(error.message); }
    own.selection.set(id);
  },
};
const common = { parts, commands, appearance, report, shell, changed: () => saveSoon() };
const speaking = (id) => ({
  hover: (text) => { if (shell.active?.id === id || text) shell.setHover(text); },
  stats: (from, text) => { if (shell.active) shell.setStats(shell.active.id === from ? text : ''); }, // tools speak before the shell has them
});

// The numbers along the axes are painted, so their typeface has to be there first.
await document.fonts.load('12px Inter').catch(() => {});
const space = createSpaceTool({ ...common, ...speaking('space'), examples });
const flat = createPlaneTool({ ...common, ...speaking('plane') });
const calculator = createCalculatorTool({
  ...common,
  /** Draw lines from another tool in the 2D calculator and go there. */
  plot(lines) {
    for (const line of lines) flat.addLine(line);
    shell.open('plane');
  },
  insertTex: (text) => latex.insertTex(text),
});
const nodes = createNodesTool({ ...common, ...speaking('nodes'), insertTikz: (code) => { latex.insertTex(`\\begin{center}\n${code}\n\\end{center}`, ['graphicx', 'tikz']); shell.open('latex'); } });
// The Mac app keeps texts and pages as files in a folder. A browser has no such folder, so there the Library tab is left out.
const desktop = globalThis.mathlabDesktop ?? null;
const desk = desktop && new Desk({ files: desktop.library, latex: () => latex, report });
const source = { space, plane: flat };
const latex = createLatexTool({
  ...common, ...speaking('latex'), desk,
  download: (...file) => common.download(...file),
  /** What a graph tab shows now, as a figure for the text. */
  capture(kind) {
    if (kind === 'nodes') return nodes.capture();
    const objects = partOf(doc, evaluator, kind);
    if (!objects.some(({ visible, type }) => visible && (registry.get(type).home ?? 'space') === kind) || !source[kind].save) return null;
    return { objects, view: source[kind].save(), ...source[kind].frame() };
  },
  /** The way back: put the objects of a figure in their tab. */
  openIn(kind, { objects, view, graph }) {
    if (kind === 'nodes') { nodes.openGraph(graph); shell.open(kind); return; }
    replacePart({ document: doc, evaluator, selection: source[kind].selection }, objects, kind, 'Open graph');
    source[kind].open(view);
    shell.open(kind);
  },
});
const tools = [space, flat, nodes, calculator, latex];
if (desk) tools.push(createLibraryTool({ ...common, ...speaking('library'), files: desktop.library, desk, templates: TEMPLATES }));

for (const tool of tools) shell.add(tool);
const active = () => shell.active;

/** Hand the chosen look to everything that draws. */
function applyLook(changed = null) {
  document.documentElement.dataset.theme = appearance.get('theme').id;
  const gradient = appearance.get('strength');
  useColors({ strength: gradient, sign: appearance.get('sign'), hues: appearance.get('colors').hues });
  lightSurfaces({ byHeight: appearance.get('surfaces').id === 'height', gradient, light: appearance.get('light') });
  for (const tool of tools) tool.setLook?.(appearance, { rebuild: ['colors', 'strength', 'sign'].includes(changed) });
}
applyLook();
appearance.on('change', ({ name, before }) => {
  if (name === 'colors') {
    recolor(doc, before, appearance.get('colors').objects, { merge: 'appearance.colors' });
    nodes.recolor(before, appearance.get('colors').objects);
  }
  applyLook(name);
  rememberedLook.write(appearance.toText());
});

// Saving. Views and the text of other tools belong to the file but not to the undo history of the objects.
const autosave = new Autosave('mathlab.document');
const layout = new Autosave('mathlab.layout');
const projectText = () => toText(doc, space.save?.(), Object.fromEntries(tools.filter((tool) => tool !== space).map((tool) => [tool.id, { ...tool.save(), ...(tool === latex && desk?.path && { document: desk.path }) }])));
let saveTimer;
let warned = false;
let ready = false;
function saveSoon() {
  if (ready) desk?.changed();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 500);
}
function saveNow() {
  clearTimeout(saveTimer);
  if (!ready) return; // never write over the last session before it has been read
  layout.write(JSON.stringify(shell.save()));
  if (autosave.write(projectText()) || warned) return;
  warned = true;
  report('This browser is not keeping your work. Use File, Save to a file.');
}
addEventListener('pagehide', saveNow);

function open(text, session = false) {
  const { objects, view, tools: kept } = fromText(text, registry); // throws before anything is replaced
  doc.load(objects);
  for (const tool of tools) tool.open(tool === space ? view : kept[tool.id]);
  desk?.adopt(kept.latex?.document, { session });
}

const readFile = (accept, use) => {
  const input = h('input', { type: 'file', accept });
  input.addEventListener('change', async () => {
    try { if (input.files[0]) use(await input.files[0].text()); } catch (error) { report(error.message); }
  });
  input.click();
};
let previous = null; // the project before the last New or Open, in case that was a mistake
const replaceProject = (text) => { desk?.flush(); const old = projectText(); open(text); previous = old; };

// Commands.
const chosen = () => active().selection?.id ?? null;
const add = (group, list) => list.forEach((command) => commands.add({ group, ...command }));

add('File', [
  { id: 'file.new', title: 'New project', run: () => { replaceProject(JSON.stringify({ format: 'mathlab', version: 2, objects: [] })); report('Started a new project. File, Go back to the last project undoes this.'); } },
  { id: 'file.back', title: 'Go back to the last project', enabled: () => previous !== null, run: () => replaceProject(previous) },
  {
    id: 'file.clear', title: 'Clear this tab', enabled: () => (active().selection ? objectsOf(doc, evaluator, active().id).length > 0 : Boolean(active().clear)),
    run: () => { if (active().clear) active().clear(); else doc.transact('Clear', (edit) => objectsOf(doc, evaluator, active().id).forEach(({ id }) => edit.remove(id))); },
  },
  { id: 'file.open', title: 'Open a project…', keys: ['Mod+O'], run: () => readFile('.json,application/json', replaceProject) },
  { id: 'file.save', title: 'Save the project to a file', keys: ['Mod+S'], run: () => common.download(projectText(), 'mathlab.json', 'application/json') },
  {
    id: 'file.copy', title: 'Copy the project as text',
    run: async () => { await navigator.clipboard.writeText(projectText()); report('Copied. Save the text as a .json file to open it later.'); },
  },
]);
// A copy hosted on claude.ai may not start downloads itself: there the host offers the file to the reader instead.
const host = globalThis.claude?.use ? globalThis.claude.use('downloads').catch(() => null) : null;
common.download = async (content, name, type) => {
  const downloads = await host;
  if (downloads) {
    const filename = name.replace(/\.tex$/, '.txt'); // The host has no .tex among the endings it accepts.
    try { await downloads.save({ filename, data: new Blob([content], { type }) }); } catch { report(`${filename} was not saved.`); }
    return;
  }
  const url = URL.createObjectURL(new Blob([content], { type }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};
add('Edit', [
  { id: 'edit.undo', title: 'Undo', keys: ['Mod+Z'], enabled: () => (active().canUndo ? active().canUndo() : doc.undoLabel !== null), describe: () => (active().undo ? 'Undo' : `Undo ${doc.undoLabel ?? ''}`), run: () => (active().undo ? active().undo() : doc.undo()) },
  { id: 'edit.redo', title: 'Redo', keys: ['Mod+Shift+Z', 'Mod+Y'], enabled: () => (active().canRedo ? active().canRedo() : doc.redoLabel !== null), describe: () => (active().redo ? 'Redo' : `Redo ${doc.redoLabel ?? ''}`), run: () => (active().redo ? active().redo() : doc.redo()) },
  { id: 'object.delete', title: 'Delete selected object', keys: ['Delete', 'Backspace'], enabled: () => chosen() !== null, run: () => doc.transact('Delete', (edit) => edit.remove(chosen())) },
  {
    id: 'object.duplicate', title: 'Duplicate selected object', keys: ['Mod+D'], enabled: () => chosen() !== null,
    run: () => {
      const { type, name, visible, props } = doc.get(chosen());
      const { symbol } = registry.get(type);
      active().selection.set(doc.transact('Duplicate', (edit) => edit.add({ type, visible, props, name: uniqueName(doc, name, { symbol }) })));
    },
  },
  { id: 'object.deselect', title: 'Clear selection', keys: ['Escape'], enabled: () => chosen() !== null, run: () => active().selection.set(null) },
]);
add('Add', [['space', 'L'], ['plane', 'L'], ['nodes', 'I']].map(([kind, key]) => ({ id: `${kind}.insert`, tool: kind, title: 'Insert in LaTeX', about: 'Puts this graph into the text, below the last one', keys: [key], run: () => latex.insertGraph(kind) })));
add('View', [
  ...tools.map(({ id, title }, i) => ({ id: `tab.${id}`, title: `Go to ${title}`, group: 'Tabs', keys: [`Alt+${i + 1}`], run: () => shell.open(id) })),
  { id: 'view.split', title: 'Split in two halves', checked: () => shell.split, keys: ['Mod+\\'], run: () => shell.setSplit(!shell.split) },
  { id: 'view.appearance', title: 'Appearance', keys: ['A'], checked: () => looks.isOpen, run: () => looks.toggle() },
  { id: 'view.objects', title: 'Left panel', keys: ['['], checked: () => !shell.isHidden('left'), enabled: () => Boolean(active().left), run: () => shell.togglePanel('left') },
  { id: 'view.properties', title: 'Right panel', keys: [']'], checked: () => !shell.isHidden('right'), enabled: () => Boolean(active().right), run: () => shell.togglePanel('right') },
]);
commands.add({ id: 'app.commands', group: 'App', title: 'Search commands', keys: ['Mod+K'], run: () => palette.open() });

evaluator.on('evaluated', () => { shell.refresh(); saveSoon(); });
shell.on('arranged', () => { shell.setStats(''); saveSoon(); });

// Start with the last session, or with examples on the first visit.
const firstVisit = () => { space.start(examples[0]); flat.start(plane.planeExamples[1]); nodes.start(nodeExamples[0]); desk?.adopt(null); };
try {
  const saved = autosave.read();
  if (saved) open(saved, true);
  else firstVisit();
} catch (error) {
  firstVisit();
  report(`The last session could not be restored. ${error.message}`);
}
doc.clearHistory();
space.viewport?.rig.update(Infinity);
let remembered = null;
try { remembered = JSON.parse(layout.read()); } catch { /* start with one tab */ }
shell.restore(remembered);
ready = true;

if (desktop) {
  document.documentElement.dataset.desktop = '';
  // Menus of a Mac also close when another window is clicked.
  addEventListener('blur', () => { for (const menu of document.querySelectorAll('.menu:popover-open')) menu.hidePopover(); });
  desktop.onFullScreen((on) => document.documentElement.classList.toggle('full-screen', on));
  // A key can reach the page and the menu bar both. The command then runs once.
  let last = { id: null, time: 0 };
  commands.ran = (id) => { last = { id, time: performance.now() }; };
  desktop.onCommand((id) => { if (last.id !== id || performance.now() - last.time > 150) commands.run(id); });
  desktop.onClosing(async () => { saveNow(); await desk.flush(); });
}
