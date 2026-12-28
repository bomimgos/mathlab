/** The 2D calculator as a tool: a list of lines to type in, the plane, and the commands that belong to them. */
import { insertObject, openExample } from '../core/insert.js';
import { Selection } from '../core/selection.js';
import { landmarks } from '../modules/plane/expression-type.js';
import { planeExamples } from '../modules/plane/index.js';
import { PlaneView } from '../plane/plane-view.js';
import { formatNumber, h } from '../ui/dom.js';
import { createExpressionList } from '../ui/expression-list.js';
import { createGraphSettings } from '../ui/graph-settings.js';
import { createInspector } from '../ui/inspector.js';

const EXPRESSION = 'plane.expression';

/** Coordinates with as many digits as the zoom can tell apart, so 0.3333 when a pixel is 0.01 wide, and 1 when it is 1. */
export function formatPoint([x, y], unitsPerPixel) {
  const digits = Math.max(2, Math.min(10, Math.ceil(-Math.log10(unitsPerPixel)) + 2));
  return `(${[x, y].map((value) => formatNumber(Number(value.toFixed(digits)))).join(', ')})`;
}

/** Height divided by width of a pane, kept to what fits on a page. */
export const figureShape = ({ clientWidth, clientHeight }) => (clientWidth && clientHeight ? Math.round(Math.max(0.5, Math.min(1, clientHeight / clientWidth)) * 100) / 100 : 0.75);

export function createPlaneTool({ parts, commands, report, hover, changed }) {
  const { document: doc, evaluator, registry } = parts;
  const selection = new Selection(doc);
  const own = { document: doc, evaluator, selection, get colors() { return parts.colors; } };
  const defineParameter = parts.definer(own);

  const pane = h('section', { class: 'plane-pane', 'aria-label': '2D graph' });
  const view = new PlaneView(pane, { document: doc, evaluator, landmarks, formatPoint });
  pane.append(h('div', { class: 'zoom', role: 'group', 'aria-label': 'Zoom' },
    h('button', { type: 'button', title: 'Zoom in', 'aria-label': 'Zoom in', onclick: () => view.zoom(0.7) }, '+'),
    h('button', { type: 'button', title: 'Zoom out', 'aria-label': 'Zoom out', onclick: () => view.zoom(1 / 0.7) }, '−'),
    h('button', { type: 'button', title: 'Back to the start', 'aria-label': 'Back to the start', onclick: () => view.home() }, '⌂')));

  const lines = createExpressionList({ ...own, defineParameter, report });
  const settings = createGraphSettings({ view, report });
  const surroundings = (id) => ({
    window: view.window,
    others: view.scene.shown().filter(({ object }) => object.id !== id).map(({ value }) => value.curve).filter(Boolean),
  });
  const inspector = createInspector({ ...own, defineParameter, commands, report, idle: settings.element, surroundings });
  settings.update();

  selection.on('change', (id) => { view.select(id); settings.update(); });
  view.on('select', (id) => selection.set(id));
  view.on('hover', (found) => {
    if (!found) return hover('');
    const { x0, x1, width } = view.window, unit = (x1 - x0) / width;
    const label = found.id && doc.has(found.id) ? registry.label(doc.get(found.id)) : '';
    const place = found.point ? formatPoint([found.point.x, found.point.y], unit) : found.at ? formatPoint(found.at, unit) : '';
    hover([label, place].filter(Boolean).join('  '));
  });
  view.on('drag', ({ id, edits }) => {
    selection.set(id);
    if (edits.length) doc.transact('Drag', (edit) => edits.forEach((each) => edit.setProps(each.id, each.patch)), { merge: `${id}.drag` });
  });
  view.on('dragend', () => doc.closeMerge());
  view.on('view', () => { inspector.readSoon(); changed(); });

  const start = (example) => {
    openExample(own, example, 'plane');
    view.home();
    selection.set(null);
  };
  const add = (group, list) => list.forEach((command) => commands.add({ group, tool: 'plane', ...command }));
  add('Add', registry.all().filter(({ type }) => registry.belongs(type, 'plane')).map(({ type, title }) => ({
    id: `plane.add.${type}`, title: type === EXPRESSION ? 'Expression, equation or point' : title,
    run: () => (type === EXPRESSION ? lines.focus() : insertObject(own, type)),
  })));
  add('Examples', planeExamples.map((example) => ({ id: `plane.example.${example.title}`, title: example.title, about: example.about, run: () => start(example) })));
  const toggle = (name, id, title, on, off) => ({ id, title, checked: () => view.options[name] === on, run: () => { view.setOption(name, view.options[name] === on ? off : on); settings.update(); } });
  add('View', [
    { id: 'plane.home', title: 'Reset view', keys: ['0'], run: () => view.home() },
    { id: 'plane.in', title: 'Zoom in', keys: ['+', '=', 'Shift++'], run: () => view.zoom(0.7) },
    { id: 'plane.out', title: 'Zoom out', keys: ['-'], run: () => view.zoom(1 / 0.7) },
    { id: 'plane.square', title: 'Same scale on both axes', enabled: () => !view.isSquare, run: () => view.square() },
    { ...toggle('grid', 'plane.grid', 'Grid', 'lines', 'none'), keys: ['G'] },
    toggle('grid', 'plane.polar', 'Circular grid', 'polar', 'lines'),
    toggle('axes', 'plane.axes', 'Axes', true, false),
    toggle('inPi', 'plane.pi', 'x in multiples of π', true, false),
  ]);

  return {
    id: 'plane', title: '2D', pane, selection, view, start,
    left: [lines.element, inspector.readings],
    right: inspector.element,
    onShown: () => view.invalidate(),
    setLook: (appearance) => view.setLook(appearance.get('environment')),
    save: () => view.save(),
    /** The proportions of the pane, for a figure. */
    frame: () => ({ shape: figureShape(pane) }),
    open(saved) { selection.set(null); view.restore(saved); settings.update(); },
    /** Add a line from another tool, and show it. */
    addLine(line) { const id = insertObject(own, EXPRESSION, { props: { line } }); view.invalidate(); return id; },
  };
}
