import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ENVIRONMENTS, PRINT } from '../src/core/looks.js';
import { figureBlock, included, setWidth } from '../src/latex/source.js';
import { describe, describeNode } from '../src/nodes/describe.js';
import { nodeExamples } from '../src/nodes/examples.js';
import { addCompleteBipartite, addCompleteGraph, addCycle } from '../src/nodes/generators.js';
import { History } from '../src/nodes/history.js';
import { lookOn } from '../src/nodes/look.js';
import { checkGraph, emptyGraph, graphOf } from '../src/nodes/storage.js';
import { graphToTikz, naturalWidth } from '../src/nodes/tikz.js';

const at = { x: 0, y: 0 };
const made = (build) => { const graph = emptyGraph(); build(graph); return graph; };
const joined = (n, pairs, style) => made((graph) => { const ids = Array.from({ length: n }, (_, i) => graph.addNode(100 * i, 60 * (i % 2)).id); pairs.forEach(([a, b]) => graph.addEdge(ids[a], ids[b], style)); });
const fact = (graph, label) => describe(graph).rows.find(([name]) => name === label)[1];

test('well-known graphs are recognised', () => {
  const names = [
    [(g) => addCompleteGraph(g, 5, at), 'Complete graph K5'], [(g) => addCycle(g, 6, at), 'Cycle C6'], [(g) => addCompleteBipartite(g, 4, 2, at), 'Complete bipartite graph K2,4'],
    [(g) => addCompleteBipartite(g, 1, 4, at), 'Star with 4 arms'],
  ].map(([build, name]) => [describe(made(build)).name, name]);
  for (const [found, wanted] of names) assert.equal(found, wanted);
  assert.equal(describe(joined(4, [[0, 1], [1, 2], [2, 3]])).name, 'Path through 4 nodes');
  assert.equal(describe(joined(5, [[0, 1], [1, 2], [1, 3], [3, 4]])).name, 'Tree with 5 nodes');
  assert.equal(describe(joined(5, [[0, 1], [2, 3]])).name, 'Forest of 3 trees');
  assert.equal(describe(joined(3, [[0, 1], [0, 1], [1, 2]])).name, null); // two edges between one pair
  assert.equal(describe(joined(5, [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4]])).caption, 'A graph with 5 nodes and 5 edges');
});

test('facts about a graph', () => {
  const house = joined(5, [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3], [2, 4], [3, 4]]); // the house drawn in one stroke
  assert.equal(fact(house, 'Walk over every edge once'), 'Yes');
  assert.equal(fact(joined(4, [[0, 1], [1, 0], [2, 3]]), 'Walk over every edge once'), 'No'); // even degrees but two pieces
  assert.equal(fact(joined(3, [[0, 1], [1, 2], [2, 0]]), 'Walk over every edge once'), 'Yes, back to its start');
  assert.equal(fact(made((g) => addCompleteBipartite(g, 3, 3, at)), 'Two colours enough'), 'Yes');
  const loop = joined(2, [[0, 0], [0, 1]], { directed: true });
  assert.equal(fact(loop, 'Two colours enough'), 'No');
  assert.deepEqual(describeNode(loop, loop.nodes[0].id), [['Degree', '3'], ['Joined to', '1, 2'], ['Edges in and out', '1 in, 2 out']]);
});

test('files are read back as they were, and nonsense is left out', () => {
  for (const { build } of nodeExamples) {
    const snapshot = JSON.parse(JSON.stringify(made(build).snapshot()));
    assert.deepEqual(checkGraph(snapshot), snapshot);
  }
  const checked = checkGraph({
    nodes: [{ id: 4, x: 0, y: 0, label: 'abcdef', radius: 500, fill: 'url(x)' }, { id: 4, x: 1, y: 1 }, { id: 7, x: NaN, y: 0 }, { id: 9, x: 5, y: 5, label: 7 }, null],
    edges: [{ id: 1, from: 4, to: 9, color: '#ff0000', label: 'ok' }, { id: 2, from: 4, to: 7 }, { id: 3, from: 4, to: 9, curve: 'no' }],
    marks: [{ points: [{ x: 1, y: 'a' }] }, 5], fills: [{ sig: [99] }], nextNodeId: 'x',
  });
  assert.deepEqual(checked.nodes.map(({ label, radius, fill }) => [label, radius, fill]), [['abc', 80, '#ffffff'], ['', 16, '#ffffff']]);
  assert.deepEqual(checked.edges.map(({ label, color }) => [label, color]), [['ok', '#ff0000'], ['', '#222222']]);
  assert.equal(checked.marks.length + checked.fills.length, 0);
  assert.deepEqual(checkGraph(undefined).nodes, []);
});

test('undo, and an edge that is turned around keeps its place', () => {
  const graph = joined(2, [[0, 1]]), history = new History(graph), [edge] = graph.edges;
  graph.bendEdge(edge.id, { x: 40, y: 90 });
  const middle = graph.edgeMiddle(edge);
  history.run(() => graph.reverseEdge(edge.id));
  assert.deepEqual(graph.edgeMiddle(graph.edges[0]), middle);
  assert.deepEqual([graph.edges[0].from, graph.edges[0].to], [graph.nodes[1].id, graph.nodes[0].id]);
  history.undo();
  assert.equal(graph.edges[0].from, graph.nodes[0].id);
  history.clear();
  assert.equal(history.canUndo || history.canRedo, false);
});

test('TikZ code', () => {
  const graph = joined(2, [[0, 1]]);
  graph.updateNode(graph.nodes[0].id, { label: 'α_%' });
  const code = graphToTikz(graph, { scale: 1 });
  assert.match(code, /^\\begin\{tikzpicture\}/);
  assert.match(code, /\{\\ensuremath\{\\alpha\}\\_\\%\};/);
  assert.match(graphToTikz(graph), /^\\scalebox\{0\.4\}/);
  assert.equal(graphToTikz(emptyGraph()), '');
  assert.ok(Math.abs(naturalWidth(graphOf(graph.snapshot())) - 132 / 40) < 1e-9);
});

test('a drawn graph in the text has a width like a picture', () => {
  const text = `\\begin{document}\n${figureBlock('graph-1', 'One')}\n${figureBlock('graph-2', 'Two', { drawn: true, share: 0.35 })}\n% ${'\\input{graph-3}'}\n\\end{document}`;
  assert.deepEqual(included(text).map(({ name, width, drawn }) => [name, width, drawn]), [['graph-1', 0.7, false], ['graph-2', 0.35, true]]);
  const [{ from, to, insert }] = setWidth(text, 'graph-2', 0.5);
  assert.equal(insert, '\\resizebox{0.5\\textwidth}{!}{\\input{graph-2}}');
  assert.equal(included(text.slice(0, from) + insert + text.slice(to))[1].width, 0.5);
});

test('black and white change places on a dark ground, and colours can be picked back', () => {
  for (const environment of [...ENVIRONMENTS, PRINT]) {
    const look = lookOn(environment);
    for (const color of ['#ffffff', '#222222', '#000000', '#e03131']) assert.equal(look.store(look.paint(color)), color);
    assert.equal(look.paint('#e03131'), '#e03131');
    assert.notEqual(look.paint('#222222'), look.paint('#ffffff'));
  }
  assert.equal(lookOn(PRINT).paint('#222222'), '#222222');
});
