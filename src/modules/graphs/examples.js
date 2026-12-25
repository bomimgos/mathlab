/** Example documents, in the format described in modules/surfaces/examples.js. */
const SOLID = 'graphs.solid', GRAPH = 'graphs.family';

export const examples = [
  {
    title: 'Euler’s formula on paper',
    about: 'Drag t to cut a dodecahedron open and lay it flat. The folds join its faces into a tree and the cuts join its corners into one, which proves V − E + F = 2.',
    parameters: { t: ['0.35', 0, 1] },
    objects: [
      { key: 's', type: SOLID, name: 'Dodecahedron', props: { shape: 'dodecahedron', size: '1.6' }, visible: false },
      { type: 'graphs.net', name: 'Paper model', props: { source: '@s', amount: 't' } },
    ],
  },
  {
    title: 'From a cube to its dual',
    about: 'Drag t to cut the corners off. At 0.5 the cuts meet, and at 1 every face has shrunk to a corner: the cube has become an octahedron.',
    parameters: { t: ['0.3', 0, 1] },
    objects: [
      { key: 's', type: SOLID, name: 'Cube', props: { shape: 'cube', size: '2.4', opacity: 0.12 } },
      { type: 'graphs.cut', name: 'Cut cube', props: { source: '@s', amount: 't' } },
    ],
  },
  {
    title: 'Missing angles',
    about: 'A flat ring of paper around a corner would need 360°. What is missing is curvature. Change n: the gaps add up to 720° every time.',
    parameters: { n: ['5', 3, 12] },
    objects: [{ type: SOLID, name: 'Antiprism', props: { shape: 'antiprism', n: 'n', angles: true, opacity: 0.9 } }],
  },
  {
    title: 'A skin around points',
    about: 'Drag n to add random points. The hull changes only when a point lands outside it, which happens less and less often.',
    parameters: { n: ['40', 4, 200] },
    objects: [{ type: 'graphs.hull', name: 'Convex hull', props: { cloud: 'ball', count: 'n', size: '2.2', opacity: 0.6 } }],
  },
  {
    title: 'A random graph grows together',
    about: 'Raise p. Around p = 1/n = 0.0125, where a vertex has one neighbour on average, small pieces suddenly join into one large piece.',
    parameters: { p: ['0.016', 0, 0.05] },
    objects: [{ type: GRAPH, name: 'Random graph', props: { family: 'random', n: '80', p: 'p', layout: 'sphere', numbers: false } }],
  },
  {
    title: 'Shortest path on a football',
    about: 'Drag t to watch the search spread, then drag the green or the red dot along the corners.',
    parameters: { t: ['1', 0, 1] },
    objects: [
      { key: 's', type: SOLID, name: 'Football', props: { shape: 'football', size: '2.2', opacity: 0.85 } },
      { type: 'graphs.run', name: 'Shortest path', props: { source: '@s', algorithm: 'dijkstra', start: '55', goal: '17', progress: 't', labels: false } },
    ],
  },
  {
    title: 'A graph finds its own shape',
    about: 'Only the list of 90 edges goes in, without any places. The three slowest vibrations, used as x, y and z, bring the football back. Show the original to compare.',
    parameters: {},
    objects: [
      { key: 's', type: SOLID, name: 'Football', props: { shape: 'football', size: '2.5', opacity: 0.4 }, visible: false },
      { type: 'graphs.layout', name: 'From its edges', props: { source: '@s', layout: 'spectral', show: 'vibration', numbers: false } },
    ],
  },
  {
    title: 'The shortest tree',
    about: 'Drag t. Kruskal’s method takes the shortest edge left, unless it closes a loop. Being greedy at every step gives the best tree of all.',
    parameters: { t: ['0.5', 0, 1] },
    objects: [
      { key: 'g', type: GRAPH, name: 'Random graph', props: { family: 'random', n: '24', p: '0.25', numbers: false } },
      { type: 'graphs.run', name: 'Shortest tree', props: { source: '@g', algorithm: 'spanning', progress: 't' } },
    ],
  },
];
