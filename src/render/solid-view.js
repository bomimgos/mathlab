/** Draws a polyhedron, whichever module produced it. */
import { Group } from 'three';
import { measure } from '../math/polyhedron.js';
import { Faces, sideColor } from './faces.js';
import { Lines } from './lines.js';
import { Dots } from './marks.js';

const MOST_ANGLES = 60;

/** @param {(kind: number) => Color} [colorOf] the colour for each kind of face; by number of sides if left out */
export const solidView = (colorOf = sideColor) => ({ id, labels }) => {
  const faces = new Faces();
  const edges = new Lines({ color: '#e8edf4', transparent: true, opacity: 0.8 });
  const cloud = new Dots();
  const group = new Group().add(faces, edges);
  let shown = null;
  let named = 0;

  return {
    object3D: group,

    update({ object: { props }, value, selected, visible }) {
      if (value !== shown) {
        const colors = value.kinds.map(colorOf);
        faces.set(value.faces.map((face) => face.map((i) => value.points[i])), colors);
        edges.set(value.edges.flat().map((i) => value.points[i]));
        cloud.set((value.cloud ?? []).map((point) => ({ point, color: '#f2f5f9', pixels: 2.5 })), group);
        shown = value;
      }
      faces.style(props.opacity, selected);
      for (let i = 0; i < named; i++) labels.delete(`${id}:${i}`);
      named = 0;
      if (visible && props.angles && value.points.length <= MOST_ANGLES) {
        measure(value).missing.forEach((angle, i) => labels.set(`${id}:${i}`, {
          point: value.points[i], text: `${String(Math.round((angle * 1800) / Math.PI) / 10).replace('-', '−')}°`, color: angle < 0 ? '#8fbcff' : '#ffd08a', className: 'legend', offset: [0, -14],
        }));
        named = value.points.length;
      }
    },

    frame: (pixelSize) => cloud.frame(pixelSize),
    pick: (raycaster) => faces.hit(raycaster),

    dispose() {
      for (let i = 0; i < named; i++) labels.delete(`${id}:${i}`);
      for (const each of [faces, edges, cloud]) each.dispose();
    },
  };
};
