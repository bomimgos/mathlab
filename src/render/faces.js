/** Flat polygons, each in one colour. */
import { BufferAttribute, BufferGeometry, Color, Mesh } from 'three';
import { cross, length, scale, sub } from '../math/vec3.js';
import { roughBounds } from './bounds.js';
import { hue } from './colors.js';
import { styleSurface, surfaceMaterial } from './surface-view.js';

const BY_SIDES = { 3: '#6aa9ff', 4: '#f19c00', 5: '#08ca93', 6: '#aa97ff' };
/** Triangles, squares and so on keep their colour everywhere in the app. */
export const sideColor = (sides) => new Color(BY_SIDES[sides] ?? hue(sides + 1));

/** Flat faces: every face has its own copies of its corners, all with the normal of the face. */
export class Faces extends Mesh {
  constructor() {
    super(new BufferGeometry(), surfaceMaterial());
    this.material.uniforms.usePaint.value = 1;
    this.frustumCulled = false;
  }

  /** @param {number[][][]} faces corner positions @param {Color[]} colors one per face */
  set(faces, colors) {
    const count = faces.reduce((sum, face) => sum + 3 * (face.length - 2), 0);
    const position = new Float32Array(3 * count), normal = new Float32Array(3 * count), paint = new Float32Array(3 * count);
    let at = 0;
    faces.forEach((face, f) => {
      const n = face.slice(2).reduce((sum, p, i) => sum.map((x, axis) => x + cross(sub(face[i + 1], face[0]), sub(p, face[0]))[axis]), [0, 0, 0]);
      const unit = scale(n, 1 / length(n)), color = colors[f].toArray();
      for (let i = 1; i + 1 < face.length; i++) for (const corner of [face[0], face[i], face[i + 1]]) {
        position.set(corner, at); normal.set(unit, at); paint.set(color, at);
        at += 3;
      }
    });
    this.geometry.dispose();
    for (const [name, array] of Object.entries({ position, normal, paint })) this.geometry.setAttribute(name, new BufferAttribute(array, 3));
    this.geometry.boundingBox = null;
    this.geometry.boundingSphere = roughBounds(position);
  }

  style(opacity, selected) { styleSurface(this.material, { opacity, lines: false }, selected); }

  hit(raycaster) {
    const [hit] = raycaster.intersectObject(this, false);
    return hit ? { distance: hit.distance, point: hit.point.toArray() } : null;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
