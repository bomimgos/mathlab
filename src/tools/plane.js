/** The 2D calculator as a tool: a list of lines to type in, the plane, and the commands that belong to them. */
import { parse } from '../math/parser.js';
import { Program } from '../math/program.js';
import { freeNames } from '../math/parser.js';
import { insertObject, lineToParameter, openExample } from '../core/insert.js';
import { Selection } from '../core/selection.js';
import { landmarks } from '../modules/plane/expression-type.js';
import { planeExamples } from '../modules/plane/index.js';
import { PlaneView } from '../plane/plane-view.js';
import { formatNumber, h } from '../ui/dom.js';
import { expressionRows } from '../ui/expression-row.js';
import { createGraphSettings } from '../ui/graph-settings.js';
import { createInspector } from '../ui/inspector.js';
import { createOutliner } from '../ui/outliner.js';

const EXPRESSION = 'plane.expression';

/** Coordinates with as many digits as the zoom can tell apart, so 0.3333 when a pixel is 0.01 wide, and 1 when it is 1. */
export function formatPoint([x, y], unitsPerPixel) {
  const digits = Math.max(2, Math.min(10, Math.ceil(-Math.log10(unitsPerPixel)) + 2));
  return `(${[x, y].map((value) => formatNumber(Number(value.toFixed(digits)))).join(', ')})`;
}

export function createPlaneTool({ parts, commands, report, hover, changed }) {
  const { document: doc, evaluator, registry } = parts;
  const selection = new Selection(doc);
  const own = { document: doc, evaluator, selection, get colors() { return parts.colors; } };
  const defineParameter = parts.definer(own);
  const attempt = (action) => { try { return action(); } catch (error) { report(error.message); return null; } };

  const pane = h('section', { class: 'plane-pane', 'aria-label': '2D graph' });
  const view = new PlaneView(pane, { document: doc, evaluator, landmarks, formatPoint });
  pane.append(h('div', { class: 'zoom', role: 'group', 'aria-label': 'Zoom' },
    h('button', { type: 'button', title: 'Zoom in', 'aria-label': 'Zoom in', onclick: () => view.zoom(0.7) }, '+'),
    h('button', { type: 'button', title: 'Zoom out', 'aria-label': 'Zoom out', onclick: () => view.zoom(1 / 0.7) }, '−'),
    h('button', { type: 'button', title: 'Back to the start', 'aria-label': 'Back to the start', onclick: () => view.home() }, '⌂')));

  // The list. Its last field is always empty: typing there makes a new line and carries on in it.
  const commit = (id) => attempt(() => lineToParameter(own, id));
  const rows = expressionRows({
    ...own, defineParameter,
    onLeave: (id) => { commit(id); },
    onEnter: () => next.focus(), // leaving the line turns a = 2 into a slider
  });
  const next = h('input', { type: 'text', class: 'formula', 'aria-label': 'New line', placeholder: 'y = x^2, a = 1, (2, 3), …', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off' });
  next.addEventListener('input', () => {
    const { value } = next;
    if (!value) return;
    const at = next.selectionStart;
    next.value = '';
    const id = attempt(() => insertObject(own, EXPRESSION, { props: { line: value } }));
    if (id) rows.focus(id, at);
  });
  next.addEventListener('focus', () => selection.set(null));
  const footer = h('div', { class: 'expression new-line' }, h('span', { class: 'swatch-button blank' }, h('span', { class: 'swatch' })), next);

  const read = (text) => {
    const tree = parse(text), names = freeNames(tree);
    if (names.length) throw new Error(`A range is a number, so “${names[0]}” cannot be used`);
    return new Program([tree], [], []).at([], [])[0][0];
  };
  const settings = createGraphSettings({ view, read, report });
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
    run: () => (type === EXPRESSION ? next.focus() : insertObject(own, type)),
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
    left: [createOutliner({ ...own, defineParameter, home: 'plane', rows: { [EXPRESSION]: rows.row }, footer, hint: 'Type an equation, a function or a point below, or open an example.' }), inspector.readings],
    right: inspector.element,
    onShown: () => view.invalidate(),
    setLook: (appearance) => view.setLook(appearance.get('environment')),
    save: () => view.save(),
    open(saved) { selection.set(null); view.restore(saved); settings.update(); },
    /** Add a line from another tool, and show it. */
    addLine(line) { const id = insertObject(own, EXPRESSION, { props: { line } }); view.invalidate(); return id; },
  };
}
