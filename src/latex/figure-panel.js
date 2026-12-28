/** The left panel while a graph of the text is chosen: its picture, its size on the page, its objects and their properties. */
import { Selection } from '../core/selection.js';
import { landmarks } from '../modules/plane/expression-type.js';
import { PlaneView } from '../plane/plane-view.js';
import { h } from '../ui/dom.js';
import { createExpressionList } from '../ui/expression-list.js';
import { choiceField, toggleField } from '../ui/fields.js';
import { createGraphSettings } from '../ui/graph-settings.js';
import { createInspector } from '../ui/inspector.js';
import { createOutliner } from '../ui/outliner.js';
import { captionOf } from './caption.js';
import { LOOKS, WIDTH } from './figures.js';
import { createPageFields } from './page-fields.js';

const SHAPES = [['0.5', 'Wide, 2 to 1'], ['0.625', 'Wide, 8 to 5'], ['0.75', 'Usual, 4 to 3'], ['1', 'Square'], ['1.25', 'Tall, 4 to 5']];
const HOMES = { plane: '2D', space: '3D' };

/**
 * @param {{figures: import('./figures.js').Figures, painter: import('./space-painter.js').SpacePainter, parts: object,
 *   report: Function, formatPoint: Function, width: (name: string) => number, setWidth: (name: string, share: number) => void}} given
 * @param {string} name
 * @param {{back: () => void, refresh: () => void, open: () => void, find: () => void}} actions
 */
export function createFigurePanel({ figures, painter, parts, report, formatPoint, width, setWidth }, name, actions) {
  const start = figures.get(name);
  const isPlane = start.kind === 'plane';
  // The picture is laid out at the size it has on the page and then scaled to the panel, so both look the same.
  const box = h('div', { class: 'figure-inner' });
  const frame = h('div', { class: 'figure-box' }, box);
  box.style.width = `${WIDTH[start.kind]}px`;
  const fit = new ResizeObserver(() => { box.style.transform = `scale(${frame.clientWidth / WIDTH[start.kind]})`; });
  fit.observe(frame);
  const stops = [];
  let own, view, lines, inspector, settings;

  const session = figures.session(start, ({ document, evaluator }) => {
    const selection = new Selection(document);
    own = { document, evaluator, selection, get colors() { return parts.colors; } };
    const defineParameter = parts.definer(own);
    const commands = { run: (id) => { if (id === 'object.delete') document.transact('Delete', (edit) => edit.remove(selection.id)); } };
    if (isPlane) {
      view = new PlaneView(box, { document, evaluator, landmarks, formatPoint });
      settings = createGraphSettings({ view, report });
      view.on('select', (id) => selection.set(id));
      selection.on('change', (id) => { view.select(id); settings.update(); });
      view.on('drag', ({ id, edits }) => {
        selection.set(id);
        if (edits.length) document.transact('Drag', (edit) => edits.forEach((each) => edit.setProps(each.id, each.patch)), { merge: `${id}.drag` });
      });
      view.on('dragend', () => document.closeMerge());
    }
    const grid = toggleField({ label: 'Grid and axes', onChange: (value) => { figures.set(name, { grid: value }); painter.viewport.setGridVisible(value); } });
    grid.update(start.grid !== false);
    inspector = createInspector({
      ...own, defineParameter, commands, duplicate: false, report,
      idle: isPlane ? settings.element : h('section', {}, h('h3', {}, 'Scene'), grid.element),
      surroundings: isPlane ? () => ({ window: view.window, others: [] }) : undefined,
    });
    lines = isPlane ? createExpressionList({ ...own, defineParameter, report }).element : createOutliner({ ...own, defineParameter, home: 'space' });
  });

  // What is changed here goes straight into the figure; the page follows with the next Compile.
  stops.push(session.document.on('change', () => figures.set(name, { objects: session.document.all() })));
  const setLook = () => {
    const environment = figures.look(figures.get(name));
    if (isPlane) view.setLook(environment); else painter.setEnvironment(environment);
  };
  if (isPlane) {
    view.restore(start.view);
    // The box has another width than the page, and only the part of the plane in view counts.
    view.on('view', () => figures.set(name, { view: view.save() }));
  } else {
    box.append(painter.element);
    stops.push(painter.attach(session, own.selection));
    painter.view(start, figures.look(start));
    const { viewport } = painter;
    stops.push(
      viewport.on('click', (found) => own.selection.set(found?.id ?? null)),
      viewport.on('drag', ({ id, patch }) => { own.selection.set(id); session.document.transact('Drag', (edit) => edit.setProps(id, patch), { merge: `${id}.drag` }); }),
      viewport.on('dragend', () => session.document.closeMerge()),
      viewport.on('drawn', () => { if (!painter.busy) figures.set(name, { view: viewport.rig.save() }); }),
    );
  }
  setLook();

  const setShape = () => { for (const each of [box, frame]) each.style.aspectRatio = `1 / ${figures.get(name).shape}`; };
  setShape();
  const shape = choiceField({
    label: 'Shape', options: () => { const now = String(figures.get(name).shape); return SHAPES.some(([id]) => id === now) ? SHAPES : [[now, 'As in the tab'], ...SHAPES]; },
    onChange: (value) => { figures.set(name, { shape: Number(value) }); setShape(); },
  });
  const look = choiceField({ label: 'Colours', options: () => LOOKS, onChange: (value) => { figures.set(name, { look: value }); setLook(); } });
  const page = createPageFields({ name, home: HOMES[start.kind], width, setWidth, actions }, [shape.element, look.element]);

  function update() {
    page.update();
    shape.update(String(figures.get(name).shape));
    look.update(figures.get(name).look);
  }
  update();

  const element = h('div', { class: 'figure-panel' },
    page.header, frame, page.section,
    lines, inspector.element);

  return {
    name, element, update, document: session.document,
    caption: () => captionOf(session, start.kind),
    setLook,
    close() { fit.disconnect(); for (const stop of stops) stop(); box.replaceChildren(); },
  };
}
