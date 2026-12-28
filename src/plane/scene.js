/** The picture of a document's 2D objects in a window: the same for the screen and for a figure in LaTeX. */
import { axes } from './axes.js';

/** How the plane is shown. It belongs to the document's file and not to its history, like the 3D camera. */
export const PLANE_OPTIONS = Object.freeze({ grid: 'lines', axes: true, numbers: true, inPi: false, nameX: 'x', nameY: 'y' });

export class PlaneScene {
  #drawn = new Map(); // id -> { key parts, items }

  constructor({ document, evaluator }) { Object.assign(this, { document, evaluator, last: new Map() }); }

  /** Visible objects with a value, or with their last good one while a line is half typed. */
  shown() {
    const list = [];
    for (const object of this.document.all()) {
      const definition = this.document.registry.get(object.type);
      if (!definition.picture) continue;
      const result = this.evaluator.result(object.id);
      if (result?.value) this.last.set(object.id, { value: result.value, line: object.props.line });
      const lost = Object.entries(definition.props).some(([prop, spec]) => spec.kind === 'ref' && !spec.optional && !this.document.has(object.props[prop]));
      const blank = object.props.line !== undefined && !object.props.line.trim();
      const value = result?.value ?? (lost || blank ? null : this.last.get(object.id)?.value);
      if (object.visible && value) list.push({ object, value, definition, stale: !result?.value });
    }
    return list;
  }

  objects(window, selected = null) {
    const key = [window.x0, window.x1, window.y0, window.y1, window.width, window.height].join();
    const seen = new Set();
    const items = this.shown().flatMap(({ object, value, definition, stale }) => {
      seen.add(object.id);
      const known = this.#drawn.get(object.id);
      const chosen = object.id === selected;
      if (known && known.object === object && known.value === value && known.key === key && known.chosen === chosen) return known.items;
      const made = definition.picture({ object, value, window, selected: chosen }).map((item) => ({ ...item, id: object.id, ...(stale && { alpha: (item.alpha ?? 1) * 0.4 }) }));
      this.#drawn.set(object.id, { object, value, key, chosen, items: made });
      return made;
    });
    for (const id of this.#drawn.keys()) if (!seen.has(id)) this.#drawn.delete(id);
    // Shading goes under every line, or a later region would dim the curves before it.
    return [...items.filter(({ type }) => type === 'area'), ...items.filter(({ type }) => type === 'line'), ...items.filter(({ type }) => type === 'dot' || type === 'text')];
  }

  picture(window, look, options = PLANE_OPTIONS, selected = null) {
    const { below, above } = axes(window, look, { ...options, names: [options.nameX, options.nameY] });
    return [...below, ...above.filter(({ halo }) => halo && options.numbers), ...this.objects(window, selected)];
  }

  handles() {
    return this.shown().flatMap(({ object, value, definition, stale }) =>
      (definition.handles && !stale ? definition.handles({ object, value, document: this.document }).map((handle) => ({ ...handle, id: object.id })) : []));
  }
}
