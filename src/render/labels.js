/** Text attached to points in space, drawn as HTML so that it stays sharp at every zoom level. */
import { Vector3 } from 'three';

export class LabelLayer {
  #labels = new Map();

  /** @param {HTMLElement} container @param {(text: string) => Node} format turns text such as "r_u" into nodes */
  constructor(container, format) {
    this.container = container;
    this.format = format;
  }

  /** @param {{point: ArrayLike<number>, text: string, className?: string, color?: string, offset?: [number, number]}} label */
  set(key, { point, text, className = '', color = '', offset = [0, 0] }) {
    let label = this.#labels.get(key);
    if (!label) {
      label = { element: document.createElement('span'), point: new Vector3(), text: null };
      this.container.append(label.element);
      this.#labels.set(key, label);
    }
    if (label.text !== text) {
      label.element.replaceChildren(this.format(text));
      label.text = text;
    }
    label.element.className = `label ${className}`;
    label.element.style.color = color;
    label.point.set(point[0], point[1], point[2]);
    label.offset = offset;
  }

  delete(key) {
    this.#labels.get(key)?.element.remove();
    this.#labels.delete(key);
  }

  place(camera, width, height) {
    for (const { element, point, offset } of this.#labels.values()) {
      projected.copy(point).project(camera);
      const visible = Math.abs(projected.x) < 1.05 && Math.abs(projected.y) < 1.05 && Math.abs(projected.z) < 1;
      element.style.visibility = visible ? '' : 'hidden';
      if (!visible) continue;
      const x = (projected.x * 0.5 + 0.5) * width + offset[0], y = (0.5 - projected.y * 0.5) * height + offset[1];
      element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
    }
  }
}

const projected = new Vector3();
