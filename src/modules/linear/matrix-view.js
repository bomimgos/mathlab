/**
 * Draws a matrix: where it sends the basis vectors and the unit cube, and the directions it leaves alone.
 * The tips of the basis vectors can be dragged, which edits the columns of the matrix.
 */
import { BufferAttribute, BufferGeometry, CircleGeometry, DoubleSide, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, Matrix4, Plane, Vector3 } from 'three';
import { literalValue } from '../../core/literal.js';
import { apply, column } from '../../math/linear.js';
import { cross, length, scale } from '../../math/vec3.js';
import { Arrow, Dot } from '../../render/shapes.js';
import { entryName } from './matrix-type.js';

const AXES = [['e_1', '#ff8f7a'], ['e_2', '#8fd694'], ['e_3', '#9cc3ff']];
const EIGEN = '#ffd35c', TURNING = '#d7a3ff';
const REACH = 3; // half the length of an eigenvector line, and the radius of an eigenplane
const GRAB_PIXELS = 14;

const CORNERS = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => [n & 1, (n >> 1) & 1, n >> 2]);
const FACES = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
const EDGES = CORNERS.flatMap((_, a) => [1, 2, 4].filter((bit) => !(a & bit)).flatMap((bit) => [a, a + bit]));

const positions = (points) => new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(points.flat()), 3));
const move = (geometry, points) => {
  geometry.attributes.position.array.set(points.flat());
  geometry.attributes.position.needsUpdate = true;
  geometry.computeBoundingSphere();
  geometry.boundingBox = null;
};

export function createMatrixView({ id, labels }) {
  const corners = positions(CORNERS);
  const faces = new Mesh(corners, new MeshBasicMaterial({ transparent: true, opacity: 0.22, side: DoubleSide, depthWrite: false }));
  corners.setIndex(FACES.flatMap(([a, b, c, d]) => [a, b, c, a, c, d]));
  const edgePoints = (points) => EDGES.map((corner) => points[corner]);
  const edges = new LineSegments(positions(edgePoints(CORNERS)), new LineBasicMaterial());
  const original = new LineSegments(positions(edgePoints(CORNERS)), new LineBasicMaterial({ color: '#8c939c', transparent: true, opacity: 0.35 }));
  const box = new Group().add(faces, edges, original);
  const arrows = AXES.map(([, color]) => new Arrow(color));
  const tips = AXES.map(([, color]) => new Dot(color, 5));

  const lines = [0, 1, 2].map(() => new LineSegments(positions([[0, 0, 0], [0, 0, 0]]), new LineBasicMaterial({ color: EIGEN })));
  const disc = new Mesh(new CircleGeometry(REACH, 64), new MeshBasicMaterial({ transparent: true, opacity: 0.16, side: DoubleSide, depthWrite: false }));
  disc.matrixAutoUpdate = false;
  const directions = new Group().add(disc, ...lines);
  const group = new Group().add(box, ...arrows, ...tips, directions);
  let current = null;
  let value = null;
  let grabbed = null;

  function layDisc([a, b], color) {
    const normal = cross(a, b);
    disc.matrix.copy(new Matrix4().makeBasis(new Vector3(...a), new Vector3(...b), new Vector3(...scale(normal, 1 / length(normal)))));
    disc.material.color.set(color);
    disc.visible = true;
  }

  function clearLabels() {
    for (let i = 0; i < 3; i++) for (const kind of ['column', 'eigen']) labels.delete(`${id}:${kind}${i}`);
  }

  return {
    object3D: group,

    update({ object, value: next, visible }) {
      current = object;
      value = next;
      const { props } = object;
      clearLabels();

      const images = CORNERS.map((corner) => apply(value.matrix, corner));
      box.visible = props.box;
      move(corners, images);
      move(edges.geometry, edgePoints(images));
      // Inside out: the same cube seen in a mirror, marked by a warm colour.
      const tint = value.det < 0 ? '#e0645c' : props.color;
      faces.material.color.set(tint);
      edges.material.color.set(tint);

      AXES.forEach(([name, color], j) => {
        const image = column(value.matrix, j);
        arrows[j].set([0, 0, 0], image);
        tips[j].position.fromArray(image);
        if (visible) labels.set(`${id}:column${j}`, { point: image, text: `A ${name}`, color, className: 'vector', offset: [14, -12] });
      });

      directions.visible = props.eigen;
      disc.visible = false;
      let used = 0;
      const { real, complex } = value.eigen;
      real.forEach(({ value: factor, vectors }, i) => {
        if (vectors.length === 3) return; // every direction qualifies, so none is worth marking
        if (vectors.length === 2) layDisc(vectors, EIGEN);
        else move(lines[used].geometry, [scale(vectors[0], -REACH), scale(vectors[0], REACH)]);
        if (vectors.length === 1) lines[used].visible = true;
        if (visible && props.eigen) {
          const text = `λ = ${String(Number(factor.toPrecision(4))).replace('-', '−')}`;
          labels.set(`${id}:eigen${i}`, { point: scale(vectors[0], REACH), text, color: EIGEN, className: 'vector', offset: [0, -14] });
        }
        if (vectors.length === 1) used++;
      });
      if (complex) layDisc(complex.plane, TURNING);
      for (let i = used; i < 3; i++) lines[i].visible = false;
    },

    frame(pixelSize) {
      for (const arrow of arrows) if (arrow.visible) arrow.frame(pixelSize);
      for (const tip of tips) tip.frame(pixelSize);
    },

    pick(raycaster, pixelSize) {
      const { ray } = raycaster;
      grabbed = null;
      let best = null;
      tips.forEach((tip, j) => {
        const along = offset.copy(tip.position).sub(ray.origin).dot(ray.direction);
        const reach = GRAB_PIXELS * pixelSize(tip.position);
        const miss = ray.distanceToPoint(tip.position);
        if (along <= 0 || miss > reach || (best && best.miss < miss)) return;
        grabbed = j;
        best = { distance: along - reach, point: tip.position.toArray(), miss };
      });
      if (best) return best;
      const [hit] = box.visible ? raycaster.intersectObject(faces, false) : [];
      return hit ? { distance: hit.distance, point: hit.point.toArray() } : null;
    },

    /** Only plain numbers may be overwritten, and the path must have left the identity. */
    draggable: () => grabbed !== null && value.amount > 0.05
      && [0, 1, 2].every((i) => literalValue(current.props[entryName(i, grabbed)]) !== null),

    /** Move the tip in the plane through it that faces the camera, then solve for the column of A. */
    drag(raycaster) {
      raycaster.camera.getWorldDirection(offset);
      plane.setFromNormalAndCoplanarPoint(offset, tips[grabbed].position);
      const hit = raycaster.ray.intersectPlane(plane, target);
      if (!hit) return null;
      return Object.fromEntries(hit.toArray().map((x, i) => {
        const start = i === grabbed ? 1 - value.amount : 0;
        return [entryName(i, grabbed), String(Math.round(((x - start) / value.amount) * 100) / 100 + 0)];
      }));
    },

    dispose() {
      clearLabels();
      for (const each of [faces, edges, original, disc, ...lines]) { each.geometry.dispose(); each.material.dispose(); }
      for (const each of [...arrows, ...tips]) each.dispose();
    },
  };
}

const offset = new Vector3();
const target = new Vector3();
const plane = new Plane();
