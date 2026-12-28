/**
 * The 3D viewport: renderer, draw-on-demand loop and pointer input.
 *
 * Nothing is drawn unless something asked for it through invalidate(). Several requests before the next
 * display refresh result in one drawing, and an idle app uses no GPU time.
 */
import { Box3, Raycaster, Scene, Sphere, Vector2, WebGLRenderer } from 'three';
import { Emitter } from '../core/emitter.js';
import { ENVIRONMENTS } from '../core/looks.js';
import { CameraRig } from './camera-rig.js';
import { Grid } from './grid.js';
import { inkFor } from './ink.js';
import { LabelLayer } from './labels.js';

const CLICK_TOLERANCE = 5; // pixels a press may move and still count as a click

export class Viewport extends Emitter {
  rig = new CameraRig();
  scene = new Scene();
  #raycaster = new Raycaster();
  #pointers = new Map();
  #press = null;
  #hoverAt = null;
  #scheduled = false;
  #lastTime = 0;
  #size = { width: 1, height: 1 };
  #environment = null;

  /** @param {HTMLElement} container @param {(text: string) => Node} formatLabel */
  constructor(container, formatLabel) {
    super();
    this.container = container;
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0, 0); // the background is a CSS gradient behind the canvas
    this.canvas = this.renderer.domElement;
    const overlay = document.createElement('div');
    overlay.className = 'labels';
    overlay.ariaHidden = 'true';
    container.append(this.canvas, overlay);
    this.labels = new LabelLayer(overlay, formatLabel);
    this.grid = new Grid();
    this.scene.add(this.grid);
    this.setEnvironment(ENVIRONMENTS[0]);
    this.content = null; // SceneSync, attached by main.js

    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    this.rig.instant = motion.matches;
    motion.addEventListener('change', () => { this.rig.instant = motion.matches; });

    new ResizeObserver(() => this.#resize()).observe(container);
    this.canvas.addEventListener('webglcontextrestored', () => this.invalidate());
    this.#listen();
    this.#resize();
  }

  get drawInfo() { return { triangles: this.renderer.info.render.triangles }; }

  invalidate = () => {
    if (this.#scheduled) return;
    this.#scheduled = true;
    requestAnimationFrame(this.#tick);
  };

  /** @param {object} environment an entry of core/looks.js */
  setEnvironment(environment) {
    const { style, classList } = this.container;
    style.setProperty('--sky', environment.top);
    style.setProperty('--floor', environment.bottom);
    classList.toggle('bright', environment.bright);
    classList.toggle('print', environment.print === true);
    this.#environment = environment;
    this.grid.look(environment);
    this.invalidate();
  }

  setGridVisible(visible) {
    this.grid.visible = visible;
    this.invalidate();
  }

  /** Fit the given object, or everything, in view. */
  frame(id = null) {
    const box = new Box3();
    const include = (object3D) => { if (object3D?.visible) box.expandByObject(object3D); };
    if (id !== null) include(this.content.view(id)?.object3D);
    if (box.isEmpty()) for (const child of this.scene.children) if (child !== this.grid) include(child);
    if (box.isEmpty()) this.rig.home();
    else {
      const sphere = box.getBoundingSphere(new Sphere());
      this.rig.frame(sphere.center, sphere.radius);
    }
    this.invalidate();
  }

  /** Paint the view at any size, with its background and labels. `ratio` is how many pixels one unit of the size gets. */
  snapshot({ width, height, ratio }) {
    this.#size = { width, height };
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.rig.resize(width, height);
    this.rig.update(Infinity);
    this.#draw();
    const canvas = document.createElement('canvas');
    canvas.width = this.canvas.width;
    canvas.height = this.canvas.height;
    const context = canvas.getContext('2d');
    context.scale(ratio, ratio);
    const ground = context.createLinearGradient(0, 0, 0, height);
    ground.addColorStop(0, this.#environment.top);
    ground.addColorStop(1, this.#environment.bottom);
    context.fillStyle = ground;
    context.fillRect(0, 0, width, height);
    context.drawImage(this.canvas, 0, 0, width, height); // before the browser clears what WebGL drew
    this.labels.paint(context, this.rig.camera, width, height, this.#environment);
    this.#resize();
    return canvas;
  }

  #resize() {
    const { clientWidth: width, clientHeight: height } = this.container;
    if (!width || !height) return;
    this.#size = { width, height };
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.rig.resize(width, height);
    // Draw at once: resizing clears the canvas, and waiting for the next frame would flash.
    this.#draw();
  }

  #tick = (time) => {
    this.#scheduled = false;
    // After an idle spell the previous time is stale, so start with one normal frame.
    const seconds = this.#lastTime && time - this.#lastTime < 100 ? (time - this.#lastTime) / 1000 : 1 / 60;
    const moving = this.rig.update(seconds);
    this.#lastTime = moving ? time : 0;
    this.#hover();
    this.#draw();
    if (moving) this.invalidate();
  };

  #draw() {
    const pixelSize = (point) => this.rig.pixelSize(point);
    inkFor(this.#environment.bright); // shared by all viewports, so each says it before it draws
    if (this.grid.visible) this.grid.frame(this.rig);
    this.content?.frame(pixelSize);
    this.renderer.render(this.scene, this.rig.camera);
    this.labels.place(this.rig.camera, this.#size.width, this.#size.height);
    this.emit('drawn', this.rig);
  }

  #aim({ x, y }) {
    pointer.set((x / this.#size.width) * 2 - 1, 1 - (y / this.#size.height) * 2);
    this.#raycaster.setFromCamera(pointer, this.rig.camera);
    return this.#raycaster;
  }

  #position(event) {
    const box = this.canvas.getBoundingClientRect(), scale = this.#size.width / box.width || 1; // see PlaneView
    return { x: (event.clientX - box.left) * scale, y: (event.clientY - box.top) * scale };
  }

  /** Runs at most once per drawn frame, however fast the pointer reports movement. */
  #hover() {
    if (!this.#hoverAt || !this.content) return;
    const at = this.#hoverAt;
    this.#hoverAt = null;
    if (this.#press?.mode === 'drag') {
      const patch = this.#press.view.drag(this.#aim(at));
      if (patch) this.emit('drag', { id: this.#press.id, patch });
      return;
    }
    if (this.#pointers.size) return;
    const found = this.content.pick(this.#aim(at));
    const view = found && this.content.view(found.id);
    this.canvas.style.cursor = !found ? '' : view.draggable?.() ? 'move' : 'pointer';
    this.emit('hover', found);
  }

  #listen() {
    const { canvas } = this;
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());

    canvas.addEventListener('pointerdown', (event) => {
      canvas.setPointerCapture(event.pointerId);
      const at = this.#position(event);
      this.#pointers.set(event.pointerId, at);
      if (this.#pointers.size > 1) { // a second finger turns the gesture into pan and zoom
        this.#endDrag();
        this.#press = { mode: 'pinch' };
        return;
      }
      const pan = event.button !== 0 || event.shiftKey;
      this.#press = { mode: pan ? 'pan' : 'orbit', start: at, moved: false, click: event.button === 0 };
      if (pan) return;
      const found = this.content?.pick(this.#aim(at));
      const view = found && this.content.view(found.id);
      if (view?.drag && view.draggable()) Object.assign(this.#press, { mode: 'drag', id: found.id, view });
    });

    canvas.addEventListener('pointermove', (event) => {
      const at = this.#position(event);
      const before = this.#pointers.get(event.pointerId);
      if (!before) {
        if (event.pointerType === 'mouse') { this.#hoverAt = at; this.invalidate(); }
        return;
      }
      const press = this.#press;
      if (press.mode === 'pinch') this.#pinch(event.pointerId, before, at);
      this.#pointers.set(event.pointerId, at);
      if (press.mode === 'pinch') return;
      if (!press.moved && Math.hypot(at.x - press.start.x, at.y - press.start.y) < CLICK_TOLERANCE) return;
      const origin = press.moved ? before : press.start;
      press.moved = true;
      if (press.mode === 'drag') this.#hoverAt = at;
      else this.rig[press.mode](at.x - origin.x, at.y - origin.y);
      this.invalidate();
    });

    const release = (event) => {
      if (!this.#pointers.delete(event.pointerId)) return;
      const press = this.#press;
      if (this.#pointers.size) return; // wait until every finger is lifted
      if (event.type === 'pointerup' && press.click && !press.moved) {
        this.emit('click', this.content?.pick(this.#aim(this.#position(event))) ?? null);
      }
      this.#hover(); // apply the last movement before the drag ends
      this.#endDrag();
      this.#press = null;
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('pointerleave', () => { this.#hoverAt = null; this.emit('hover', null); });

    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      const { x, y } = this.#position(event);
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1; // lines, pages, pixels
      const amount = Math.max(-240, Math.min(240, event.deltaY * unit));
      this.rig.zoom(Math.exp(amount * (event.ctrlKey ? 0.008 : 0.0014)), x, y);
      this.invalidate();
    }, { passive: false });
  }

  #endDrag() { if (this.#press?.mode === 'drag') this.emit('dragend', { id: this.#press.id }); }

  #pinch(id, before, at) {
    const other = [...this.#pointers].find(([key]) => key !== id)?.[1];
    if (!other) return;
    const spread = (point) => Math.max(20, Math.hypot(point.x - other.x, point.y - other.y));
    this.rig.pan((at.x - before.x) / 2, (at.y - before.y) / 2);
    this.rig.zoom(spread(before) / spread(at), (at.x + other.x) / 2, (at.y + other.y) / 2);
    this.invalidate();
  }
}

const pointer = new Vector2();
