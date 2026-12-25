/**
 * Example documents. Formulas are ordinary user input: opening one creates the same objects a person
 * could type. A property written as '@key' refers to the example's object with that key.
 */
const TURN = { uMin: '0', uMax: '2pi' };
const SURFACE = 'surfaces.parametric';
const plane = (u, v, size = 1.6) => ({ type: 'surfaces.tangentPlane', name: 'Tangent plane', props: { surface: '@s', u, v, size } });

export const examples = [
  {
    title: 'Torus',
    about: 'Positive curvature outside, negative inside, and exactly zero in total.',
    parameters: { R: ['2', 0.5, 4], a: ['0.8', 0.1, 2] },
    objects: [
      { key: 's', type: SURFACE, name: 'Torus', props: { x: '(R + a*cos(v))*cos(u)', y: '(R + a*cos(v))*sin(u)', z: 'a*sin(v)', ...TURN, vMin: '0', vMax: '2pi' } },
      plane('5.4', '0.9'),
    ],
  },
  {
    title: 'Sphere',
    about: 'Drag the plane to a pole: the sphere is smooth there, but this parametrization is not.',
    parameters: { R: ['2', 0.2, 4] },
    objects: [
      { key: 's', type: SURFACE, name: 'Sphere', props: { x: 'R*cos(v)*cos(u)', y: 'R*cos(v)*sin(u)', z: 'R*sin(v)', ...TURN, vMin: '-pi/2', vMax: 'pi/2', color: '#d9705f' } },
      plane('5.2', '0.5'),
    ],
  },
  {
    title: 'Helicoid to catenoid',
    about: 'Drag s from 0 to 1.57. The surface bends, but no length on it changes: watch K stay the same.',
    parameters: { s: ['0.5', 0, 1.5708] },
    objects: [
      {
        key: 's', type: SURFACE, name: 'Associate family',
        props: {
          x: 'cos(s)*sinh(v)*sin(u) + sin(s)*cosh(v)*cos(u)',
          y: '-cos(s)*sinh(v)*cos(u) + sin(s)*cosh(v)*sin(u)',
          z: 'u*cos(s) + v*sin(s)',
          uMin: '-pi', uMax: 'pi', vMin: '-1.5', vMax: '1.5', color: '#4fb39a',
        },
      },
      plane('-0.8', '0.5'),
    ],
  },
  {
    title: 'Möbius strip',
    about: 'One side only: follow the coloured side once around and you arrive on the grey one.',
    parameters: { d: ['0.8', 0.1, 1.5] },
    objects: [
      { key: 's', type: SURFACE, name: 'Möbius strip', props: { x: '(2 + v*cos(u/2))*cos(u)', y: '(2 + v*cos(u/2))*sin(u)', z: 'v*sin(u/2)', ...TURN, vMin: '-d', vMax: 'd', color: '#b07ad9' } },
      plane('5.5', '0', 1.2),
    ],
  },
  {
    title: 'Saddle',
    about: 'The tangent plane cuts through the surface, which is what negative curvature looks like.',
    parameters: { a: ['0.4', -1, 1] },
    objects: [
      { key: 's', type: SURFACE, name: 'Saddle', props: { x: 'u', y: 'v', z: 'a*(u^2 - v^2)', color: '#5aa3c9' } },
      plane('0', '0', 2.6),
    ],
  },
  {
    title: 'Ripple',
    about: 'The graph of a height function, z = f(x, y), written as a parametric surface.',
    parameters: { k: ['3', 0.5, 8], h: ['0.6', 0, 1.5] },
    objects: [
      { key: 's', type: SURFACE, name: 'Ripple', props: { x: 'u', y: 'v', z: 'h*cos(k*sqrt(u^2 + v^2))*exp(-0.25*(u^2 + v^2))', uMin: '-3', uMax: '3', vMin: '-3', vMax: '3', color: '#d6904a', resolution: 160 } },
      plane('1.5', '-1.4'),
    ],
  },
  {
    title: 'Klein bottle',
    about: 'The figure-eight immersion: closed, one-sided, and forced to cross itself in three dimensions.',
    parameters: { r: ['2.4', 2, 4] },
    objects: [
      {
        key: 's', type: SURFACE, name: 'Klein bottle',
        props: {
          x: '(r + cos(u/2)*sin(v) - sin(u/2)*sin(2v))*cos(u)', y: '(r + cos(u/2)*sin(v) - sin(u/2)*sin(2v))*sin(u)',
          z: 'sin(u/2)*sin(v) + cos(u/2)*sin(2v)', ...TURN, vMin: '0', vMax: '2pi', color: '#c96a94', resolution: 160,
        },
      },
    ],
  },
];
