/** One hidden 3D view that draws the scenes of all figures, because a page can have only a few of them. */
import { SceneSync } from '../render/scene-sync.js';
import { Viewport } from '../render/viewport.js';
import { h, mathText } from '../ui/dom.js';

export class SpacePainter {
  element = h('div', { class: 'viewport figure-view' });
  busy = false; // true while a figure is painted that is not the one on show
  style = 0; // counts changes of colours and light, which are the same for all scenes
  #viewport = null;
  #shown = null;

  constructor(figures) { this.figures = figures; }

  get viewport() { return (this.#viewport ??= new Viewport(this.element, mathText)); }

  /** Show objects that are being edited, and keep showing them. @param {object} session see Figures.session */
  attach({ document, evaluator }, selection) {
    const { viewport } = this;
    viewport.content?.dispose();
    viewport.content = new SceneSync({ document, evaluator, scene: viewport.scene, labels: viewport.labels, invalidate: viewport.invalidate });
    this.#shown = { document, evaluator };
    const stop = selection?.on('change', (id) => viewport.content.select(id));
    return () => {
      stop?.();
      if (this.#shown?.document !== document) return;
      viewport.content.dispose();
      viewport.content = null;
      this.#shown = null;
    };
  }

  view(figure, environment) {
    const { viewport } = this;
    viewport.setEnvironment(environment);
    viewport.setGridVisible(figure.grid !== false);
    if (figure.view?.target) viewport.rig.restore(figure.view); else viewport.frame();
    viewport.rig.update(Infinity);
  }

  /** @returns {HTMLCanvasElement} */
  paint(figure, environment, size) {
    const { viewport } = this;
    const before = this.#shown && { content: viewport.content, view: viewport.rig.save(), environment: this.environment, grid: viewport.grid.visible };
    if (before) viewport.content = null;
    // What is on show stays loaded but leaves the scene while another figure is drawn.
    this.busy = true;
    const kept = before ? viewport.scene.children.filter((child) => child !== viewport.grid) : [];
    kept.forEach((child) => viewport.scene.remove(child));
    const labels = viewport.labels;
    viewport.labels = labels.sibling();
    const session = this.figures.session(figure);
    const content = new SceneSync({ ...session, scene: viewport.scene, labels: viewport.labels, invalidate() {} });
    viewport.content = content;
    try {
      this.view(figure, environment);
      return viewport.snapshot(size);
    } finally {
      content.dispose();
      viewport.labels.remove();
      viewport.labels = labels;
      viewport.content = before?.content ?? null;
      kept.forEach((child) => viewport.scene.add(child));
      if (before) {
        viewport.setGridVisible(before.grid);
        viewport.rig.restore(before.view);
        if (before.environment) viewport.setEnvironment(before.environment);
      }
      this.busy = false;
    }
  }

  setEnvironment(environment) { this.environment = environment; this.viewport.setEnvironment(environment); }

  /** Colours or light have changed. */
  restyle() { this.style++; this.#viewport?.content?.rebuild(); }
}
