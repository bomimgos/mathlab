/** Example documents, in the format described in modules/surfaces/examples.js. */
const inverseSquare = (axis) => `q*${axis}/(x^2 + y^2 + z^2)^1.5`;

export const examples = [
  {
    title: 'Gauss: flux of a point charge',
    about: 'Move the sphere with d. The flux stays 4πq until the charge at the origin is outside, and then it is 0.',
    parameters: { d: ['0.6', -3, 3], q: ['1', -2, 2] },
    objects: [
      { key: 'f', type: 'fields.vector', name: 'Point charge', props: { P: inverseSquare('x'), Q: inverseSquare('y'), R: inverseSquare('z'), reach: 3, nx: 7, ny: 7, nz: 3 } },
      { key: 's', type: 'surfaces.parametric', name: 'Sphere', props: { x: 'd + 1.2cos(v)*cos(u)', y: '1.2cos(v)*sin(u)', z: '1.2sin(v)', uMin: '0', uMax: '2pi', vMin: '-pi/2', vMax: 'pi/2', color: '#677fa0' } },
      { type: 'fields.flux', name: 'Flux', props: { field: '@f', surface: '@s', arrows: 10, opacity: 0.85 } },
    ],
  },
  {
    title: 'Stokes: one edge, many surfaces',
    about: 'Change h. The surface bulges but its edge stays, and so does the flux of the curl.',
    parameters: { h: ['1.5', -2, 2.5] },
    objects: [
      { key: 'f', type: 'fields.vector', name: 'Swirl', props: { P: '-y + z*x', Q: 'x + z', R: 'x*y/2', nx: 7, ny: 7, nz: 1 } },
      { key: 's', type: 'surfaces.parametric', name: 'Dome', props: { x: '1.5u*cos(v)', y: '1.5u*sin(v)', z: 'h*(1 - u^2)', uMin: '0', uMax: '1', vMin: '0', vMax: '2pi', color: '#677fa0' } },
      { type: 'fields.flux', name: 'Flux', props: { field: '@f', surface: '@s', arrows: 9 } },
    ],
  },
  {
    title: 'Gradient and level surfaces',
    about: 'The gradient always leaves a level surface at a right angle. Drag c through 0: two pieces join into one.',
    parameters: { c: ['0.6', -1.5, 1.5] },
    objects: [
      { key: 's', type: 'fields.scalar', name: 'f', props: { f: 'x^2 + y^2 - z^2' } },
      { type: 'fields.gradient', name: 'Gradient of f', props: { source: '@s', nx: 6, ny: 6, nz: 5 } },
      { type: 'fields.level', name: 'Level surface', props: { source: '@s', level: 'c' } },
    ],
  },
  {
    title: 'Divergence and curl of a drop',
    about: 'a makes the drop grow, b makes it spin, and s stretches it one way and squeezes it the other. Drag the white dot too.',
    parameters: { a: ['0.4', -1, 1], b: ['1', -3, 3], s: ['0', -1, 1] },
    objects: [
      { key: 'f', type: 'fields.vector', name: 'Flow', props: { P: '(a + s)*x - b*y', Q: 'b*x + (a - s)*y', R: 'a*z', nx: 9, ny: 9, nz: 1 } },
      { type: 'fields.flow', name: 'Flow lines', props: { field: '@f', count: 6, time: '2.5', reach: 4, x: '-0.3', y: '0', z: '0', x2: '-1.5' } },
      { type: 'fields.probe', name: 'Drop', props: { field: '@f', x: '1.2', y: '0.5', z: '0', time: '0.8' } },
    ],
  },
  {
    title: 'Lorenz system',
    about: 'Eight lines start almost together and end far apart. The divergence is a negative constant, so every drop shrinks to nothing.',
    parameters: { T: ['12', 0, 20] },
    objects: [
      { key: 'f', type: 'fields.vector', name: 'Lorenz field', props: { P: '10(y - x)', Q: 'x*(28 - 10(z + 2.5)) - y', R: '10x*y - 8/3*(z + 2.5)', reach: 2.5, nx: 5, ny: 5, nz: 5 } },
      { type: 'fields.flow', name: 'Flow lines', props: { field: '@f', count: 8, time: 'T', reach: 20, x: '0.1', y: '0', z: '-0.5', x2: '0.101', y2: '0', z2: '-0.5', heads: false } },
    ],
  },
];
