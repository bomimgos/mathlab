/** Draws a level surface of a scalar field. */
import { BufferAttribute, BufferGeometry, Mesh } from 'three';
import { levelSurface } from '../../math/level.js';
import { roughBounds } from '../../render/bounds.js';
import { measureRise, styleSurface, surfaceMaterial } from '../../render/surface-view.js';

export function createLevelView() {
  const geometry = new BufferGeometry();
  const material = surfaceMaterial();
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  let shown = {};

  return {
    object3D: mesh,

    update({ object: { props }, value, selected }) {
      const { reach, cells } = props;
      if (value !== shown.value || reach !== shown.reach || cells !== shown.cells) {
        shown = { value, reach, cells };
        const { positions, normals, indices } = levelSurface(value.field, value.level, reach, cells);
        geometry.dispose();
        geometry.setAttribute('position', new BufferAttribute(positions, 3));
        geometry.setAttribute('normal', new BufferAttribute(normals, 3));
        geometry.setIndex(new BufferAttribute(indices, 1));
        geometry.boundingBox = null;
        geometry.boundingSphere = roughBounds(positions);
        measureRise(material, positions);
      }
      styleSurface(material, { ...props, lines: false }, selected);
    },

    pick(raycaster) {
      if (!geometry.index?.count) return null;
      const [hit] = raycaster.intersectObject(mesh, false);
      return hit ? { distance: hit.distance, point: hit.point.toArray() } : null;
    },

    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
