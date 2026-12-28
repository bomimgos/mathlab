/**
 * The interactive 2D plane: moving and zooming, choosing and dragging, and the points worth reading off.
 *
 * As in the 3D view, nothing is drawn unless something asked for it, and several requests before the next display
 * refresh make one drawing.
 */
import { Emitter } from '../core/emitter.js';
import { paint, projection } from './paint-canvas.js';
import { PLANE_OPTIONS, PlaneScene } from './scene.js';

const NEAR = 9; // pixels within which the pointer is on a line
const CLICK = 5;
const HOME = { x: 0, y: 0, across: 20, stretch: 1 };
const LIMITS = { min: 1e-9, max: 1e12 };

export class PlaneView extends Emitter {
  options = { ...PLANE_OPTIONS };
  selected = null;
  #place = { ...HOME }; // centre, width in units, and how many units up one unit across takes
  #size = { width: 0, height: 0 };
  #pointers = new Map();
  #press = null;
  #hover = null;
  #pinned = []; // points whose coordinates stay shown
  #scheduled = false;
  #look = null;

  /** @param {HTMLElement} container @param {{landmarks: Function, formatPoint: Function}} reading how to find and write points */
  constructor(container, { document, evaluator, landmarks, formatPoint }) {
    super();
    Object.assign(this, { container, document, landmarks, formatPoint });
    this.scene = new PlaneScene({ document, evaluator });
    this.canvas = globalThis.document.createElement('canvas');
    this.canvas.className = 'plane';
    container.append(this.canvas);
    evaluator.on('evaluated', () => { this.#pinned = []; this.#points = null; this.invalidate(); });
    new ResizeObserver(() => this.#resize()).observe(container);
    this.#listen();
    this.#resize();
  }

  invalidate = () => {
    if (this.#scheduled) return;
    this.#scheduled = true;
    requestAnimationFrame(() => { this.#scheduled = false; this.#draw(); });
  };

  /** The part of the plane in view, as math/plot.js wants it. */
  get window() {
    const { x, y, across, stretch } = this.#place, { width, height } = this.#size;
    const up = (across * height * stretch) / (width || 1);
    return { x0: x - across / 2, x1: x + across / 2, y0: y - up / 2, y1: y + up / 2, width, height };
  }

  save() { return { ...this.#place, options: { ...this.options } }; }

  restore(saved) {
    const { x, y, across, stretch = 1, options = {} } = saved ?? {};
    const good = [x, y, across, stretch].every(Number.isFinite) && across > 0 && stretch > 0;
    this.#place = good ? { x, y, across, stretch } : { ...HOME };
    this.options = { ...PLANE_OPTIONS, ...Object.fromEntries(Object.entries(PLANE_OPTIONS).map(([name, start]) => [name, typeof options[name] === typeof start ? options[name] : start])) };
    this.#moved();
  }

  /** Show exactly this range, stretching one axis if need be. */
  setRange({ x0, x1, y0, y1 }) {
    if (!(x1 > x0 && y1 > y0)) throw new Error('Each range has to go from a smaller to a larger number');
    const { width, height } = this.#size;
    this.#place = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, across: x1 - x0, stretch: ((y1 - y0) * width) / ((x1 - x0) * height) };
    this.#moved();
  }

  /** The same scale on both axes, so that circles are round. */
  square() { this.#place.stretch = 1; this.#moved(); }
  get isSquare() { return Math.abs(this.#place.stretch - 1) < 1e-6; }
  home() { this.#place = { ...HOME }; this.#moved(); }

  setOption(name, value) { this.options = { ...this.options, [name]: value }; this.#moved(); }

  setLook(environment) {
    this.#look = environment;
    const { style } = this.container;
    style.setProperty('--sky', environment.top);
    style.setProperty('--floor', environment.bottom);
    this.invalidate();
  }

  select(id) {
    if (this.selected === id) return;
    this.selected = id;
    this.#pinned = [];
    this.#points = null;
    this.invalidate();
  }

  zoom(factor, x = this.#size.width / 2, y = this.#size.height / 2) {
    const { width, height } = this.#size;
    const across = Math.max(LIMITS.min, Math.min(LIMITS.max, this.#place.across * factor));
    const change = (across - this.#place.across) / width;
    // The point under the pointer stays where it is.
    this.#place.x -= (x - width / 2) * change;
    this.#place.y += (y - height / 2) * change * this.#place.stretch;
    this.#place.across = across;
    this.#moved();
  }

  #pan(dx, dy) {
    const unit = this.#place.across / this.#size.width;
    this.#place.x -= dx * unit;
    this.#place.y += dy * unit * this.#place.stretch;
    this.#moved();
  }

  #moved() {
    this.#points = null;
    this.emit('view');
    this.invalidate();
  }

  #resize() {
    const { clientWidth: width, clientHeight: height } = this.container;
    if (!width || !height) return;
    this.#size = { width, height };
    const ratio = Math.min(devicePixelRatio, 3);
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.#points = null;
    this.#draw();
    this.emit('view');
  }

  /** Zeros, turning points and crossings of the selected curve in this window; kept until something changes. */
  #points = null;
  get points() {
    if (this.#points) return this.#points;
    const shown = this.scene.shown();
    const mine = shown.find(({ object }) => object.id === this.selected);
    const others = shown.filter((each) => each !== mine).map(({ value }) => value.curve).filter(Boolean);
    this.#points = mine ? this.landmarks(mine.value, this.window, others) : [];
    return this.#points;
  }

  #draw() {
    const { width, height } = this.#size;
    if (!width || !this.#look) return;
    const context = this.canvas.getContext('2d');
    const ratio = this.canvas.width / width;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    const window = this.window, look = this.#look;
    const items = this.scene.picture(window, look, this.options, this.selected);
    const busy = this.#press?.mode === 'pan' && this.#press.moved;
    const text = look.bright ? '#1c2126' : '#f2f4f7', ground = look.bright ? '#ffffff' : '#17191c';
    const marks = [];
    if (!busy) for (const { x, y } of this.points) marks.push({ type: 'dot', x, y, radius: 4, color: '#8d949d', ring: ground });
    for (const { x, y, color } of this.scene.handles()) if (color) marks.push({ type: 'dot', x, y, radius: 5.5, color, ring: text });
    if (this.#hover?.point) marks.push({ type: 'dot', ...this.#hover.point, radius: 5, color: text, ring: ground });
    paint(context, [...items, ...marks], window, { halo: look.bottom });
    for (const point of [...this.#pinned, ...(this.#hover?.point ? [this.#hover.point] : [])]) this.#tag(context, point, window);
    this.emit('drawn', items);
  }

  /** Coordinates beside a point, on a small plate that keeps inside the window. */
  #tag(context, { x, y }, window) {
    const to = projection(window), text = this.formatPoint([x, y], (window.x1 - window.x0) / window.width);
    context.font = '13px Inter, sans-serif';
    const w = context.measureText(text).width + 14, h = 24;
    const left = Math.max(4, Math.min(window.width - w - 4, to.x(x) + 10)), top = Math.max(4, Math.min(window.height - h - 4, to.y(y) - h - 8));
    context.fillStyle = 'rgb(24 26 29 / 0.92)';
    context.beginPath();
    context.roundRect(left, top, w, h, 5);
    context.fill();
    context.fillStyle = '#f2f4f7';
    context.textAlign = 'left';
    context.textBaseline = 'middle';
    context.fillText(text, left + 7, top + h / 2 + 0.5);
  }

  #at(event) {
    // In a figure the whole view is scaled down, so the box on the screen is smaller than the size it draws at.
    const box = this.canvas.getBoundingClientRect(), scale = this.#size.width / box.width || 1;
    return { x: (event.clientX - box.left) * scale, y: (event.clientY - box.top) * scale };
  }

  #units({ x, y }) {
    const { x0, x1, y0, y1, width, height } = this.window;
    return [x0 + (x / width) * (x1 - x0), y1 - (y / height) * (y1 - y0)];
  }

  /** The nearest thing under the pointer: a handle, a point to read off, a line, or an area. */
  #find(at, reach = NEAR) {
    const to = projection(this.window);
    const distance = ({ x, y }) => Math.hypot(to.x(x) - at.x, to.y(y) - at.y);
    const nearest = (list, limit) => list.map((each) => [distance(each), each]).filter(([d]) => d <= limit).sort((a, b) => a[0] - b[0])[0]?.[1];
    const handle = nearest(this.scene.handles(), reach + 5);
    if (handle) return { handle, id: handle.id };
    const landmark = nearest(this.points, reach);
    if (landmark) return { point: landmark, id: this.selected, landmark: true };
    let best = null;
    const items = this.scene.objects(this.window, this.selected);
    for (const item of items) {
      if (item.type === 'dot') {
        const d = distance(item) - item.radius;
        if (d <= reach && (!best || d < best.d)) best = { d: Math.max(0, d) - 1, id: item.id, point: { x: item.x, y: item.y } };
      } else if (item.type === 'line') {
        for (const line of item.lines) {
          for (let i = 2; i < line.length; i += 2) {
            const ax = to.x(line[i - 2]), ay = to.y(line[i - 1]), bx = to.x(line[i]), by = to.y(line[i + 1]);
            const long = (bx - ax) ** 2 + (by - ay) ** 2;
            const t = long ? Math.max(0, Math.min(1, ((at.x - ax) * (bx - ax) + (at.y - ay) * (by - ay)) / long)) : 0;
            const d = Math.hypot(ax + t * (bx - ax) - at.x, ay + t * (by - ay) - at.y);
            if (d <= reach && (!best || d < best.d)) best = { d, id: item.id, point: { x: line[i - 2] + t * (line[i] - line[i - 2]), y: line[i - 1] + t * (line[i + 1] - line[i - 1]) } };
          }
        }
      }
    }
    if (best) return best;
    const [x, y] = this.#units(at);
    const area = items.findLast((item) => item.type === 'area' && item.areas.some((polygon) => inside(polygon, x, y)));
    return area ? { id: area.id } : null;
  }

  #hoverAt(at) {
    const found = this.#find(at);
    this.canvas.style.cursor = found?.handle ? 'move' : found ? 'pointer' : '';
    this.#hover = found?.point ? { id: found.id, point: found.point } : null;
    this.emit('hover', found?.id ? { id: found.id, point: found.point ?? null } : { id: null, at: this.#units(at) });
    this.invalidate();
  }

  #listen() {
    const { canvas } = this;
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    canvas.addEventListener('pointerdown', (event) => {
      canvas.setPointerCapture(event.pointerId);
      const at = this.#at(event);
      this.#pointers.set(event.pointerId, at);
      if (this.#pointers.size > 1) { this.#press = { mode: 'pinch' }; return; }
      const found = this.#find(at, event.pointerType === 'mouse' ? NEAR : 2 * NEAR);
      // On the chosen curve a drag reads off its points. Anywhere else it moves the plane.
      const mode = found?.handle ? 'drag' : found?.id === this.selected && found?.point && this.selected !== null ? 'trace' : 'pan';
      this.#press = { mode, start: at, moved: false, found, click: event.button === 0 };
      if (mode === 'drag') this.#press.offset = [found.handle.x - this.#units(at)[0], found.handle.y - this.#units(at)[1]];
      this.#hover = mode === 'trace' ? { id: found.id, point: found.point } : null;
      this.invalidate();
    });
    canvas.addEventListener('pointermove', (event) => {
      const at = this.#at(event), before = this.#pointers.get(event.pointerId);
      if (!before) { if (event.pointerType === 'mouse') this.#hoverAt(at); return; }
      if (this.#press.mode === 'pinch') this.#pinch(event.pointerId, before, at);
      this.#pointers.set(event.pointerId, at);
      const press = this.#press;
      if (press.mode === 'pinch' || (!press.moved && Math.hypot(at.x - press.start.x, at.y - press.start.y) < CLICK)) return;
      const from = press.moved ? before : press.start;
      press.moved = true;
      if (press.mode === 'pan') this.#pan(at.x - from.x, at.y - from.y);
      else if (press.mode === 'trace') this.#trace(at);
      else this.#dragTo(at);
    });
    const release = (event) => {
      if (!this.#pointers.delete(event.pointerId)) return;
      const press = this.#press;
      if (this.#pointers.size) return;
      this.#press = null;
      if (press.mode === 'drag') this.emit('dragend');
      if (event.type === 'pointerup' && press.click && !press.moved) {
        if (press.found?.landmark) this.#pin(press.found.point);
        else this.emit('select', press.found?.id ?? null);
      }
      if (press.mode === 'trace') this.#hover = null;
      this.invalidate();
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('pointerleave', () => { this.#hover = null; this.emit('hover', null); this.invalidate(); });
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      const { x, y } = this.#at(event);
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
      const amount = Math.max(-240, Math.min(240, event.deltaY * unit));
      this.zoom(Math.exp(amount * (event.ctrlKey ? 0.008 : 0.0014)), x, y);
    }, { passive: false });
  }

  #pin(point) {
    const known = this.#pinned.findIndex(({ x, y }) => x === point.x && y === point.y);
    if (known >= 0) this.#pinned.splice(known, 1); else this.#pinned.push(point);
  }

  #dragTo(at) {
    const press = this.#press;
    // Every edit makes new handles. Take the one that stands in the same place in the list.
    const now = this.scene.handles().filter(({ id }) => id === press.found.id);
    press.index ??= Math.max(0, now.findIndex(({ x, y }) => x === press.found.handle.x && y === press.found.handle.y));
    const handle = now[press.index];
    if (!handle) return;
    const [x, y] = this.#units(at);
    const { x0, x1, width } = this.window;
    this.emit('drag', { id: handle.id, edits: handle.move([x + press.offset[0], y + press.offset[1]], (x1 - x0) / width) });
  }

  #trace(at) {
    const found = this.#find(at, 60);
    if (found?.id === this.selected && found.point) { this.#hover = { id: found.id, point: found.point }; this.emit('hover', { id: found.id, point: found.point }); }
    this.invalidate();
  }

  #pinch(id, before, at) {
    const other = [...this.#pointers].find(([key]) => key !== id)?.[1];
    if (!other) return;
    const spread = (point) => Math.max(20, Math.hypot(point.x - other.x, point.y - other.y));
    this.#pan((at.x - before.x) / 2, (at.y - before.y) / 2);
    this.zoom(spread(before) / spread(at), (at.x + other.x) / 2, (at.y + other.y) / 2);
  }
}

/** Count how often a ray from the point crosses the outline: an odd number means inside. */
function inside(polygon, x, y) {
  let odd = false;
  for (let i = 0, j = polygon.length - 2; i < polygon.length; j = i, i += 2) {
    const ay = polygon[i + 1], by = polygon[j + 1];
    if (ay > y !== by > y && x < ((polygon[j] - polygon[i]) * (y - ay)) / (by - ay) + polygon[i]) odd = !odd;
  }
  return odd;
}
