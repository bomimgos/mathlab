/** Reading a graph from a file. Everything from outside is checked before it is used. */
import { Graph, LINE_TYPES, LINE_WIDTHS } from './model.js';
import { theme } from './theme.js';

const MOST = { nodes: 2000, edges: 10_000, marks: 2000, fills: 2000, points: 20_000 };
const FAR = 1e6;
const isId = (x) => Number.isSafeInteger(x) && x > 0;
const isNumber = (x) => typeof x === 'number' && Math.abs(x) <= FAR; // also turns away NaN
const isColor = (x) => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x);
const list = (x, most) => (Array.isArray(x) ? x.slice(0, most) : []);
const between = (x, low, high, otherwise) => (isNumber(x) ? Math.max(low, Math.min(high, x)) : otherwise);

/** A graph without anything in it, with the usual colours and sizes. */
export const emptyGraph = () => new Graph({
  node: { radius: theme.node.radius, fill: theme.node.fill, stroke: theme.node.stroke },
  edge: { color: theme.edge.color, lineType: theme.edge.defaultLineType, width: theme.edge.defaultWidth, directed: theme.edge.defaultDirected },
  layout: theme.edge.layout,
});

/** Turn what `snapshot()` gave, or anything else, into a snapshot that is safe to restore. Parts that make no sense are left out. */
export function checkGraph(saved) {
  // The model knows the rules for sizes, colours and labels, so everything goes through it once.
  const graph = emptyGraph();
  const nodes = new Map(), edges = new Map();
  graph.batch(() => {
    for (const node of list(saved?.nodes, MOST.nodes)) {
      if (!isId(node?.id) || nodes.has(node.id) || !isNumber(node.x) || !isNumber(node.y)) continue;
      const { id } = graph.addNode(node.x, node.y);
      const { radius, fill, stroke } = node;
      graph.updateNode(id, { label: typeof node.label === 'string' ? node.label : '', ...(isNumber(radius) && { radius }), ...(isColor(fill) && { fill }), ...(isColor(stroke) && { stroke }) });
      nodes.set(node.id, id);
    }
    for (const edge of list(saved?.edges, MOST.edges)) {
      if (!isId(edge?.id) || edges.has(edge.id) || !nodes.has(edge.from) || !nodes.has(edge.to)) continue;
      const { color, lineType, width, directed, curve, label } = edge;
      const added = graph.addEdge(nodes.get(edge.from), nodes.get(edge.to), {
        ...(isColor(color) && { color }), ...(LINE_TYPES.includes(lineType) && { lineType }), ...(LINE_WIDTHS.includes(width) && { width }),
        directed: directed === true, curve: curve && typeof curve === 'object' ? curve : null, label,
      });
      if (added) edges.set(edge.id, added.id);
    }
    let points = 0;
    for (const mark of list(saved?.marks, MOST.marks)) {
      const kept = list(mark?.points, MOST.points - points).filter((p) => isNumber(p?.x) && isNumber(p?.y));
      points += kept.length;
      graph.addMark(kept, { kind: mark?.kind, width: mark?.width, color: isColor(mark?.color) ? mark.color : undefined, opacity: mark?.opacity });
    }
    for (const fill of list(saved?.fills, MOST.fills)) {
      const { sig, anchor, color, opacity } = fill ?? {};
      if (!Array.isArray(sig) || !sig.length || !sig.every((id) => edges.has(id)) || !Array.isArray(anchor?.nodes) || !anchor.nodes.every((id) => nodes.has(id)) || !isNumber(anchor.dx) || !isNumber(anchor.dy)) continue;
      graph.addFill({ sig: sig.map((id) => edges.get(id)), anchor: { nodes: anchor.nodes.map((id) => nodes.get(id)), dx: anchor.dx, dy: anchor.dy } }, { color, opacity });
    }
  });
  return graph.snapshot();
}

/** The place and zoom of the camera, or null. */
export const checkView = (view) => (isNumber(view?.x) && isNumber(view?.y) ? { x: view.x, y: view.y, scale: between(view.scale, 0.1, 10, 1) } : null);

/** A graph object that holds a snapshot. */
export function graphOf(snapshot) {
  const graph = emptyGraph();
  graph.restore(snapshot);
  return graph;
}
