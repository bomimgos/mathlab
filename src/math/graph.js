/**
 * Graphs: vertices, and edges that join pairs of them. Where the vertices are drawn does not matter, only what is
 * joined to what. A graph is a cell complex without faces, so algorithms run on the edges of a polyhedron too.
 */
import { length, sub } from './vec3.js';

export const MOST_VERTICES = 200;

/** @param {number} count @param {[number, number][]} edges @param {{names?: string[], weights?: number[] | null}} [extra] */
export function graph(count, edges, { names, weights = null } = {}) {
  return { points: null, edges, faces: [], names: names ?? Array.from({ length: count }, (_, i) => String(i + 1)), weights };
}

const range = (n) => Array.from({ length: n }, (_, i) => i);
const pairs = (n) => range(n).flatMap((b) => range(b).map((a) => [a, b]));

/** Small deterministic generator (mulberry32): the same seed always gives the same graph. */
export function randomNumbers(seed) {
  let state = Math.imul(seed, 0x9e3779b1) | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Rows and columns, joined to their neighbours; `around` also joins the last to the first. */
function grid(rows, columns, around) {
  const at = (i, j) => i * columns + j, edges = [];
  for (const i of range(rows)) for (const j of range(columns)) {
    if (j + 1 < columns) edges.push([at(i, j), at(i, j + 1)]); else if (around && columns > 2) edges.push([at(i, 0), at(i, j)]);
    if (i + 1 < rows) edges.push([at(i, j), at(i + 1, j)]); else if (around && rows > 2) edges.push([at(0, j), at(i, j)]);
  }
  return graph(rows * columns, edges);
}

/** How many vertices each family has, so that a too large one is refused before it is built. */
const FAMILIES = {
  complete: [({ n }) => n, ({ n }) => graph(n, pairs(n))],
  bipartite: [({ n, m }) => n + m, ({ n, m }) => graph(n + m, range(n).flatMap((a) => range(m).map((b) => [a, n + b])))],
  path: [({ n }) => n, ({ n }) => graph(n, range(n - 1).map((i) => [i, i + 1]))],
  cycle: [({ n }) => n, ({ n }) => graph(n, n < 3 ? pairs(n) : range(n).map((i) => (i ? [i - 1, i] : [0, n - 1])))],
  tree: [({ n }) => n, ({ n }) => graph(n, range(n).slice(1).map((i) => [(i - 1) >> 1, i]))],
  grid: [({ n, m }) => n * m, ({ n, m }) => grid(n, m, false)],
  torus: [({ n, m }) => n * m, ({ n, m }) => grid(n, m, true)],
  cube: [({ n }) => 2 ** n, ({ n }) => graph(2 ** n, range(2 ** n).flatMap((a) => range(n).filter((bit) => !((a >> bit) & 1)).map((bit) => [a, a | (1 << bit)])))],
  petersen: [() => 10, () => graph(10, range(5).flatMap((i) => [[i, (i + 1) % 5], [i, i + 5], [i + 5, ((i + 2) % 5) + 5]]))],
  // One number is drawn for every pair and compared with p. So raising p only adds edges.
  random: [({ n }) => n, ({ n, p, seed }) => { const next = randomNumbers(seed); return graph(n, pairs(n).filter(() => next() < p)); }],
};

export function family(name, sizes) {
  const [count, build] = FAMILIES[name];
  const vertices = count(sizes);
  if (vertices > MOST_VERTICES) throw Object.assign(new Error(`That would be ${vertices} vertices. The most is ${MOST_VERTICES}`), { prop: 'n' });
  return build(sizes);
}

/**
 * Read edges such as "a-b, b-c: 2.5, d": pairs joined by a dash, with an optional length after a colon.
 * A name alone is a vertex without edges.
 */
export function parseEdges(text) {
  const names = [], places = new Map(), edges = [], given = [], known = new Set();
  const fail = (message, position) => { throw Object.assign(new Error(message), { position, prop: 'edges' }); };
  const vertex = (name) => {
    if (!places.has(name)) { places.set(name, names.length); names.push(name); }
    return places.get(name);
  };
  for (const { 0: part, index } of text.matchAll(/[^,;\n]+/g)) {
    const start = index + part.length - part.trimStart().length, item = part.trim();
    if (!item) continue;
    const match = /^([\p{L}\p{N}_]+)(?:\s*[-–]\s*([\p{L}\p{N}_]+)(?:\s*:\s*(\d+\.?\d*|\.\d+))?)?$/u.exec(item);
    if (!match) fail('Write an edge as a-b, or as a-b: 2.5 with a length', start);
    const a = vertex(match[1]);
    if (match[2] === undefined) continue;
    const b = vertex(match[2]);
    if (a === b) fail('An edge must join two different vertices', start);
    const key = Math.min(a, b) * 1e6 + Math.max(a, b);
    if (known.has(key)) fail('This edge is already in the list', start);
    known.add(key);
    edges.push([a, b]);
    given.push(match[3] === undefined ? null : Number(match[3]));
  }
  if (!names.length) fail('Write edges such as a-b, b-c, c-a', 0);
  if (names.length > MOST_VERTICES) fail(`The most is ${MOST_VERTICES} vertices`, 0);
  // Numbers in counting order, so that 10 comes after 9 and vertex 1 is the first.
  if (names.every((name) => /^\d+$/.test(name))) {
    const order = range(names.length).sort((i, j) => names[i] - names[j]), place = [];
    order.forEach((old, now) => { place[old] = now; });
    return graph(names.length, edges.map(([a, b]) => [place[a], place[b]]), { names: order.map((i) => names[i]), weights: withDefault(given) });
  }
  return graph(names.length, edges, { names, weights: withDefault(given) });
}
const withDefault = (given) => (given.some((w) => w !== null) ? given.map((w) => w ?? 1) : null);

const neighbourCache = new WeakMap();
/** For each vertex, its neighbours in increasing order, as { to, edge }. */
export function neighbours(complex) {
  let lists = neighbourCache.get(complex.edges);
  if (!lists) {
    lists = complex.names.map(() => []);
    complex.edges.forEach(([a, b], edge) => { lists[a].push({ to: b, edge }); lists[b].push({ to: a, edge }); });
    for (const list of lists) list.sort((x, y) => x.to - y.to);
    neighbourCache.set(complex.edges, lists);
  }
  return lists;
}

/** Number of steps from one vertex to every other; Infinity where no path leads. */
export function stepsFrom(complex, start) {
  const lists = neighbours(complex), steps = new Array(lists.length).fill(Infinity), queue = [start];
  steps[start] = 0;
  for (const a of queue) for (const { to } of lists[a]) if (steps[to] === Infinity) { steps[to] = steps[a] + 1; queue.push(to); }
  return steps;
}

/** The number of the connected piece that each vertex belongs to. */
export function components(complex) {
  const piece = new Array(complex.names.length).fill(-1);
  let count = 0;
  piece.forEach((_, start) => {
    if (piece[start] >= 0) return;
    stepsFrom(complex, start).forEach((steps, i) => { if (steps < Infinity) piece[i] = count; });
    count++;
  });
  return { piece, count };
}

/** Two colours are enough exactly when no edge joins vertices whose distances from a start are both even or both odd. */
export function isBipartite(complex) {
  const { piece, count } = components(complex);
  return range(count).every((k) => {
    const steps = stepsFrom(complex, piece.indexOf(k));
    return complex.edges.every(([a, b]) => piece[a] !== k || (steps[a] + steps[b]) % 2 === 1);
  });
}

/** Length of each edge: as given, or else as drawn. */
export const edgeLengths = ({ points, edges, weights }) => weights ?? edges.map(([a, b]) => length(sub(points[a], points[b])));

const ALGORITHMS = {
  breadth: (complex, start) => search(complex, start, (waiting) => waiting.shift(), () => 1),
  depth(complex, start) {
    const lists = neighbours(complex), seen = new Set(), steps = [];
    const waiting = [{ vertex: start }];
    while (waiting.length) {
      const next = waiting.pop();
      if (seen.has(next.vertex)) continue;
      seen.add(next.vertex);
      steps.push({ ...next, label: steps.length + 1 });
      for (const { to, edge } of [...lists[next.vertex]].reverse()) if (!seen.has(to)) waiting.push({ vertex: to, edge, from: next.vertex });
    }
    return steps;
  },
  dijkstra(complex, start) {
    const lengths = edgeLengths(complex);
    const nearest = (waiting) => {
      let best = 0;
      waiting.forEach((each, i) => { if (each.label < waiting[best].label) best = i; });
      return waiting.splice(best, 1)[0];
    };
    return search(complex, start, nearest, (edge) => lengths[edge]);
  },
  /** Kruskal: take the edges from short to long, and refuse those that would close a loop. */
  spanning(complex) {
    const lengths = edgeLengths(complex), parent = complex.names.map((_, i) => i);
    const root = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
    return complex.edges.map((_, edge) => edge).sort((e, f) => lengths[e] - lengths[f] || e - f).map((edge) => {
      const [a, b] = complex.edges[edge].map(root);
      if (a !== b) parent[a] = b;
      return { edge, accepted: a !== b };
    });
  },
  /** Vertices with many neighbours first, each with the lowest number that no neighbour has. */
  colouring(complex) {
    const lists = neighbours(complex), color = [];
    return lists.map((_, i) => i).sort((i, j) => lists[j].length - lists[i].length || i - j).map((vertex) => {
      const taken = new Set(lists[vertex].map(({ to }) => color[to]));
      let label = 1;
      while (taken.has(label)) label++;
      color[vertex] = label;
      return { vertex, label };
    });
  },
};
/**
 * Run an algorithm and record what it does, one entry per step. A view can then show any moment of it.
 *
 * Breadth-first, depth-first and Dijkstra's search are one loop. They differ only in which waiting vertex goes
 * next: the one that has waited longest, the newest, or the one nearest to the start.
 *
 * @returns {{vertex?: number, edge?: number, from?: number, accepted?: boolean, label?: number}[]}
 */
export const run = (algorithm, complex, start) => ALGORITHMS[algorithm](complex, start);

function search(complex, start, take, lengthOf) {
  const lists = neighbours(complex), done = new Set(), steps = [];
  const best = new Map([[start, 0]]);
  let waiting = [{ vertex: start, label: 0 }];
  while (waiting.length) {
    const next = take(waiting);
    if (done.has(next.vertex)) continue;
    done.add(next.vertex);
    steps.push(next);
    for (const { to, edge } of lists[next.vertex]) {
      const label = next.label + lengthOf(edge);
      if (done.has(to) || !(label < (best.get(to) ?? Infinity))) continue;
      best.set(to, label);
      waiting = waiting.filter(({ vertex }) => vertex !== to);
      waiting.push({ vertex: to, edge, from: next.vertex, label });
    }
  }
  return steps;
}

/** Edges back from a vertex to the start, following the steps that reached it; null if none did. */
export function pathTo(steps, goal) {
  const reached = new Map(steps.map((step) => [step.vertex, step]));
  if (!reached.has(goal)) return null;
  const path = [];
  for (let step = reached.get(goal); step.from !== undefined; step = reached.get(step.from)) path.push(step.edge);
  return path.reverse();
}
