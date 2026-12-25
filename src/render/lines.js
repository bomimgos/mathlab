/** Straight pieces one pixel wide, redrawn whenever their points change. */
import { BufferAttribute, BufferGeometry, LineBasicMaterial, LineSegments } from 'three';

export class Lines extends LineSegments {
  constructor(options) {
    super(new BufferGeometry(), new LineBasicMaterial(options));
    this.frustumCulled = false;
  }

  /** @param {number[][]} points two for each piece @param {number[][]} [colors] one for each point */
  set(points, colors) {
    this.geometry.dispose();
    this.geometry.setAttribute('position', new BufferAttribute(new Float32Array(points.flat()), 3));
    if (colors) this.geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors.flat()), 3));
    this.geometry.boundingBox = this.geometry.boundingSphere = null;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
