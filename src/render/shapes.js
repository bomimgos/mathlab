/** Markers that keep a constant size on screen, so they stay readable at every zoom level. */
import { CanvasTexture, ConeGeometry, CylinderGeometry, Group, InstancedBufferAttribute, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial, SphereGeometry, Sprite, SpriteMaterial, Quaternion, SRGBColorSpace, Vector2, Vector3 } from 'three';

// Built once and shared. Unit shapes along +y with their base at the origin.
const shaftShape = new CylinderGeometry(1, 1, 1, 12).translate(0, 0.5, 0);
const headShape = new ConeGeometry(1, 1, 20).translate(0, 0.5, 0);
const ballShape = new SphereGeometry(1, 24, 16);
// A whole arrow of length 1, turned from its outline so that thousands of them are one draw call.
const arrowShape = new LatheGeometry([[0, 0], [0.03, 0], [0.03, 0.66], [0.1, 0.66], [0, 1]].map(([r, y]) => new Vector2(r, y)), 10);
const Y = new Vector3(0, 1, 0);
const THIN = 1e-6; // stands for 0, which would make a matrix that cannot be inverted

export class Arrow extends Group {
  #length = 0;
  #direction = new Vector3();

  constructor(color) {
    super();
    this.material = new MeshBasicMaterial({ color });
    this.shaft = new Mesh(shaftShape, this.material);
    this.head = new Mesh(headShape, this.material);
    this.add(this.shaft, this.head);
  }

  /** Point from `start` along `vector`. The length is drawn true to scale. */
  set(start, vector) {
    this.position.fromArray(start);
    this.#direction.fromArray(vector);
    this.#length = this.#direction.length();
    this.visible = this.#length > 0 && Number.isFinite(this.#length);
    this.shaft.scale.set(THIN, this.#length || THIN, THIN); // true extent until frame() sets the thickness
    this.head.scale.setScalar(THIN);
    if (this.visible) this.quaternion.setFromUnitVectors(Y, this.#direction.divideScalar(this.#length));
  }

  /** Adjust thickness for the current view. A short arrow is mostly head. */
  frame(pixelSize) {
    const pixel = pixelSize(this.position);
    const head = Math.min(14 * pixel, this.#length * 0.6);
    this.head.scale.set(head * 0.36, head, head * 0.36);
    this.head.position.y = this.#length - head;
    this.shaft.scale.set(1.3 * pixel, this.#length - head, 1.3 * pixel);
  }

  dispose() { this.material.dispose(); }
}

export class Dot extends Mesh {
  constructor(color, pixels) {
    super(ballShape, new MeshBasicMaterial({ color }));
    this.pixels = pixels;
    this.scale.setScalar(THIN);
  }

  frame(pixelSize) { this.scale.setScalar(this.pixels * pixelSize(this.position)); }
  dispose() { this.material.dispose(); }
}

/** A short text that surfaces can hide, unlike the HTML labels, which always lie on top. */
export class TextSprite extends Sprite {
  /** @param {[number, number]} offset from the point to the text's centre, in pixels, y down */
  constructor(text, { font, color, offset }) {
    const ratio = Math.min(devicePixelRatio, 2);
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    context.font = font;
    const width = Math.ceil(context.measureText(text).width) + 6;
    const height = 24;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    context.scale(ratio, ratio);
    context.font = font;
    context.fillStyle = color;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, width / 2, height / 2);
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    super(new SpriteMaterial({ map, transparent: true, depthWrite: false }));
    this.size = [width, height];
    // The sprite's centre is the fraction of its box that sits on the anchor point.
    this.center.set(0.5 - offset[0] / width, 0.5 + offset[1] / height);
  }

  frame(pixelSize) {
    const pixel = pixelSize(this.position);
    this.scale.set(this.size[0] * pixel, this.size[1] * pixel, 1);
  }

  dispose() {
    this.material.map.dispose();
    this.material.dispose();
  }
}

/** Many arrows drawn together. */
export class ArrowSet extends Group {
  #arrows = [];
  #mesh = null;

  /** @param {{pixels?: number}} [options] with `pixels`, only a head of that length on screen is drawn */
  constructor({ pixels = null } = {}) {
    super();
    this.pixels = pixels;
    this.material = new MeshBasicMaterial();
  }

  /** @param {{point: number[], vector: number[], color: number[]}[]} arrows vectors are drawn true to scale from their point */
  set(arrows) {
    this.#arrows = arrows;
    if (!this.#mesh || this.#mesh.instanceMatrix.count < arrows.length) {
      this.#mesh?.dispose();
      this.clear();
      this.#mesh = new InstancedMesh(this.pixels ? headShape : arrowShape, this.material, Math.max(16, arrows.length));
      this.#mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(3 * this.#mesh.instanceMatrix.count), 3);
      this.#mesh.frustumCulled = false;
      this.add(this.#mesh);
    }
    arrows.forEach(({ color }, i) => this.#mesh.instanceColor.array.set(color, 3 * i));
    this.#mesh.instanceColor.needsUpdate = true;
    this.#mesh.count = arrows.length;
    this.#place(() => 0); // screen-sized heads get their size in frame()
  }

  #place(pixelSize) {
    this.#arrows.forEach(({ point, vector }, i) => {
      direction.fromArray(vector);
      const length = direction.length();
      position.fromArray(point);
      turn.setFromUnitVectors(Y, length > 0 ? direction.divideScalar(length) : Y);
      if (this.pixels) {
        const size = length > 0 ? this.pixels * pixelSize(position) : 0;
        position.addScaledVector(direction, -size / 2);
        stretch.set(size * 0.36, size, size * 0.36);
      } else stretch.setScalar(length);
      this.#mesh.setMatrixAt(i, matrix.compose(position, turn, stretch));
    });
    this.#mesh.instanceMatrix.needsUpdate = true;
    this.#mesh.boundingBox = this.#mesh.boundingSphere = null;
  }

  frame(pixelSize) { if (this.pixels && this.#mesh) this.#place(pixelSize); }

  dispose() {
    this.#mesh?.dispose();
    this.material.dispose();
  }
}

const direction = new Vector3(), position = new Vector3(), stretch = new Vector3(), turn = new Quaternion(), matrix = new Matrix4();
