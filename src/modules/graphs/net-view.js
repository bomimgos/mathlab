/** Draws a paper model: faces, folds and cuts. */
import { Group } from 'three';
import { Faces, sideColor } from '../../render/faces.js';
import { Lines } from '../../render/lines.js';
import { Rods } from '../../render/marks.js';

export function createNetView() {
  const faces = new Faces();
  const folds = new Lines({ color: '#e8edf4', transparent: true, opacity: 0.6 });
  const cuts = new Rods();
  const group = new Group().add(faces, folds);
  let shown = null;

  return {
    object3D: group,

    update({ object: { props }, value, selected }) {
      if (value !== shown) {
        const { source } = value;
        faces.set(value.faces, source.faces.map((face) => sideColor(face.length)));
        // An edge has two sides on the paper. A fold keeps them together, and a cut may part them.
        const onPaper = (e, which) => {
          const f = source.sides[e][which], face = source.faces[f];
          return source.edges[e].map((corner) => value.faces[f][face.indexOf(corner)]);
        };
        folds.set(value.hinges.flatMap((e) => onPaper(e, 0)));
        cuts.set(value.cuts.flatMap((e) => [0, 1].map((which) => { const [from, to] = onPaper(e, which); return { from, to, color: '#ffd35c', pixels: 2.5 }; })), group);
        shown = value;
      }
      faces.style(props.opacity, selected);
    },

    frame: (pixelSize) => cuts.frame(pixelSize),
    pick: (raycaster) => faces.hit(raycaster),

    dispose() { for (const each of [faces, folds, cuts]) each.dispose(); },
  };
}
