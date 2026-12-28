/** Starting points for the 2D calculator. `lines` are typed in as they stand; parameters become sliders. */
export const planeExamples = [
  {
    title: 'A wave with sliders', about: 'Amplitude, frequency and phase, each with a slider',
    parameters: { a: ['2', 0, 5], b: ['1.5', 0, 6], c: ['0', -3.14, 3.14] },
    lines: [{ line: 'y = a sin(b x + c)' }, { line: 'y = a', style: 'dashed', width: 1.5 }],
  },
  {
    title: 'Slope of a curve', about: 'A cubic, its derivative and a tangent line to drag',
    parameters: {},
    lines: [{ line: 'f(x) = x^3/4 - 2x', key: 'f' }, { line: "y = f'(x)", style: 'dashed' }],
    objects: [{ type: 'plane.tangent', name: 'Tangent line', props: { curve: '@f', at: '-2.5' } }],
  },
  {
    title: 'Rectangles become an integral', about: 'Raise n and watch the sum close in on the area',
    parameters: {},
    lines: [{ line: 'f(x) = 4 - x^2/4 + sin(2x)', key: 'f' }],
    objects: [{ type: 'plane.area', name: 'Area', props: { curve: '@f', from: '-3', to: '3', method: 'left', count: 12 } }],
  },
  {
    title: 'Conics and regions', about: 'Equations in x and y, and inequalities',
    parameters: { k: ['3', 0.5, 6] },
    lines: [{ line: 'x^2/9 + y^2/4 = 1' }, { line: 'x^2 - y^2 = k' }, { line: '1 < (x-4)^2 + (y-3)^2 < 3' }, { line: 'y < -4 - x/4' }],
  },
  {
    title: 'Polar and parametric', about: 'A rose from r = …, and a curve drawn by a moving point',
    parameters: { n: ['5', 1, 9] },
    lines: [{ line: 'r = 4 cos(n θ)' }, { line: '(5cos(3t), 5sin(2t))', width: 1.5 }],
  },
  {
    title: 'Triangle with corners to drag', about: 'Points, joined by lines',
    parameters: {},
    lines: [{ line: '(-3, -2), (4, -1), (1, 4), (-3, -2)', join: true, width: 2.5 }, { line: 'x^2 + y^2 = 25', style: 'dotted', width: 1.5 }],
  },
];
