/** The drawing surface for a graph with its tools, selection, history and properties. The Nodes tab has one, and so has a graph in the LaTeX text. */
import { h } from '../ui/dom.js';
import { snapNodesToGrid } from './grid.js';
import { History } from './history.js';
import { attachInput } from './input.js';
import { createLabelPopup } from './labelpopup.js';
import { beautifyPositions } from './layout.js';
import { createProperties } from './properties.js';
import { Renderer } from './render.js';
import { emptyGraph } from './storage.js';
import { createTools } from './tools/index.js';
import { UIState } from './ui-state.js';
import { View } from './view.js';

/** The box around everything drawn, or null for an empty graph. */
export function boundsOf(graph) {
  const boxes = graph.componentBounds();
  if (!boxes.length) return null;
  return { minX: Math.min(...boxes.map((b) => b.minX)), minY: Math.min(...boxes.map((b) => b.minY)), maxX: Math.max(...boxes.map((b) => b.maxX)), maxY: Math.max(...boxes.map((b) => b.maxY)) };
}

/**
 * @param {{look: object, palette: () => string[], report: (text: string) => void, idle?: HTMLElement}} given `look` comes from look.js
 * `onChange` is called after a change of the graph, `onSelect` after one of the selection or tool, `onView` after moving or zooming.
 */
export function createNodeEditor({ look, palette, report, idle, onChange, onSelect, onView }) {
  const canvas = h('canvas', { class: 'node-canvas', tabindex: '-1', 'aria-label': 'Graph', role: 'img' });
  const element = h('div', { class: 'node-stage' }, canvas);
  const graph = emptyGraph(), history = new History(graph), view = new View(), ui = new UIState();
  const tools = createTools();
  let active = tools[0], pending = null, asked = null, viewKey = '';

  const labelPopup = createLabelPopup({ stage: element, graph, view, history, requestRedraw: () => renderer.requestRedraw() });
  const overlay = () => ({ group: ui.group, selectedEdges: ui.edges, labelEdge: labelPopup.edgeId(), ...(active.overlay() ?? {}) });
  const renderer = new Renderer(canvas, graph, view, overlay, look);
  renderer.onDraw = () => {
    labelPopup.reposition();
    const key = `${view.scale} ${view.tx} ${view.ty}`;
    if (key !== viewKey) { viewKey = key; onView?.(); }
  };
  renderer.onResize = (w, height, before, heightBefore) => {
    if (pending) { pending(w, height); pending = null; }
    // What is in the middle stays there when the window or the split changes.
    else if (before) view.panBy((w - before) / 2, (height - heightBefore) / 2);
    else view.place({ x: 0, y: 0, scale: 1 }, w, height);
  };
  /** Set the view now, or as soon as the canvas has a size. */
  const whenSized = (run) => {
    const [w, height] = renderer.size;
    if (w && canvas.clientWidth) { run(w, height); renderer.requestRedraw(); } else pending = run;
  };
  const ctx = { graph, view, ui, history, canvas, labelPopup, report, requestRedraw: () => renderer.requestRedraw() };
  const input = attachInput(canvas, ctx, () => active);

  const remove = () => {
    if (ui.group.size + ui.edges.size) history.run(() => graph.remove({ nodeIds: [...ui.group], edgeIds: [...ui.edges] }));
  };
  const properties = createProperties({ graph, history, ui, look: () => renderer.look, palette, remove, idle });

  function sync() {
    // What was deleted, or taken away by undo, cannot stay selected. Changing the selection calls this again.
    const nodes = [...ui.group].filter((id) => graph.getNode(id)), edges = [...ui.edges].filter((id) => graph.getEdge(id));
    if (nodes.length !== ui.group.size || edges.length !== ui.edges.size) { ui.setSelection(nodes, edges); return; }
    properties.update();
    renderer.requestRedraw();
    onSelect?.();
  }
  ui.subscribe(sync);
  graph.subscribe(() => { sync(); onChange?.(); });
  history.subscribe(() => onSelect?.());

  function setTool(id) {
    const next = tools.find((tool) => tool.id === id);
    if (!next) return;
    active.cancel(ctx); // drop a gesture that is half done; the selection stays
    input.reset();
    active = next;
    canvas.style.cursor = next.cursor;
    properties.setTool(id);
    renderer.requestRedraw();
    onSelect?.();
  }
  const fit = () => { const bounds = boundsOf(graph); whenSized((w, height) => (bounds ? view.fit(bounds, w, height, { margin: Math.min(40, w / 10) }) : view.place({ x: 0, y: 0, scale: 1 }, w, height))); };
  setTool('lasso');

  return {
    element, graph, history, ui, ctx, tools, properties, setTool, fit, remove,
    get tool() { return active.id; },
    get isEmpty() { return !graph.nodes.length && !graph.marks.length; },
    escape() { active.cancel(ctx); ui.clear(); },
    selectAll: () => ui.setSelection(graph.nodes.map(({ id }) => id), graph.edges.map(({ id }) => id)),
    setLook(next) { renderer.look = next; properties.update(); renderer.requestRedraw(); },
    zoom(factor) { view.zoomAt({ x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 }, factor); renderer.requestRedraw(); },
    /** What `load` needs to show the same part again. */
    center: () => (renderer.size[0] && !pending ? view.center(...renderer.size) : asked),
    /** Replace everything. The history starts again. @param {object} snapshot see storage.js @param {object | null} [place] null shows all of it */
    load(snapshot, place = null) {
      labelPopup.close();
      active.cancel(ctx);
      ui.clear();
      graph.restore(snapshot);
      history.clear();
      asked = place;
      if (place) whenSized((w, height) => view.place(place, w, height)); else fit();
    },
    /** Replace everything as one step that undo takes back. */
    replace(snapshot) { ui.clear(); history.run(() => graph.restore(snapshot)); fit(); },
    /** Run something that adds nodes, and make sure they are in view. `build(graph, middle)` returns their ids. */
    insert(build) {
      let ids = [];
      history.run(() => graph.batch(() => { ids = build(graph, view.screenToWorld({ x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 })); }));
      const made = ids.map((id) => graph.getNode(id));
      if (!made.length) return;
      const edge = (key, sign) => made.map((node) => node[key] + sign * node.radius);
      view.reveal({ minX: Math.min(...edge('x', -1)), maxX: Math.max(...edge('x', 1)), minY: Math.min(...edge('y', -1)), maxY: Math.max(...edge('y', 1)) }, canvas.clientWidth, canvas.clientHeight, 40);
      ui.clear();
      renderer.requestRedraw();
    },
    snap: () => history.run(() => snapNodesToGrid(graph, view)),
    arrange() { const places = beautifyPositions(graph); if (places) { history.run(() => graph.moveNodes(places)); fit(); } },
    /** Number the nodes again from the top, but only those that have a number as their label. */
    renumber() {
      const numbered = graph.nodes.filter(({ label }) => /^\d+$/.test(label)).sort((a, b) => Math.round(a.y) - Math.round(b.y) || a.x - b.x || a.id - b.id);
      history.run(() => graph.batch(() => numbered.forEach(({ id }, i) => graph.updateNode(id, { label: String(i + 1) }))));
    },
    /** Take the labels away from what is selected, or from everything. */
    clearLabels() {
      const all = !ui.group.size && !ui.edges.size;
      history.run(() => graph.batch(() => {
        for (const id of all ? graph.nodes.map((node) => node.id) : ui.group) graph.updateNode(id, { label: '' });
        for (const id of all ? graph.edges.map((edge) => edge.id) : ui.edges) graph.updateEdge(id, { label: '' });
      }));
    },
    clear: () => history.run(() => graph.batch(() => { graph.remove({ nodeIds: graph.nodes.map(({ id }) => id) }); graph.clearMarks(); graph.clearFills(); })),
    dispose() { renderer.observer.disconnect(); labelPopup.dispose(); },
  };
}
