/** Example documents, in the format described in modules/surfaces/examples.js. */
const POLYTOPE = 'dimensions.polytope', SURFACE = 'dimensions.surface';
const TURN = { uMin: '0', uMax: '2pi', vMin: '0', vMax: '2pi' };

export const examples = [
  {
    title: 'A cube in four dimensions',
    about: 'Pull the shape itself to turn it through the fourth dimension, or drag beside it to look around. All edges are equally long: only the shadow stretches them.',
    parameters: {},
    objects: [{ type: POLYTOPE, name: 'Tesseract', props: { family: 'cube', xw: '0.5', yw: '0.25' } }],
  },
  {
    title: 'Two turns at once',
    about: 'Drag t. In four dimensions a shape can turn in two planes that share only a point, so no direction stays still.',
    parameters: { t: ['0.6', 0, 6.2832] },
    objects: [{ type: POLYTOPE, name: '24-cell', props: { family: 'cell24', xy: 't', zw: 't', xw: '0', yw: '0' } }],
  },
  {
    title: 'A tesseract passes through space',
    about: 'Drag s from right to left. It is like watching a cube fall through a flat world, one dimension higher. Corner first, the slice grows from a point to a tetrahedron, to an octahedron in the middle, and back.',
    parameters: { s: ['0.4', -0.98, 0.98] },
    objects: [
      { key: 'p', type: POLYTOPE, name: 'Tesseract', props: { family: 'cube' }, visible: false },
      { type: 'dimensions.slice', name: 'Slice', props: { source: '@p', along: 'corner', position: 's', opacity: 0.85 } },
    ],
  },
  {
    title: 'Eight cubes make a tesseract',
    about: 'Change c from 1 to 8. Each filled shape is an ordinary cube, squeezed by the shadow just as the far faces of a drawn cube are.',
    parameters: { c: ['1', 1, 8] },
    objects: [{ type: POLYTOPE, name: 'Tesseract', props: { family: 'cube', cell: 'c', xw: '0.15', yw: '0.1' } }],
  },
  {
    title: 'The 120-cell',
    about: 'Its 120 cells are dodecahedra, three around every edge. Three of them leave a gap in our space, and that gap is what lets it bend into the fourth dimension.',
    parameters: {},
    objects: [{ type: POLYTOPE, name: '120-cell', props: { family: 'cell120', xw: '0', yw: '0', eye: '1.6', cell: '1' } }],
  },
  {
    title: 'A flat torus',
    about: 'A square with opposite sides joined, without any stretching. That needs four dimensions. Drag t and its inside becomes its outside.',
    parameters: { t: ['0.5', 0, 6.2832] },
    objects: [{ type: SURFACE, name: 'Flat torus', props: { x: '1.4cos(u)', y: '1.4sin(u)', z: '1.4cos(v)', w: '1.4sin(v)', ...TURN, xw: 't', yw: '0', eye: '2.4' } }],
  },
  {
    title: 'A Klein bottle that never crosses itself',
    about: 'Where the shadow crosses itself, the two sheets have different colours. Colour is w, so they pass each other in the fourth dimension.',
    parameters: { t: ['0', -1.5, 1.5] },
    objects: [{ type: SURFACE, name: 'Klein bottle', props: { x: '(1.6 + 0.8cos(v))cos(u)', y: '(1.6 + 0.8cos(v))sin(u)', z: '0.8sin(v)cos(u/2)', w: '0.8sin(v)sin(u/2)', ...TURN, xw: '0', yw: '0', zw: 't', projection: 'parallel' } }],
  },
  {
    title: 'The whole graph of z²',
    about: 'A complex function takes two numbers to two numbers, so its graph lives in four dimensions. Turn it with t, from the real part of z² to the imaginary part.',
    parameters: { t: ['0', 0, 1.5708] },
    objects: [{ type: SURFACE, name: 'Graph of z²', props: { x: 'u*cos(v)', y: 'u*sin(v)', z: 'u^2*cos(2v)', w: 'u^2*sin(2v)', uMin: '0', uMax: '1.5', vMin: '0', vMax: '2pi', xw: '0', yw: '0', zw: 't', projection: 'parallel' } }],
  },
];
