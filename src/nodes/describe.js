/** What can be read off from a graph: what it is called, and what is true of it wherever its nodes are drawn. */
import { components, graph as complexOf, isBipartite } from '../math/graph.js';

/** The nodes in order and the edges as pairs of positions. */
function complex(graph) {
  const at = new Map(graph.nodes.map(({ id }, i) => [id, i]));
  return complexOf(graph.nodes.length, graph.edges.map(({ from, to }) => [at.get(from), at.get(to)]));
}

/** How many ends of edges meet at each node. A loop has both ends at its node, so it counts twice. */
export function degrees(graph) {
  const found = new Map(graph.nodes.map(({ id }) => [id, 0]));
  for (const { from, to } of graph.edges) for (const id of [from, to]) found.set(id, found.get(id) + 1);
  return found;
}

/** The common name of a graph, as { text, tex }, or null. */
function nameOf(graph, { pieces, degree, twoColours }) {
  const n = graph.nodes.length, m = graph.edges.length;
  const pairs = new Set(graph.edges.map(({ from, to }) => `${Math.min(from, to)} ${Math.max(from, to)}`));
  if (!n || pairs.size < m || graph.edges.some(({ from, to, directed }) => from === to || directed)) return null;
  if (!m) return n === 1 ? null : { text: `${n} separate nodes`, tex: `${n} separate nodes` };
  const named = (words, symbol, sub) => ({ text: `${words} ${symbol}${sub}`, tex: `The ${words.toLowerCase()} $${symbol}_{${sub}}$` });
  if (m === (n * (n - 1)) / 2) return named('Complete graph', 'K', n);
  if (pieces > 1) return m === n - pieces ? { text: `Forest of ${pieces} trees`, tex: `A forest of ${pieces} trees` } : null;
  if (degree.every((d) => d === 2)) return named('Cycle', 'C', n);
  if (twoColours) {
    // Joined completely, each of the b nodes on one side has a edges, and each of the a nodes on the other has b.
    const b = degree[0], a = n - b;
    const sizes = [...Array(b).fill(a), ...Array(a).fill(b)].sort((x, y) => x - y);
    if (n > 3 && degree.toSorted((x, y) => x - y).every((d, i) => d === sizes[i])) return a === 1 || b === 1 ? { text: `Star with ${n - 1} arms`, tex: `A star with ${n - 1} arms` } : named('Complete bipartite graph', 'K', [a, b].sort((x, y) => x - y).join(','));
  }
  if (m === n - 1) return degree.every((d) => d <= 2) ? { text: `Path through ${n} nodes`, tex: `A path through ${n} nodes` } : { text: `Tree with ${n} nodes`, tex: `A tree with ${n} nodes` };
  return null;
}

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * @param {import('./model.js').Graph} graph
 * @returns {{name: string | null, caption: string, rows: [string, string, string?][]}} rows of label, value and note
 */
export function describe(graph) {
  const n = graph.nodes.length, m = graph.edges.length;
  if (!n) return { name: null, caption: 'Caption', rows: [] };
  const shape = complex(graph);
  const pieces = components(shape).count, degree = [...degrees(graph).values()], twoColours = isBipartite(shape);
  const name = nameOf(graph, { pieces, degree, twoColours });
  const sorted = degree.toSorted((a, b) => b - a);
  const odd = degree.filter((d) => d % 2).length;
  const joined = components(shape).piece.filter((_, i) => degree[i] > 0);
  const walk = !m ? 'No edges' : new Set(joined).size > 1 ? 'No' : odd === 0 ? 'Yes, back to its start' : odd === 2 ? 'Yes' : 'No';
  const directed = graph.edges.filter((edge) => edge.directed).length;
  return {
    name: name?.text ?? null,
    caption: name?.tex ?? `A graph with ${count(n, 'node')} and ${count(m, 'edge')}`,
    rows: [
      ['Nodes', String(n)],
      ['Edges', directed && directed < m ? `${m}, ${directed} directed` : String(m)],
      ['Separate pieces', String(pieces)],
      ['Degrees', sorted.length > 1 && sorted[0] === sorted.at(-1) ? `all ${sorted[0]}` : sorted.length > 14 ? `${sorted[0]} to ${sorted.at(-1)}` : sorted.join(', ')],
      ['Independent cycles', String(m - n + pieces), 'The number of edges that can be cut before some piece falls apart.'],
      ['Two colours enough', twoColours ? 'Yes' : 'No', 'Can the nodes get two colours so that every edge joins different ones?'],
      ['Walk over every edge once', walk, `A walk enters and leaves each node in between, so at most two nodes can have an odd degree.${directed ? ' Directions are not looked at here.' : ''}`],
    ],
  };
}

/** The same for one node. */
export function describeNode(graph, id) {
  const names = new Set();
  let into = 0, out = 0;
  for (const { from, to, directed } of graph.edges) {
    if (from !== id && to !== id) continue;
    const other = graph.getNode(from === id ? to : from);
    names.add(other.label || 'no name');
    if (directed) { if (from === id) out++; if (to === id) into++; }
  }
  return [
    ['Degree', String(degrees(graph).get(id))],
    ['Joined to', [...names].join(', ') || 'nothing'],
    ...(into || out ? [['Edges in and out', `${into} in, ${out} out`]] : []),
  ];
}
