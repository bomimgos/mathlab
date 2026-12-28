/** The 3D scene as a tool: its view, its lists, and the commands that belong to them. */
import { insertObject, openExample } from '../core/insert.js';
import { Selection } from '../core/selection.js';
import { createGizmo } from '../render/gizmo.js';
import { SceneSync } from '../render/scene-sync.js';
import { Viewport } from '../render/viewport.js';
import { formatNumber, h, mathText } from '../ui/dom.js';
import { createInspector } from '../ui/inspector.js';
import { createOutliner } from '../ui/outliner.js';
import { figureShape } from './plane.js';

const short = (x) => formatNumber(Number(x.toFixed(4)));

export function createSpaceTool({ parts, commands, examples, report, hover, stats, changed }) {
  const { document: doc, evaluator, registry } = parts;
  const selection = new Selection(doc);
  const own = { document: doc, evaluator, selection, get colors() { return parts.colors; } };
  const defineParameter = parts.definer(own);
  const pane = h('section', { class: 'viewport', 'aria-label': '3D view' });
  const inspector = createInspector({ ...own, defineParameter, commands, report });
  const tool = {
    id: 'space', title: '3D', pane, selection,
    left: [createOutliner({ ...own, defineParameter, home: 'space' }), inspector.readings],
    right: inspector.element,
    onShown: () => viewport?.invalidate(),
  };

  let viewport = null;
  try {
    viewport = new Viewport(pane, mathText);
  } catch {
    pane.append(h('p', { class: 'fatal' }, 'The 3D view could not start because WebGL is not available. Turn on hardware acceleration in your browser settings, or try another browser. The other tools work without it.'));
    return { ...tool, viewport, open() {}, look() {}, start() {} };
  }
  viewport.content = new SceneSync({ ...own, scene: viewport.scene, labels: viewport.labels, invalidate: viewport.invalidate });
  pane.append(h('div', { class: 'gizmo-holder' }, createGizmo(viewport)));

  selection.on('change', (id) => viewport.content.select(id));
  viewport.on('click', (found) => selection.set(found?.id ?? null));
  viewport.on('hover', (found) => {
    if (!found) return hover('');
    const { u, v, point } = found.hit;
    const place = `(${point.map(short).join(', ')})`;
    hover(u === undefined ? `${doc.get(found.id).name}  ${place}` : `${doc.get(found.id).name}  u = ${short(u)}, v = ${short(v)}  →  ${place}`);
  });
  viewport.on('drag', ({ id, patch }) => {
    selection.set(id);
    doc.transact('Drag', (edit) => edit.setProps(id, patch), { merge: `${id}.drag` });
  });
  viewport.on('dragend', () => doc.closeMerge());
  viewport.on('drawn', () => { stats('space', `${viewport.drawInfo.triangles.toLocaleString('en')} triangles`); changed(); });

  const start = (example) => {
    openExample(own, example, 'space');
    viewport.rig.home();
    viewport.frame();
  };
  const add = (group, list) => list.forEach((command) => commands.add({ group, tool: 'space', ...command }));
  add('Add', registry.all().filter(({ type }) => registry.belongs(type, 'space')).map(({ type, title }) => ({ id: `add.${type}`, title, run: () => insertObject(own, type) })));
  add('Examples', examples.map((example) => ({ id: `example.${example.title}`, title: example.title, about: example.about, run: () => start(example) })));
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
  ]);

  return {
    ...tool, viewport, start,
    setLook(appearance, { rebuild }) {
      viewport.setEnvironment(appearance.get('environment'));
      if (rebuild) viewport.content.rebuild();
    },
    save: () => viewport.rig.save(),
    frame: () => ({ shape: figureShape(pane), grid: viewport.grid.visible }),
    open(view) {
      selection.set(null);
      if (view) viewport.rig.restore(view); else viewport.frame();
      viewport.invalidate();
    },
  };
}
