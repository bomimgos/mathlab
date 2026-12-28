/** The Nodes tab: draw graphs of nodes and edges, read off what is true of them, and hand them to LaTeX as TikZ. */
import { translated } from '../core/appearance.js';
import { COLOR_SETS } from '../core/looks.js';
import { copyText } from '../nodes/clipboard.js';
import { describe, describeNode } from '../nodes/describe.js';
import { createNodeEditor } from '../nodes/editor.js';
import { nodeExamples } from '../nodes/examples.js';
import { addCompleteBipartite, addCompleteGraph, addCycle, MAX_GENERATED } from '../nodes/generators.js';
import { importImage, pictureIn } from '../nodes/importer.js';
import { lookOn } from '../nodes/look.js';
import { checkGraph, checkView, emptyGraph } from '../nodes/storage.js';
import { graphToTikz } from '../nodes/tikz.js';
import { askNumbers } from '../ui/ask.js';
import { h } from '../ui/dom.js';
import { menuButton } from '../ui/menu.js';

const size = (label, value) => ({ label, min: 1, max: MAX_GENERATED, value });
const FAMILIES = [
  { id: 'complete', title: 'Complete graph…', key: 'K', about: 'Every pair of nodes is joined', fields: [size('Nodes', 5)], build: (graph, [n], at) => addCompleteGraph(graph, n, at) },
  { id: 'bipartite', title: 'Complete bipartite graph…', key: 'B', about: 'Two sides, joined across', fields: [size('On the left', 3), size('On the right', 3)], build: (graph, [m, n], at) => addCompleteBipartite(graph, m, n, at) },
  { id: 'cycle', title: 'Cycle…', key: 'C', about: 'Each node is joined to the next', fields: [size('Nodes', 5)], build: (graph, [n], at) => addCycle(graph, n, at) },
];
/** The colours to choose from: paper, the set of the Appearance window, and ink. */
export const nodePalette = (appearance) => ['#ffffff', ...appearance.get('colors').objects, '#222222'];

export function createNodesTool({ commands, appearance, report, shell, changed, stats, insertTikz }) {
  const readings = h('div', { class: 'readings' });
  const help = h('div', {}, h('header', {}, h('span', { class: 'kind' }, 'Graph'), h('strong', {}, 'Nodes and edges')),
    h('section', {}, ['Node: click to add one.', 'Edge: drag from one node to another. Up to five edges can join the same two.', 'Select: click something, or draw a loop around several things. Drag a node to move it, and the round handle of an edge to bend it.', 'Trim: swipe over what should go.', 'Drag with the right button to move the drawing, and scroll to zoom.'].map((text) => h('p', { class: 'quiet' }, text))));
  let ready = false;

  const editor = createNodeEditor({
    look: lookOn(appearance.get('environment')), palette: () => nodePalette(appearance), report, idle: help,
    onChange: () => { if (ready) { readSoon(); changed(); } },
    onSelect: () => { if (ready) { refresh(); readSoon(); } },
    onView: () => { if (ready) changed(); },
  });
  const { graph, history, ui } = editor;

  // ---- The bar -----------------------------------------------------------------------------------------------------------
  const buttons = new Map(editor.tools.map(({ id, label, key, title, dock }) => [id, h('button', { type: 'button', 'aria-pressed': 'false', class: dock ? 'draws' : null, title: `${title ?? label}  ${key.toUpperCase()}`, onclick: () => editor.setTool(id) }, label)]));
  const command = (id) => ({ title: commands.get(id).title, hint: commands.get(id).about, disabled: !commands.enabled(id), run: () => commands.run(id) });
  const of = (dock) => editor.tools.filter((tool) => Boolean(tool.dock) === dock).map(({ id }) => buttons.get(id));
  const rule = () => h('span', { class: 'rule' });
  const bar = h('div', { class: 'tex-bar node-bar', role: 'toolbar', 'aria-label': 'Tools' }, of(false), rule(), of(true), rule(),
    menuButton('Graphs', () => FAMILIES.map(({ id }) => command(`nodes.${id}`)), { hint: 'Add a well-known graph' }),
    menuButton('Arrange', () => ['arrange', 'snap', 'renumber', 'labels'].map((id) => command(`nodes.${id}`))),
    h('button', { type: 'button', title: 'Read a graph from a picture. You can also paste one, or drop it here', onclick: () => commands.run('nodes.picture') }, 'From a picture'));
  const zoom = h('div', { class: 'zoom', role: 'group', 'aria-label': 'Zoom' },
    h('button', { type: 'button', title: 'Zoom in', 'aria-label': 'Zoom in', onclick: () => editor.zoom(1.4) }, '+'),
    h('button', { type: 'button', title: 'Zoom out', 'aria-label': 'Zoom out', onclick: () => editor.zoom(1 / 1.4) }, '−'),
    h('button', { type: 'button', title: 'Show everything', 'aria-label': 'Show everything', onclick: () => editor.fit() }, '⌂'));
  const ground = h('div', { class: 'node-ground' }, editor.element, zoom);
  const pane = h('section', { class: 'nodes', 'aria-label': 'Nodes' }, bar, ground);

  function refresh() {
    for (const [id, button] of buttons) button.ariaPressed = String(editor.tool === id);
    shell.refresh();
  }

  // ---- What can be read off ----------------------------------------------------------------------------------------------
  const rows = (list) => h('dl', { class: 'readouts' }, list.flatMap(([label, value, note]) => [h('dt', {}, label), h('dd', {}, value), note ? h('dd', { class: 'note' }, note) : null]).filter(Boolean));
  let waiting = 0;
  function read() {
    waiting = 0;
    const { name, rows: found } = describe(graph);
    const [only] = ui.group, node = ui.group.size === 1 ? graph.getNode(only) : null;
    readings.replaceChildren(...(found.length ? [
      h('section', {}, h('h3', {}, name ?? 'This graph'), rows(found)),
      ...(node ? [h('section', {}, h('h3', {}, node.label ? `Node ${node.label}` : 'The selected node'), rows(describeNode(graph, only)))] : []),
    ] : [h('p', { class: 'empty' }, 'Choose Node and click to begin, or take a graph from the Graphs menu.')]));
    stats('nodes', found.length ? `${graph.nodes.length} nodes · ${graph.edges.length} edges` : '');
  }
  const readSoon = () => { if (!waiting) waiting = requestAnimationFrame(read); };

  // ---- Pictures ----------------------------------------------------------------------------------------------------------
  const fromPicture = (file) => importImage(editor.ctx, file).catch((error) => report(error.message));
  addEventListener('paste', (event) => {
    const picture = pictureIn(event.clipboardData);
    if (!picture || shell.active.id !== 'nodes' || event.target.closest?.('input, textarea')) return;
    event.preventDefault();
    fromPicture(picture);
  });
  const hasFiles = (event) => [...(event.dataTransfer?.types ?? [])].includes('Files');
  ground.addEventListener('dragover', (event) => { if (hasFiles(event)) { event.preventDefault(); ground.classList.add('dropping'); } });
  ground.addEventListener('dragleave', () => ground.classList.remove('dropping'));
  ground.addEventListener('drop', (event) => {
    ground.classList.remove('dropping');
    if (!hasFiles(event)) return;
    event.preventDefault();
    const picture = pictureIn(event.dataTransfer);
    if (picture) fromPicture(picture); else report('That is not a picture.');
  });

  // ---- Commands ----------------------------------------------------------------------------------------------------------
  const add = (group, list) => list.forEach((each) => commands.add({ group, tool: 'nodes', ...each }));
  const any = () => graph.nodes.length > 0;
  const chosen = () => ui.group.size + ui.edges.size > 0;
  add('Add', [
    ...FAMILIES.map(({ id, title, key, about, fields, build }) => ({ id: `nodes.${id}`, title, about, keys: [key], run: async () => {
      const values = await askNumbers({ title: title.replace('…', ''), fields });
      if (values) editor.insert((into, middle) => build(into, values, middle));
    } })),
    { id: 'nodes.picture', title: 'Graph from a picture…', about: 'Reads circles joined by lines', run: () => {
      const input = h('input', { type: 'file', accept: 'image/*' });
      input.addEventListener('change', () => { if (input.files[0]) fromPicture(input.files[0]); });
      input.click();
    } },
    { id: 'nodes.insertTikz', title: 'Insert in LaTeX as TikZ code', about: 'Writes the code itself into the text', enabled: any, run: () => insertTikz(graphToTikz(graph)) },
  ]);
  add('Examples', nodeExamples.map(({ title, about, build }) => ({ id: `nodes.example.${title}`, title, about, run: () => start({ build }) })));
  add('Edit', [
    { id: 'nodes.all', title: 'Select everything', keys: ['Mod+A'], enabled: any, run: () => editor.selectAll() },
    { id: 'nodes.delete', title: 'Delete what is selected', keys: ['Delete', 'Backspace'], enabled: chosen, run: () => editor.remove() },
    { id: 'nodes.escape', title: 'Clear selection', keys: ['Escape'], run: () => editor.escape() },
    { id: 'nodes.arrange', title: 'Arrange neatly', about: 'Trees in levels, cycles in a ring, the rest by springs', enabled: any, run: () => editor.arrange() },
    { id: 'nodes.snap', title: 'Move nodes onto the grid', about: 'Shapes stay symmetric', enabled: any, run: () => editor.snap() },
    { id: 'nodes.renumber', title: 'Number the nodes from the top', about: 'Names that are not numbers stay', enabled: any, run: () => editor.renumber() },
    { id: 'nodes.labels', title: 'Remove labels', about: 'Of what is selected, or of everything', enabled: any, run: () => editor.clearLabels() },
    { id: 'nodes.tikz', title: 'Copy as TikZ', enabled: any, run: async () => report(await copyText(graphToTikz(graph)) ? 'Copied. It needs the packages tikz and graphicx.' : 'This browser did not allow copying. Add, Insert in LaTeX as TikZ code shows the code in the text.') },
  ]);
  add('View', [
    { id: 'nodes.fit', title: 'Show everything', keys: ['0'], run: () => editor.fit() },
    { id: 'nodes.in', title: 'Zoom in', keys: ['+', '=', 'Shift++'], run: () => editor.zoom(1.4) },
    { id: 'nodes.out', title: 'Zoom out', keys: ['-'], run: () => editor.zoom(1 / 1.4) },
  ]);
  add('Tools', editor.tools.map(({ id, label, key }) => ({ id: `nodes.tool.${id}`, title: `Tool: ${label}`, keys: [key.toUpperCase()], run: () => editor.setTool(id) })));

  function start({ build }) {
    const next = emptyGraph();
    build(next);
    editor.replace(next.snapshot());
  }
  editor.load(emptyGraph().snapshot());
  ready = true;
  refresh();
  read();

  return {
    id: 'nodes', title: 'Nodes', pane, start,
    left: readings, leftTitle: 'Facts', right: editor.properties.element,
    onShown: () => { readSoon(); },
    onArranged: readSoon,
    setLook() {
      const environment = appearance.get('environment');
      ground.style.setProperty('--sky', environment.top);
      ground.style.setProperty('--floor', environment.bottom);
      editor.setLook(lookOn(environment));
    },
    /** Give nodes and edges the colours of another set, as the objects of the other tabs get them. */
    recolor(before, to) {
      const from = [before, ...COLOR_SETS.map(({ objects }) => objects)];
      const next = (color) => translated(color, from, to);
      history.run(() => graph.batch(() => {
        for (const { id, fill, stroke } of graph.nodes) graph.updateNode(id, { fill: next(fill), stroke: next(stroke) });
        for (const { id, color } of graph.edges) graph.updateEdge(id, { color: next(color) });
        for (const { id, color } of graph.fills) graph.updateFill(id, { color: next(color) });
      }), { coalesceKey: 'colors' });
    },
    /** The graph for a figure, or null when there is none. */
    capture: () => (any() ? { graph: checkGraph(graph.snapshot()) } : null),
    openGraph(snapshot) { editor.replace(checkGraph(snapshot)); },
    clear: () => editor.clear(),
    undo: () => history.undo(), redo: () => history.redo(), canUndo: () => history.canUndo, canRedo: () => history.canRedo,
    save: () => ({ graph: graph.snapshot(), view: editor.center() }),
    open(saved) {
      ready = false;
      editor.load(checkGraph(saved?.graph), checkView(saved?.view));
      ready = true;
      refresh();
      readSoon();
    },
  };
}
