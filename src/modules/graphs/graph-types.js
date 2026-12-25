/** Graphs: from a family, from a list of edges, or an existing one with its vertices rearranged. */
import { components, family, isBipartite, neighbours, parseEdges } from '../../math/graph.js';
import { arrange, spectrum } from '../../math/layout.js';

const LAYOUTS = [['steps', 'Distance = number of steps'], ['spectral', 'Slowest vibrations'], ['sphere', 'Evenly on a sphere']];
const layout = { kind: 'enum', label: 'Arrange by', default: 'steps', group: 'Places in space', options: LAYOUTS };
const size = { kind: 'expr', label: 'Radius', default: '2.5', group: 'Places in space' };
const look = {
  show: {
    kind: 'enum', label: 'Colour by', default: 'piece', display: true, group: 'Appearance',
    options: [['piece', 'Connected piece'], ['degree', 'Number of neighbours'], ['vibration', 'Slowest vibration']],
  },
  numbers: { kind: 'bool', label: 'Show names', default: true, display: true, group: 'Appearance' },
};

/** Radius and counts are formulas, so that sliders can drive them. */
export function positive(value, prop) {
  if (!(value > 0)) throw Object.assign(new Error('Must be greater than 0'), { prop });
  return value;
}
export function whole(value, prop, least, most = Infinity) {
  const n = Math.round(value);
  if (n < least || n > most) throw Object.assign(new Error(n < least ? `Must be at least ${least}` : `Must be at most ${most}`), { prop });
  return n;
}

/**
 * A slider moves smoothly, but a count changes only now and then. In between, hand out the previous value itself:
 * then nothing that depends on it is computed or drawn again.
 */
export function unlessSame(previous, settings, make) {
  const key = JSON.stringify(settings);
  return previous?.value.key === key ? previous.value : { ...make(), key };
}

const TWO_SIZES = new Set(['bipartite', 'grid', 'torus']);
const LEAST = { cycle: 3, torus: 3, bipartite: 1, grid: 1 };

export const familyType = {
  type: 'graphs.family',
  title: 'Graph',
  valueKind: 'cellComplex',
  props: {
    family: {
      kind: 'enum', label: 'Family', default: 'random', group: 'Graph',
      options: [
        ['complete', 'Complete: all pairs'], ['bipartite', 'Complete bipartite: n with m'], ['path', 'Path'], ['cycle', 'Cycle'],
        ['tree', 'Binary tree'], ['grid', 'Grid, n by m'], ['torus', 'Grid closed to a torus'], ['cube', 'Cube in n dimensions'],
        ['petersen', 'Petersen graph'], ['random', 'Random: each pair with chance p'],
      ],
    },
    n: { kind: 'expr', label: 'n', default: '16', group: 'Graph' },
    m: { kind: 'expr', label: 'm', default: '5', group: 'Graph' },
    p: { kind: 'expr', label: 'p', default: '0.25', group: 'Graph' },
    seed: { kind: 'number', label: 'Random draw', default: 1, min: 1, max: 9999, step: 1, integer: true, group: 'Graph' },
    layout, size, ...look,
  },
  /** Only the sizes that a family uses have to make sense. */
  uses: ({ family: name }) => ({ n: name !== 'petersen', m: TWO_SIZES.has(name), p: name === 'random', seed: name === 'random' }),

  compute({ family: name, n, m, p, seed, layout: by, size: radius }, previous) {
    const used = familyType.uses({ family: name });
    const sizes = { n: used.n ? whole(n, 'n', LEAST[name] ?? 1, name === 'cube' ? 7 : Infinity) : 0, m: used.m ? whole(m, 'm', LEAST[name]) : 0, p, seed };
    if (used.p && !(p >= 0 && p <= 1)) throw Object.assign(new Error('A chance lies between 0 and 1'), { prop: 'p' });
    if (!used.p) delete sizes.p;
    positive(radius, 'size');
    return unlessSame(previous, [name, sizes, by, radius], () => arrange(family(name, sizes), by, radius));
  },
  readoutTitle: 'This graph',
  readouts: graphReadouts,
};

export const listType = {
  type: 'graphs.list',
  title: 'Graph from edges',
  valueKind: 'cellComplex',
  props: {
    edges: { kind: 'text', label: 'Edges', default: 'a-b, b-c, c-a, c-d', group: 'Graph' },
    layout, size, ...look,
  },
  compute: ({ edges, layout: by, size: radius }) => arrange(parseEdges(edges), by, positive(radius, 'size')),
  readoutTitle: 'This graph',
  readouts: graphReadouts,
};

export const layoutType = {
  type: 'graphs.layout',
  title: 'Rearranged graph',
  valueKind: 'cellComplex',
  props: {
    source: { kind: 'ref', label: 'Vertices of', accepts: 'cellComplex', default: null, group: 'Graph' },
    layout: { ...layout, default: 'spectral' }, size, ...look,
  },
  /** Only what is joined to what is kept. The faces of a polyhedron would not stay flat. */
  compute: ({ source, layout: by, size: radius }) => arrange({ ...source, points: null, faces: [] }, by, positive(radius, 'size')),
  readoutTitle: 'This graph',
  readouts: graphReadouts,
};

function graphReadouts(graph) {
  const { names, edges } = graph;
  const { count } = components(graph);
  const degrees = neighbours(graph).map((list) => list.length);
  const least = Math.min(...degrees), most = Math.max(...degrees);
  const loops = edges.length - names.length + count;
  const rows = [
    { label: 'V', value: names.length, note: 'Vertices' },
    { label: 'E', value: edges.length, note: `Edges. ${least === most ? `Every vertex has ${least}` : `A vertex has ${least} to ${most}`}, and the degrees add up to 2E` },
    { label: 'pieces', value: count, note: count === 1 ? 'Connected: a path leads from every vertex to every other' : 'No path leads from one piece to another' },
    { label: 'loops', value: loops, note: loops ? 'Independent loops, E − V + pieces: this many edges can go before only a tree is left' : 'No loops, so every piece is a tree' },
    { label: 'two colours', value: isBipartite(graph) ? 'enough' : 'not enough', note: isBipartite(graph) ? 'Every loop has an even number of edges' : 'Some loop has an odd number of edges' },
  ];
  if (names.length > 1) {
    rows.push({ label: 'λ_2', value: count > 1 ? 0 : spectrum(graph).values[1], note: count > 1 ? 'Second eigenvalue of the Laplacian: 0, because the graph is in pieces' : 'Second eigenvalue of the Laplacian. Near 0 means that few edges hold two large parts together' });
  }
  return rows;
}
