/**
 * What can be changed about the selected nodes and edges, or else about the tool in use. A change applies to everything
 * that is selected. Where the selected things differ, a field is empty.
 */
import { h } from '../ui/dom.js';
import { choiceField, colorField, formulaField, numberField, toggleField } from '../ui/fields.js';
import { LINE_TYPES, LINE_WIDTHS, MAX_EDGE_LABEL_LENGTH, MAX_LABEL_LENGTH, RADIUS_MAX, RADIUS_MIN } from './model.js';
import { theme } from './theme.js';

const capital = (word) => word[0].toUpperCase() + word.slice(1);
const plural = (n, word) => (n === 1 ? capital(word) : `${n} ${word}s`);
const WIDTHS = LINE_WIDTHS.map((id) => [id, capital(id)]);
const TYPES = LINE_TYPES.map((id) => [id, capital(id)]);

/** A row of colours to click on, the last of which can be any. `update(color)` marks the one in use. */
function colorRow({ label, palette, paint, onPick }) {
  const row = h('div', { class: 'chips', role: 'group', 'aria-label': label });
  let shown;
  return {
    element: row,
    update(color) {
      const colors = palette(), key = JSON.stringify([colors, colors.map(paint)]);
      if (key !== shown) row.replaceChildren(...colors.map((each) => h('button', { type: 'button', 'data-color': each, 'aria-label': paint(each), style: `background: ${paint(each)}`, onclick: () => onPick(each) })));
      shown = key;
      for (const chip of row.children) chip.ariaPressed = String(chip.dataset.color === color);
    },
  };
}

function sliderField({ label, min, max, step, show = String, onInput }) {
  const input = h('input', { type: 'range', min, max, step, 'aria-label': label, oninput: () => onInput(input.valueAsNumber) });
  const text = h('span', { class: 'share' });
  return {
    element: h('div', { class: 'field' }, h('label', {}, h('span', {}, label), h('span', { class: 'share-line' }, input, text))),
    update(value) {
      input.value = value;
      input.style.setProperty('--at', `${((value - min) / (max - min)) * 100}%`);
      text.textContent = show(value);
    },
  };
}
const percent = (value) => `${Math.round(value * 100)}%`;

/**
 * @param {{graph: import('./model.js').Graph, history: import('./history.js').History, ui: import('./ui-state.js').UIState,
 *   look: () => object, palette: () => string[], remove: () => void, idle?: HTMLElement | null}} parts `idle` is shown while nothing is selected and the tool has no settings
 */
export function createProperties({ graph, history, ui, look, palette, remove, idle = null }) {
  const paint = (color) => look().paint(color);
  // Typing a word or dragging through colours is one step of undo.
  const change = (kind) => (patch) => {
    const ids = [...(kind === 'node' ? ui.group : ui.edges)];
    if (!ids.length) return;
    history.run(() => graph.batch(() => ids.forEach((id) => (kind === 'node' ? graph.updateNode(id, patch) : graph.updateEdge(id, patch)))), { coalesceKey: `${kind}:${ids.join()}:${Object.keys(patch)}` });
  };
  const setNodes = change('node'), setEdges = change('edge');
  const textField = (label, most, set) => {
    const field = formulaField({ label, onInput: (value) => set({ label: value }) });
    field.input.maxLength = most;
    return field;
  };
  const picker = (label, set) => colorField({ label, onInput: (value) => set(look().store(value)) });

  const node = {
    label: textField('Label', MAX_LABEL_LENGTH, setNodes),
    radius: numberField({ label: 'Size', spec: { min: RADIUS_MIN, max: RADIUS_MAX, step: 1 }, onChange: (value) => { if (Number.isFinite(value)) setNodes({ radius: value }); update(); } }),
    fill: colorRow({ label: 'Fill', palette, paint, onPick: (fill) => setNodes({ fill }) }),
    any: picker('Fill', (fill) => setNodes({ fill })),
    stroke: picker('Border', (stroke) => setNodes({ stroke })),
  };
  const edge = {
    label: textField('Label', MAX_EDGE_LABEL_LENGTH, setEdges),
    color: colorRow({ label: 'Colour', palette, paint, onPick: (color) => setEdges({ color }) }),
    any: picker('Colour', (color) => setEdges({ color })),
    type: choiceField({ label: 'Line', options: () => TYPES, empty: 'Different', onChange: (lineType) => { if (lineType) setEdges({ lineType }); } }),
    width: choiceField({ label: 'Width', options: () => WIDTHS, empty: 'Different', onChange: (width) => { if (width) setEdges({ width }); } }),
    directed: toggleField({ label: 'Directed', onChange: (directed) => setEdges({ directed }) }),
    points: toggleField({ label: '3 bend points', onChange: (on) => history.run(() => graph.setThreePoint(ui.edge, on)) }),
    snap: toggleField({ label: 'Bend on grid', onChange: (on) => ui.setSnapCurve(on) }),
  };
  const turn = h('button', { type: 'button', title: 'Let the arrow point the other way', onclick: () => history.run(() => graph.batch(() => [...ui.edges].forEach((id) => graph.reverseEdge(id)))) }, 'Turn around');
  const straighten = h('button', { type: 'button', title: 'Back to where the edge goes by itself', onclick: () => setEdges({ curve: null }) }, 'Reset the bend');
  const bend = h('div', {}, edge.points.element, edge.snap.element);
  const nodeSection = h('section', {}, h('h3', {}, 'Node'), node.label.element, node.radius.element, node.fill.element, node.any.element, node.stroke.element);
  const edgeSection = h('section', {}, h('h3', {}, 'Edge'), edge.label.element, edge.color.element, edge.any.element, edge.type.element, edge.width.element, edge.directed.element, bend, h('div', { class: 'actions' }, turn, straighten));
  const title = h('strong', {});
  const chosen = h('div', {}, h('header', {}, h('span', { class: 'kind' }, 'Selected'), title), nodeSection, edgeSection,
    h('div', { class: 'actions' }, h('button', { type: 'button', onclick: remove }, 'Delete')));

  // Settings of the tools. They belong to the app and not to the graph, so undo leaves them alone.
  const style = [['dotted', 'Dotted'], ['directed', 'Directed'], ['loop', 'Click adds a loop']].map(([name, label]) => ({ name, ...toggleField({ label, onChange: (value) => ui.setLineStyle({ [name]: value }) }) }));
  const pen = {
    color: colorRow({ label: 'Colour', palette: () => theme.marker.swatches, paint: (color) => color, onPick: (color) => ui.setToolSettings('pen', { color }) }),
    any: colorField({ label: 'Colour', onInput: (color) => ui.setToolSettings('pen', { color }) }),
    width: sliderField({ label: 'Thickness', min: theme.marker.widthRange[0], max: theme.marker.widthRange[1], step: 1, onInput: (width) => ui.setToolSettings('pen', { width }) }),
    opacity: sliderField({ label: 'Strength', min: 0.1, max: 1, step: 0.05, show: percent, onInput: (opacity) => ui.setToolSettings('pen', { opacity }) }),
  };
  const eraser = {
    mode: choiceField({ label: 'Removes', options: () => [['standard', 'What it touches'], ['stroke', 'Whole strokes']], onChange: (mode) => ui.setToolSettings('eraser', { mode }) }),
    size: sliderField({ label: 'Size', min: theme.eraser.sizeRange[0], max: theme.eraser.sizeRange[1], step: 1, onInput: (size) => ui.setToolSettings('eraser', { size }) }),
  };
  const bucket = {
    color: colorRow({ label: 'Colour', palette, paint, onPick: (color) => ui.setToolSettings('bucket', { color }) }),
    any: colorField({ label: 'Colour', onInput: (color) => ui.setToolSettings('bucket', { color: look().store(color) }) }),
    opacity: sliderField({ label: 'Strength', min: 0.1, max: 1, step: 0.05, show: percent, onInput: (opacity) => ui.setToolSettings('bucket', { opacity }) }),
  };
  const page = (name, about, fields) => h('div', {}, h('header', {}, h('span', { class: 'kind' }, 'Tool'), h('strong', {}, name)), h('section', {}, fields.map((field) => field.element), h('p', { class: 'quiet' }, about)));
  const pages = {
    line: page('New edges', 'Drag from one node to another. A click on an edge gives it a label.', style),
    pen: page('Highlighter', 'The ink stays on the screen. It is not printed in LaTeX.', Object.values(pen)),
    eraser: page('Eraser', 'It rubs out highlighter ink and nothing else.', Object.values(eraser)),
    bucket: page('Paint bucket', 'Click inside a region that edges enclose. Trim takes a colour away again.', Object.values(bucket)),
  };

  const element = h('div', { class: 'inspector-body node-properties' });
  let tool = null;
  const common = (things, key) => (things.every((thing) => thing[key] === things[0][key]) ? things[0][key] : null);
  function writeLabel({ input, update: write }, things) {
    input.disabled = things.length > 1;
    input.placeholder = things.length > 1 ? 'several selected' : '';
    if (input !== document.activeElement || things.length > 1) write(things.length > 1 ? '' : things[0].label, null);
  }

  function update() {
    const nodes = [...ui.group].map((id) => graph.getNode(id)).filter(Boolean), edges = [...ui.edges].map((id) => graph.getEdge(id)).filter(Boolean);
    const shown = nodes.length || edges.length ? chosen : pages[tool] ?? idle;
    if (element.firstChild !== shown) element.replaceChildren(...(shown ? [shown] : []));
    if (shown === chosen) {
      title.textContent = [nodes.length && plural(nodes.length, 'node'), edges.length && plural(edges.length, 'edge')].filter(Boolean).join(', ');
      nodeSection.hidden = !nodes.length;
      edgeSection.hidden = !edges.length;
    }
    if (nodes.length) {
      writeLabel(node.label, nodes);
      node.radius.update(common(nodes, 'radius') ?? '');
      node.fill.update(common(nodes, 'fill'));
      node.any.update(paint(nodes[0].fill));
      node.stroke.update(paint(nodes[0].stroke));
    }
    if (edges.length) {
      const loop = edges.every(({ from, to }) => from === to), one = edges.length === 1;
      writeLabel(edge.label, edges);
      edge.color.update(common(edges, 'color'));
      edge.any.update(paint(edges[0].color));
      edge.type.update(common(edges, 'lineType'));
      edge.width.update(common(edges, 'width'));
      edge.directed.update(edges.every(({ directed }) => directed));
      bend.hidden = !one || loop;
      edge.points.update(Boolean(edges[0].curve?.points && edges[0].curve.shown));
      edge.snap.update(ui.snapCurve);
      straighten.hidden = !edges.some(({ curve }) => curve);
      turn.hidden = loop || !edges.some(({ directed }) => directed);
    }
    for (const { name, update: write } of style) write(ui.lineStyle[name]);
    for (const [fields, now] of [[pen, ui.pen], [bucket, ui.bucket]]) { fields.color.update(now.color); fields.any.update(fields === pen ? now.color : paint(now.color)); fields.opacity.update(now.opacity); }
    pen.width.update(ui.pen.width);
    eraser.mode.update(ui.eraser.mode);
    eraser.size.update(ui.eraser.size);
  }
  return { element, update, setTool(id) { tool = id; update(); } };
}
