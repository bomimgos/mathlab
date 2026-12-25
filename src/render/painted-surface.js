/** A surface coloured by a signed number at each point: grey for 0, orange for positive, blue for negative. */
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh } from 'three';
import { roughBounds } from './bounds.js';
import { paintSigned } from './colors.js';
import { styleSurface, surfaceMaterial } from './surface-view.js';

export class PaintedSurface extends Mesh {
  constructor() {
    super(new BufferGeometry(), surfaceMaterial());
    this.material.uniforms.usePaint.value = 1;
    this.material.polygonOffset = false; // in front of the surface it covers, which is pushed back
    this.frustumCulled = false;
  }

  /**
   * @param {{positions, normals, parameters, indices}} mesh from `tessellate`
   * @param {{u: [number, number], v: [number, number]}} domain
   * @param {ArrayLike<number>} values one per point
   * @param {number} strong the size that gets the full colour; a negative one swaps the two hues
   */
  paint({ positions, normals, parameters, indices }, { u, v }, values, strong) {
    const { geometry } = this;
    const arrays = { position: [positions, 3], normal: [normals, 3], uv: [parameters, 2], paint: [paintSigned(values, strong), 3] };
    if (geometry.index?.array === indices && geometry.attributes.position.array.length === positions.length) {
      for (const [name, [array]] of Object.entries(arrays)) {
        geometry.attributes[name].array = array;
        geometry.attributes[name].needsUpdate = true;
      }
    } else {
      geometry.dispose();
      for (const [name, [array, size]] of Object.entries(arrays)) geometry.setAttribute(name, new BufferAttribute(array, size).setUsage(DynamicDrawUsage));
      geometry.setIndex(new BufferAttribute(indices, 1));
    }
    geometry.boundingBox = null;
    geometry.boundingSphere = roughBounds(positions);
    this.material.uniforms.low.value.set(u[0], v[0]);
    this.material.uniforms.span.value.set(u[1] - u[0], v[1] - v[0]);
  }

  style(opacity, selected) { styleSurface(this.material, { opacity, lines: true }, selected); }

  /** It lies exactly on another surface, so it counts as slightly nearer. */
  hit(raycaster) {
    const [hit] = raycaster.intersectObject(this, false);
    return hit ? { distance: hit.distance * (1 - 1e-6) - 1e-9, point: hit.point.toArray() } : null;
  }

  /** The middle of its upper end, for a caption. */
  top() {
    const { center, radius } = this.geometry.boundingSphere;
    let z = -Infinity;
    const { array } = this.geometry.attributes.position;
    for (let i = 2; i < array.length; i += 3) if (array[i] > z) z = array[i];
    return [center.x, center.y, Number.isFinite(z) ? z : center.z + radius];
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
