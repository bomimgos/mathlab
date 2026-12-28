/**
 * The graphs of a text. Each one is a copy of what the 2D, 3D or Nodes tab showed when it was put in, with its own view and
 * settings, so that later work in those tabs does not change a page that is already written.
 */
import { Emitter } from '../core/emitter.js';
import { MathDocument } from '../core/document.js';
import { Evaluator } from '../core/evaluator.js';
import { PRINT } from '../core/looks.js';
import { checkObjects } from '../core/storage.js';
import { checkGraph, graphOf } from '../nodes/storage.js';
import { graphToTikz } from '../nodes/tikz.js';
import { toPdf } from '../plane/paint-pdf.js';
import { PLANE_OPTIONS, PlaneScene } from '../plane/scene.js';

/** The size a graph is drawn at, in units of which letters are 12 high. LaTeX scales it to the width asked for. */
export const WIDTH = { plane: 400, space: 440 };
const SHARPNESS = 3.5; // pixels to a unit of a 3D picture
const MAX = 200;

export const LOOKS = [['print', PRINT.name], ['screen', 'As in the app']];

/**
 * @typedef {{name: string, kind: 'plane' | 'space' | 'nodes', objects?: object[], graph?: object, view?: object, shape?: number, look?: string, grid?: boolean, caption: string}} Figure
 *   `nodes` has a `graph` and no objects, view or look, `shape` is height divided by width, and `caption` the one that the app wrote
 */

/** Emits 'change' with the name of a figure, or null for a change of the list. */
export class Figures extends Emitter {
  #list = new Map();
  #made = new Map(); // name -> { key, file }
  /** Names that other files beside the text have already. */
  taken = new Set();

  /** @param {{registry: object, painter: () => object, environment: () => object}} parts `painter` draws 3D scenes */
  constructor({ registry, painter, environment }) {
    super();
    Object.assign(this, { registry, painter, environment });
  }

  get(name) { return this.#list.get(name) ?? null; }
  all() { return [...this.#list.values()]; }

  /** @param {Omit<Figure, 'name'>} figure @returns {string} the name it got */
  add(figure, stem = 'graph') {
    let number = 1;
    while (this.#list.has(`${stem}-${number}`) || this.taken.has(`${stem}-${number}`)) number++;
    const name = `${stem}-${number}`;
    this.#list.set(name, { look: 'print', shape: 0.75, ...figure, name });
    this.emit('change', null);
    return name;
  }

  set(name, patch) {
    const figure = this.#list.get(name);
    if (!figure) return;
    this.#list.set(name, { ...figure, ...patch });
    this.emit('change', name);
  }

  remove(name) {
    if (this.#list.delete(name)) { this.#made.delete(name); this.emit('change', null); }
  }

  look(figure) { return figure.look === 'print' ? PRINT : this.environment(); }

  /** The objects of a figure with everything computed. `attach` may listen to them before they are loaded. */
  session(figure, attach) {
    const document = new MathDocument(this.registry);
    const evaluator = new Evaluator(document);
    attach?.({ document, evaluator });
    document.load(figure.objects);
    document.clearHistory();
    return { document, evaluator };
  }

  /** The file that LaTeX includes: [name, bytes]. Kept until something about the figure changes. */
  async file(name) {
    const figure = this.get(name);
    if (figure.kind === 'nodes') return [`${name}.tex`, `${graphToTikz(graphOf(figure.graph), { scale: 1 })}%\n`]; // TeX draws these itself
    const environment = this.look(figure);
    const key = JSON.stringify([{ ...figure, caption: null }, environment.id, figure.kind === 'space' && this.painter().style]);
    const known = this.#made.get(name);
    if (known?.key === key) return known.file;
    const file = figure.kind === 'space' ? [`${name}.png`, await this.#space(figure, environment)] : [`${name}.pdf`, this.#plane(figure, environment)];
    this.#made.set(name, { key, file });
    return file;
  }

  /** The part of the plane that a figure shows. */
  static window({ view, shape }, width = WIDTH.plane) {
    const { x = 0, y = 0, across = 20, stretch = 1 } = view ?? {};
    const height = width * shape, up = across * shape * stretch;
    return { x0: x - across / 2, x1: x + across / 2, y0: y - up / 2, y1: y + up / 2, width, height };
  }

  #plane(figure, environment) {
    const window = Figures.window(figure), { x0, x1, y0, y1 } = window;
    const items = new PlaneScene(this.session(figure)).picture(window, environment, { ...PLANE_OPTIONS, ...figure.view?.options });
    const ground = { type: 'area', areas: [Float64Array.of(x0, y0, x1, y0, x1, y1, x0, y1)], color: environment.bottom, alpha: 1 };
    return toPdf(environment.print ? items : [ground, ...items], window);
  }

  async #space(figure, environment) {
    const canvas = this.painter().paint(figure, environment, { width: WIDTH.space, height: Math.round(WIDTH.space * figure.shape), ratio: SHARPNESS });
    const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/png'); });
    return new Uint8Array(await blob.arrayBuffer());
  }

  save() { return this.all(); }

  /** Everything from a file is checked. A graph that cannot be read is left out, and its name is returned. */
  open(saved) {
    this.#list.clear();
    this.#made.clear();
    const lost = [];
    for (const figure of (Array.isArray(saved) ? saved : []).slice(0, MAX)) {
      try {
        if (!/^[a-z]+-\d{1,6}$/.test(figure.name) || !['plane', 'space', 'nodes'].includes(figure.kind)) throw new Error('unknown kind of graph');
        const caption = typeof figure.caption === 'string' ? figure.caption.slice(0, 1000) : 'Caption';
        if (figure.kind === 'nodes') { this.#list.set(figure.name, { name: figure.name, kind: 'nodes', graph: checkGraph(figure.graph), caption }); continue; }
        const objects = checkObjects(figure, this.registry);
        this.#list.set(figure.name, {
          name: figure.name, kind: figure.kind, objects, view: figure.view && typeof figure.view === 'object' ? figure.view : null,
          shape: Number.isFinite(figure.shape) ? Math.max(0.2, Math.min(2, figure.shape)) : 0.75,
          look: LOOKS.some(([id]) => id === figure.look) ? figure.look : 'print', grid: figure.grid !== false,
          caption,
        });
      } catch { lost.push(String(figure?.name ?? '?').slice(0, 40)); }
    }
    this.emit('change', null);
    return lost;
  }
}
