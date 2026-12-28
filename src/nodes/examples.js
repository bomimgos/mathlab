/** Graphs to start from. Each `build` fills an empty graph, with the middle of the drawing at (0, 0). */
import { addCompleteBipartite, addCompleteGraph } from './generators.js';

const ring = (n, radius, turn = -Math.PI / 2) => Array.from({ length: n }, (_, i) => { const a = turn + (2 * Math.PI * i) / n; return [radius * Math.cos(a), radius * Math.sin(a)]; });
const place = (graph, points, labels) => points.map(([x, y], i) => { const { id } = graph.addNode(x, y); if (labels) graph.updateNode(id, { label: labels[i] }); return id; });

export const nodeExamples = [
  {
    title: 'Petersen graph', about: 'Ten nodes with three edges each. It cannot be drawn without crossings.',
    build(graph) {
      const ids = place(graph, [...ring(5, 170), ...ring(5, 85)]);
      for (let i = 0; i < 5; i++) for (const [a, b] of [[i, (i + 1) % 5], [i, i + 5], [i + 5, ((i + 2) % 5) + 5]]) graph.addEdge(ids[a], ids[b]);
    },
  },
  { title: 'Complete graph', about: 'Six nodes, each joined to all others.', build: (graph) => { addCompleteGraph(graph, 6, { x: 0, y: 0 }); } },
  { title: 'Three houses, three wells', about: 'Every house is joined to every well, which needs a crossing.', build: (graph) => { addCompleteBipartite(graph, 3, 3, { x: 0, y: 0 }); } },
  {
    title: 'Roads with lengths', about: 'Edges with numbers, ready for a shortest path.',
    build(graph) {
      const ids = place(graph, [[-220, 0], [-80, -110], [-80, 110], [80, -110], [80, 110], [220, 0]], [...'ABCDEF']);
      for (const [a, b, label] of [[0, 1, '4'], [0, 2, '2'], [1, 2, '1'], [1, 3, '5'], [2, 4, '8'], [3, 4, '2'], [3, 5, '6'], [4, 5, '3']]) graph.addEdge(ids[a], ids[b], { label });
    },
  },
  {
    title: 'Machine with states', about: 'Directed edges, a pair that goes both ways, and a loop.',
    build(graph) {
      const ids = place(graph, [[-170, 0], [0, 0], [170, 0]], ['q0', 'q1', 'q2']);
      for (const [a, b, label] of [[0, 0, '0'], [0, 1, '1'], [1, 2, '1'], [1, 0, '0'], [2, 2, '0,1']]) graph.addEdge(ids[a], ids[b], { label, directed: true });
      graph.updateNode(ids[2], { fill: '#2f9e44' });
    },
  },
];
