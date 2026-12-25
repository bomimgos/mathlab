/** Markers that keep a constant size on screen, so they stay readable at every zoom level. */
import { CanvasTexture, ConeGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from 'three';

// Built once and shared. Unit shapes along +y with their base at the origin.
const shaftShape = new CylinderGeometry(1, 1, 1, 12).translate(0, 0.5, 0);
const headShape = new ConeGeometry(1, 1, 20).translate(0, 0.5, 0);
const ballShape = new SphereGeometry(1, 24, 16);
const Y = new Vector3(0, 1, 0);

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
