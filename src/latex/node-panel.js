/** The left panel while a graph of nodes and edges is chosen in the text: the graph itself, its size on the page, and the properties of what is selected. */
import { describe } from '../nodes/describe.js';
import { createNodeEditor } from '../nodes/editor.js';
import { lookOn } from '../nodes/look.js';
import { PRINT } from '../core/looks.js';
import { h } from '../ui/dom.js';
import { createPageFields } from './page-fields.js';

/** The same parts as createFigurePanel gives. */
export function createNodePanel({ figures, report, width, setWidth, palette }, name, actions) {
  const editor = createNodeEditor({
    look: lookOn(PRINT, { grid: false }), palette, report,
    idle: h('p', { class: 'quiet' }, 'Click a node or an edge to change its label and colour. Drag a node to move it.'),
    onChange: () => { if (ready) figures.set(name, { graph: editor.graph.snapshot() }); },
  });
  let ready = false;
  editor.load(figures.get(name).graph);
  ready = true;
  const page = createPageFields({ name, home: 'Nodes', width, setWidth, actions });
  page.update();
  const { history } = editor;
  return {
    name,
    element: h('div', { class: 'figure-panel' }, page.header, h('div', { class: 'figure-box node-figure' }, editor.element), page.section, editor.properties.element),
    update: page.update,
    caption: () => describe(editor.graph).caption,
    document: {
      get undoLabel() { return history.canUndo ? 'Change' : null; }, get redoLabel() { return history.canRedo ? 'Change' : null; },
      undo: () => history.undo(), redo: () => history.redo(),
    },
    setLook() { editor.properties.update(); },
    close: () => editor.dispose(),
  };
}
