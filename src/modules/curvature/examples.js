/** Example documents, in the format described in modules/surfaces/examples.js. */
const SURFACE = 'surfaces.parametric';
const GREY = '#6f7f95';
const TURN = { uMin: '0', uMax: '2pi' };
const sphere = (radius) => ({ x: `${radius}*cos(v)*cos(u)`, y: `${radius}*cos(v)*sin(u)`, z: `${radius}*sin(v)`, ...TURN, vMin: '-pi/2', vMax: 'pi/2', color: GREY });

export const examples = [
  {
    title: 'Gauss–Bonnet: bend a sphere',
    about: 'Drag b. The curvature moves around, but its total stays 4π, because bending cannot change how a surface is connected.',
    parameters: { b: ['0.25', -0.4, 0.4] },
    objects: [
      { key: 's', type: SURFACE, name: 'Bent sphere', props: sphere('1.8(1 + b*cos(3u)*cos(v)^3)') },
      { type: 'curvature.map', name: 'Curvature', props: { surface: '@s' } },
    ],
  },
  {
    title: 'Where a cone hides its curvature',
    about: 'Every other point is flat, because paper rolls into a cone. All the curvature sits in the tip: 2π minus the angle of the paper.',
    parameters: { h: ['1.5', 0, 4] },
    objects: [
      { key: 's', type: SURFACE, name: 'Cone', props: { x: 'u*cos(v)', y: 'u*sin(v)', z: 'h*(1 - u/2)', uMin: '0', uMax: '2', vMin: '0', vMax: '2pi', color: GREY } },
      { type: 'curvature.map', name: 'Curvature', props: { surface: '@s', show: 'H' } },
    ],
  },
  {
    title: 'Curvature in every direction',
    about: 'Turn the yellow cut with s. Its curvature swings between k1 and k2, which it reaches at right angles to each other.',
    parameters: { s: ['0.6', 0, 3.1416] },
    objects: [
      { key: 's', type: SURFACE, name: 'Saddle', props: { x: 'u', y: 'v', z: '0.35u^2 - 0.2v^2', color: '#5aa3c9' } },
      { type: 'curvature.point', name: 'Curvature at a point', props: { surface: '@s', u: '0', v: '0', angle: 's' } },
    ],
  },
  {
    title: 'Straight lines on a sphere',
    about: 'Lengthen L. Curves that leave in different directions meet again on the far side, as meridians do at the pole.',
    parameters: { L: ['4', 0, 6.3] },
    objects: [
      { key: 's', type: SURFACE, name: 'Sphere', props: { ...sphere('2'), opacity: 0.6 } },
      { type: 'curvature.geodesic', name: 'Geodesics', props: { surface: '@s', u: '5.3', v: '0.3', angle: '0.3', spread: '2pi', count: 36, distance: 'L', front: true } },
    ],
  },
  {
    title: 'A hill bends straight lines',
    about: 'The curves leave one point close together and never turn, yet the hill makes them cross behind it. Gravity bends light in a similar way.',
    parameters: { h: ['1.6', 0, 3] },
    objects: [
      { key: 's', type: SURFACE, name: 'Hill', props: { x: 'u', y: 'v', z: 'h*exp(-(u^2 + v^2))', uMin: '-4', uMax: '4', vMin: '-3', vMax: '3', color: '#4fb39a' } },
      { type: 'curvature.geodesic', name: 'Geodesics', props: { surface: '@s', u: '-3.9', v: '0', angle: '0', spread: '0.7', count: 25, distance: '9' } },
    ],
  },
];
