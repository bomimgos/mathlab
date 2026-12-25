/** Draws polyhedra and paper models with flat faces. */
import { BufferAttribute, BufferGeometry, Color, Group, Mesh } from 'three';
import { measure } from '../../math/polyhedron.js';
import { cross, length, scale, sub } from '../../math/vec3.js';
import { roughBounds } from '../../render/bounds.js';
import { Lines } from '../../render/lines.js';
import { Dots, Rods } from '../../render/marks.js';
import { styleSurface, surfaceMaterial } from '../../render/surface-view.js';
import { hue } from './looks.js';

const BY_SIDES = { 3: '#6aa9ff', 4: '#e0a458', 5: '#5fc29a', 6: '#a99bf0' };
const sideColor = (sides) => new Color(BY_SIDES[sides] ?? hue(sides + 1));
const CUT = [new Color('#6a9fe0'), new Color('#f0a050')];
const MOST_ANGLES = 60;

/** Flat faces: every face has its own copies of its corners, all with the normal of the face. */
class Faces extends Mesh {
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

export function createSolidView({ id, labels }) {
  const faces = new Faces();
  const edges = new Lines({ color: '#e8edf4', transparent: true, opacity: 0.8 });
  const cloud = new Dots();
  const group = new Group().add(faces, edges);
  let shown = null;
  let named = 0;

  return {
    object3D: group,

    update({ object: { type, props }, value, selected, visible }) {
      if (value !== shown) {
        const colors = value.kinds.map((kind) => (type === 'graphs.cut' ? CUT[kind] : sideColor(kind)));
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
}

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
