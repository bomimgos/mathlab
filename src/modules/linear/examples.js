/** Example documents, in the format described in modules/surfaces/examples.js. */
const matrix = (rows, more = {}) => ({
  key: 'm', type: 'linear.matrix', name: 'A',
  props: { ...Object.fromEntries(rows.flatMap((row, i) => row.map((x, j) => [`m${i + 1}${j + 1}`, String(x)]))), ...more },
});
const sphere = {
  key: 's', type: 'surfaces.parametric', name: 'Unit sphere',
  props: { x: 'cos(v)*cos(u)', y: 'cos(v)*sin(u)', z: 'sin(v)', uMin: '0', uMax: '2pi', vMin: '-pi/2', vMax: 'pi/2', color: '#677fa0', opacity: 0.25 },
};
const image = { key: 'i', type: 'linear.transformedSurface', name: 'Image of the sphere', props: { surface: '@s', matrix: '@m', color: '#02b999' } };

export const examples = [
  {
    title: 'Sphere to ellipsoid',
    about: 'A symmetric matrix stretches along perpendicular directions: its eigenvectors are the axes of the ellipsoid.',
    parameters: { s: ['1', 0, 1] },
    objects: [
      sphere, matrix([[1.6, 0.6, 0], [0.6, 1.2, 0.3], [0, 0.3, 0.7]], { amount: 's', box: false }), image,
      { type: 'surfaces.tangentPlane', name: 'Tangent plane', props: { surface: '@i', u: '5.6', v: '0.5', size: 1.2 } },
    ],
  },
  {
    title: 'Shear',
    about: 'All three eigenvalues are 1, but the vectors left alone fill only a plane. Volume does not change.',
    parameters: { k: ['1', -2, 2] },
    objects: [matrix([[1, 0, 'k'], [0, 1, 0], [0, 0, 1]])],
  },
  {
    title: 'Rotation with stretching',
    about: 'One real eigenvector, the axis. In the violet plane every direction turns, so its eigenvalues are complex.',
    parameters: { a: ['0.8', 0, 3.14] },
    objects: [matrix([['cos(a)', '-sin(a)', 0], ['sin(a)', 'cos(a)', 0], [0, 0, 1.5]])],
  },
  {
    title: 'Reflection through collapse',
    about: 'Drag s from 0 to 1. The determinant ends negative, so the cube has to pass through volume 0 on the way.',
    parameters: { s: ['0.3', 0, 1] },
    objects: [matrix([[1, 0, 0], [0, 1, 0], [0, 0, -1]], { amount: 's' })],
  },
];
