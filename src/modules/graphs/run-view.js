/** Draws what an algorithm has done so far on top of its graph. The start and the goal can be dragged. */
import { Group, Vector3 } from 'three';
import { hue } from '../../render/colors.js';
import { Dots, Rods } from '../../render/marks.js';

const DONE = '#ffd35c', PATH = '#ff7a59', REFUSED = '#5b6470', WAITING = '#8b95a3', NEW = '#ffffff';
const MOST_LABELS = 80;
const probe = new Vector3();

export function createRunView({ id, labels }) {
  const rods = new Rods(), dots = new Dots(), ends = new Dots();
  const group = new Group();
  let current = null;
  let value = null;
  let grabbed = null;
  let named = 0;

  function clearLabels() {
    for (let i = 0; i < named; i++) labels.delete(`${id}:${i}`);
    named = 0;
  }

  function rebuild() {
    const { source: { points, edges }, algorithm, searching, shown, path, from, to } = value;
    const last = shown.at(-1), onPath = new Set(path ?? []);
    const rod = (edge, color, pixels) => ({ from: points[edges[edge][0]], to: points[edges[edge][1]], color, pixels });
    rods.set(shown.filter(({ edge }) => edge !== undefined).map((step) => {
      if (algorithm === 'spanning') return rod(step.edge, step === last ? NEW : step.accepted ? DONE : REFUSED, step.accepted || step === last ? 4 : 1.5);
      return onPath.has(step.edge) ? rod(step.edge, PATH, 7) : rod(step.edge, step === last ? NEW : DONE, 3.5);
    }), group);

    const reached = new Set(shown.map(({ vertex }) => vertex));
    dots.set([
      ...(algorithm === 'spanning' ? [] : shown).map((step) => ({ point: points[step.vertex], color: algorithm === 'colouring' ? hue(step.label - 1) : step === last ? NEW : DONE, pixels: algorithm === 'colouring' ? 9 : 6.5 })),
      ...(algorithm === 'spanning' ? [] : points.flatMap((point, i) => (reached.has(i) ? [] : [{ point, color: WAITING, pixels: 5 }]))),
    ], group);
    ends.set(searching ? [{ point: points[from], color: '#5fd3a5', pixels: 9 }, ...(to === null ? [] : [{ point: points[to], color: PATH, pixels: 9 }])] : [], group);
  }

  return {
    object3D: group,

    update({ object, value: next, visible }) {
      current = object;
      if (next !== value) { value = next; rebuild(); }
      clearLabels();
      const { source: { points }, shown, algorithm, from, to } = value;
      if (!visible) return;
      if (value.searching) {
        labels.set(`${id}:0`, { point: points[from], text: 'start', color: '#5fd3a5', className: 'legend', offset: [0, 22] });
        named = 1;
        if (to !== null) { labels.set(`${id}:1`, { point: points[to], text: 'goal', color: '#ff9b80', className: 'legend', offset: [0, 22] }); named = 2; }
      }
      if (!object.props.labels || algorithm === 'spanning' || shown.length > MOST_LABELS) return;
      for (const { vertex, label } of shown) labels.set(`${id}:${named++}`, { point: points[vertex], text: String(Number(label.toPrecision(3))), color: '#ffe9ad', offset: [-11, -10] });
    },

    frame(pixelSize) { for (const each of [rods, dots, ends]) each.frame(pixelSize); },

    pick(raycaster, pixelSize) {
      const end = ends.pick(raycaster, pixelSize, 14);
      grabbed = end?.index ?? null;
      const hit = end ?? dots.pick(raycaster, pixelSize);
      return hit && { ...hit, distance: hit.distance - 6 * pixelSize(group.position) };
    },

    draggable: () => grabbed !== null,

    /** The dragged end jumps to the vertex nearest to the pointer. */
    drag(raycaster) {
      const { points, names } = value.source, { ray } = raycaster;
      let best = null, least = Infinity;
      points.forEach((p, i) => {
        const miss = ray.distanceToPoint(probe.fromArray(p)) / probe.sub(ray.origin).length();
        if (miss < least) { least = miss; best = i; }
      });
      const prop = grabbed ? 'goal' : 'start';
      return names[best] === current.props[prop] ? null : { [prop]: names[best] };
    },

    dispose() {
      clearLabels();
      for (const each of [rods, dots, ends]) each.dispose();
    },
  };
}
