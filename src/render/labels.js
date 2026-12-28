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

  /** A second, separate layer in the same place, for drawing something else for a moment. */
  sibling() {
    const container = this.container.cloneNode(false);
    this.container.after(container);
    return new LabelLayer(container, this.format);
  }

  remove() { this.container.remove(); }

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

  /** The same labels on a canvas, for pictures that leave the page. */
  paint(context, camera, width, height, { bright, print }) {
    for (const { element, point, offset } of this.#labels.values()) {
      projected.copy(point).project(camera);
      if (Math.abs(projected.x) > 1.05 || Math.abs(projected.y) > 1.05 || Math.abs(projected.z) > 1) continue;
      const large = element.classList.contains('vector');
      const parts = [...element.childNodes].map((node) => ({ text: node.textContent, low: node.nodeName === 'SUB' })).filter(({ text }) => text);
      const font = (low) => `${(large ? 16 : 12) * (low ? 0.75 : 1)}px Inter, sans-serif`;
      const widths = parts.map(({ text, low }) => { context.font = font(low); return context.measureText(text).width; });
      const total = widths.reduce((sum, each) => sum + each, 0);
      let x = (projected.x * 0.5 + 0.5) * width + offset[0] - total / 2;
      const y = (0.5 - projected.y * 0.5) * height + offset[1];
      if ((bright && !print) || element.classList.contains('legend')) {
        context.fillStyle = print ? 'rgb(255 255 255 / 0.8)' : 'rgb(24 26 29 / 0.8)';
        context.beginPath();
        context.roundRect(x - 6, y - 11, total + 12, 22, 5);
        context.fill();
      }
      const color = element.style.color || '#b4bbc4';
      context.textBaseline = 'middle';
      parts.forEach(({ text, low }, i) => {
        context.font = font(low);
        context.fillStyle = print ? darker(color) : color;
        context.fillText(text, x, y + (low ? 4 : 0.5));
        x += widths[i];
      });
    }
  }
}

/** Colours of labels are made for a dark ground. On white paper half their light is enough; CSS does the same. */
function darker(color) {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1];
  const channels = hex ? [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) : (color.match(/[\d.]+/g) ?? [180, 187, 196]).slice(0, 3).map(Number);
  return `rgb(${channels.map((each) => Math.round(each * 0.5)).join(' ')})`;
}

const projected = new Vector3();
