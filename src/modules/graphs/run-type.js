/** A graph algorithm, stopped at any moment. */
import { pathTo, run } from '../../math/graph.js';

const SEARCHES = new Set(['breadth', 'depth', 'dijkstra']);

export const runType = {
  type: 'graphs.run',
  title: 'Graph algorithm',
  valueKind: 'graphRun',
  props: {
    source: { kind: 'ref', label: 'Graph', accepts: 'cellComplex', default: null, group: 'Run' },
    algorithm: {
      kind: 'enum', label: 'Algorithm', default: 'breadth', group: 'Run',
      options: [
        ['breadth', 'Breadth-first search'], ['depth', 'Depth-first search'], ['dijkstra', 'Shortest paths (Dijkstra)'],
        ['spanning', 'Shortest tree (Kruskal)'], ['colouring', 'Colouring, greedy'],
      ],
    },
    start: { kind: 'text', label: 'Start', default: '1', group: 'Run' },
    goal: { kind: 'text', label: 'Goal', default: '', group: 'Run' },
    progress: { kind: 'expr', label: 'Progress', default: '1', group: 'From its first step (0) to its last (1)' },
    labels: { kind: 'bool', label: 'Show numbers', default: true, display: true, group: 'Appearance' },
  },

  uses: ({ algorithm }) => ({ start: SEARCHES.has(algorithm), goal: SEARCHES.has(algorithm), labels: algorithm !== 'spanning' }),

  compute({ source, algorithm, start, goal, progress }, previous) {
    if (!(progress >= 0 && progress <= 1)) throw Object.assign(new Error('Progress must be between 0 and 1'), { prop: 'progress' });
    const searching = SEARCHES.has(algorithm);
    const find = (name, prop) => {
      const place = source.names.indexOf(name.trim());
      if (place < 0) throw Object.assign(new Error(`The graph has no vertex “${name.trim()}”`), { prop });
      return place;
    };
    const from = searching ? find(start, 'start') : null;
    const to = searching && goal.trim() ? find(goal, 'goal') : null;
    // Moving the progress slider shows another moment of the same run.
    const before = previous?.inputs;
    const same = before && before.source === source && before.algorithm === algorithm && before.start === start;
    const steps = same ? previous.value.steps : run(algorithm, source, from);
    const shown = steps.slice(0, Math.round(progress * steps.length));
    return { source, algorithm, searching, from, to, steps, shown, path: to === null ? null : pathTo(shown, to) };
  },

  readoutTitle: 'So far',
  readouts({ source, algorithm, searching, from, to, steps, shown, path }) {
    const rows = [{ label: 'step', value: `${shown.length} of ${steps.length}`, note: NOTES[algorithm] }];
    const last = shown.at(-1);
    if (searching) {
      rows.push({ label: 'reached', value: shown.length, note: steps.length < source.names.length ? `Only ${steps.length} of ${source.names.length} vertices can be reached from ${source.names[from]}` : `Of ${source.names.length} vertices` });
      if (to !== null) {
        const step = shown.find(({ vertex }) => vertex === to);
        const label = algorithm === 'depth' ? path?.length : step?.label;
        rows.push(path ? { label: 'path', value: label, note: algorithm === 'dijkstra' ? 'Length of the shortest path to the goal' : algorithm === 'breadth' ? 'Edges on a path to the goal. No path has fewer' : 'Edges on the path found. It need not be the shortest' }
          : { label: 'path', value: 'none yet', note: 'The goal has not been reached' });
      } else if (algorithm !== 'depth' && last) rows.push({ label: 'farthest', value: last.label, note: algorithm === 'dijkstra' ? 'Distance of the vertex reached last' : 'Steps to the vertex reached last' });
    } else if (algorithm === 'spanning') {
      const taken = shown.filter(({ accepted }) => accepted);
      rows.push({ label: 'edges', value: taken.length, note: `Taken. ${shown.length - taken.length} refused, because they would have closed a loop` },
        { label: 'length', value: taken.reduce((sum, { edge }) => sum + lengthOf(source, edge), 0), note: shown.length === steps.length ? 'Of the tree. No other tree that joins the same vertices is shorter' : 'Of the edges taken so far' });
    } else {
      rows.push({ label: 'colours', value: shown.reduce((most, { label }) => Math.max(most, label), 0), note: 'Used so far. The fewest possible may be lower: finding it is a hard problem' });
    }
    if (algorithm === 'dijkstra' || algorithm === 'spanning') rows.push({ label: 'lengths', value: source.weights ? 'as listed' : 'as drawn', note: source.weights ? 'Taken from the list of edges' : 'Distances in space between the vertices' });
    return rows;
  },
};

const NOTES = {
  breadth: 'Always continue from the vertex that has waited longest. The search spreads in rings',
  depth: 'Always continue from the newest vertex, and turn back only at a dead end',
  dijkstra: 'Always continue from the waiting vertex nearest to the start. No later path to it can be shorter',
  spanning: 'Take the shortest edge that is left, unless it closes a loop',
  colouring: 'Give each vertex the first colour that no neighbour has, beginning with the most connected vertex',
};

function lengthOf({ points, edges, weights }, edge) {
  const [a, b] = edges[edge];
  return weights ? weights[edge] : Math.hypot(...points[a].map((x, i) => x - points[b][i]));
}
