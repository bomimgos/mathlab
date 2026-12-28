/** One line of the 2D calculator: whatever a person types, and how it is drawn. */
import { features, crossings, ExplicitCurve, PathCurve, Region } from '../../math/plot.js';
import { parseRelation } from '../../math/relation.js';
import { Program } from '../../math/program.js';
import { differentiate, formulaSize, fromTree, num, pow, prod } from '../../math/symbolic.js';
import { movable, rounded } from './drag.js';

export const DASHES = { solid: null, dashed: [9, 6], dotted: [0.1, 5.5] };

function compute({ line: relation, from, to, parameters }) {
  const names = Object.keys(parameters), values = Object.values(parameters);
  const constant = (tree) => new Program([tree], [], names).at([], values)[0][0];
  const value = { kind: relation.kind, relation, parameters, curve: null, points: null, number: null };
  switch (relation.kind) {
    case 'curve': value.curve = new ExplicitCurve(relation, parameters); break;
    case 'define': // a function of one input is also a graph, whatever its input is called
      if (relation.inputs.length === 1) value.curve = new ExplicitCurve({ ...relation, along: 'x', variable: relation.inputs[0] }, parameters);
      break;
    case 'polar': value.curve = new PathCurve({ r: relation.tree, conditions: relation.conditions }, [from, to], parameters); break;
    case 'path': value.curve = new PathCurve(relation, [from, to], parameters); break;
    case 'region': value.curve = new Region(relation, parameters); break;
    case 'points': value.points = relation.points.map((point) => point.map(constant)); break;
    case 'number': case 'assign': value.number = constant(relation.tree); break;
    default: throw new Error(`Unknown kind of line ${relation.kind}`);
  }
  if (value.points && !value.points.some((point) => point.every(Number.isFinite))) throw new Error('This point has no finite coordinates here');
  return value;
}

function kindOf({ line }) {
  try { return parseRelation(line); } catch { return null; }
}

const midpoint = (line) => { const i = 2 * Math.floor(line.length / 4); return [line[i], line[i + 1]]; };

/** Pictures are lists of lines, areas, dots and texts in the units of the plane; src/plane draws them. */
function picture({ object: { props, name }, value, window, selected }) {
  const { color, style, fill, label } = props;
  const width = props.width + (selected ? 1 : 0);
  const dash = DASHES[style];
  const text = (x, y) => (label.trim() ? [{ type: 'text', x, y, text: label.trim(), dx: 9, dy: -11, color }] : []);
  if (value.points) {
    const points = value.points.filter((point) => point.every(Number.isFinite));
    return [
      ...(props.join && points.length > 1 ? [{ type: 'line', lines: [Float64Array.from(points.flat())], color, width, dash }] : []),
      ...points.map(([x, y]) => ({ type: 'dot', x, y, radius: props.width * 1.2 + 2 + (selected ? 1 : 0), color, name })),
      ...text(...points[0]),
    ];
  }
  const { curve } = value;
  if (!curve) return [];
  if (curve instanceof Region) {
    const { lines, areas } = curve.outline(window);
    return [
      ...(areas.length ? [{ type: 'area', areas, color, alpha: fill }] : []),
      { type: 'line', lines, color, width, dash: !curve.equation && curve.strict ? DASHES.dashed : dash },
      ...(lines.length ? text(...midpoint(lines[0])) : []),
    ];
  }
  const lines = curve.lines(window);
  const areas = curve.areas?.(window, lines) ?? [];
  const inView = lines.flatMap((line) => { const [x, y] = midpoint(line); return x > window.x0 && x < window.x1 && y > window.y0 && y < window.y1 ? [[x, y]] : []; })[0];
  return [
    ...(areas.length ? [{ type: 'area', areas, color, alpha: fill }] : []),
    { type: 'line', lines, color, width, dash: curve.strict ? DASHES.dashed : dash },
    ...(inView ? text(...inView) : []),
  ];
}

/** Points that can be dragged, each with the changes that a move makes. */
function handles({ object, value, document }) {
  if (value.kind !== 'points') return [];
  const text = object.props.line;
  return value.relation.points.flatMap((trees, i) => {
    const ways = trees.map((tree) => movable(document, tree, text.slice(tree.start, tree.end)));
    if (!ways.some(Boolean)) return [];
    const [x, y] = value.points[i];
    return [{
      x, y,
      move(to, unitsPerPixel) {
        const edits = [];
        let line = text;
        // The later number first, so that the place of the other one does not move.
        [1, 0].forEach((axis) => {
          const next = rounded(to[axis], unitsPerPixel), way = ways[axis], tree = trees[axis];
          if (way?.parameter) edits.push({ id: way.parameter, patch: { value: next } });
          else if (way) line = line.slice(0, tree.start) + next + line.slice(tree.end);
        });
        if (line !== text) edits.push({ id: object.id, patch: { line } });
        return edits;
      },
    }];
  });
}

const FEATURE = { zero: 'Zero', start: 'On the axis', maximum: 'Maximum', minimum: 'Minimum', crossing: 'Crossing' };

/** What can be read off a line in the current window: `others` are the curves it may cross. */
export function landmarks(value, window, others) {
  if (!(value.curve instanceof ExplicitCurve)) return [];
  return [...features(value.curve, window), ...others.flatMap((other) => crossings(value.curve, other, window))];
}

const LONGEST = 60;
const MOST = 8;

function slopes(value) {
  const { relation, curve } = value;
  if (curve instanceof ExplicitCurve) {
    const slope = differentiate(fromTree(relation.tree), curve.variable);
    const label = relation.kind === 'define' ? `${relation.name}′(${relation.inputs[0]})` : curve.along === 'x' ? 'dy/dx' : 'dx/dy';
    return [{ label, formula: slope }];
  }
  if (curve instanceof Region && curve.equation) { // F(x, y) = 0 gives F_x + F_y dy/dx = 0
    const f = fromTree(curve.trees[0]);
    return [{ label: 'dy/dx', formula: prod(num(-1), differentiate(f, 'x'), pow(differentiate(f, 'y'), num(-1))) }];
  }
  return [];
}

function readouts(value, { window, others = [] } = {}) {
  const rows = [];
  if (value.number !== null) rows.push({ label: 'Value', value: value.number });
  if (value.points) value.points.forEach((point, i) => rows.push({ label: value.points.length > 1 ? `Point ${i + 1}` : 'Point', value: point }));
  try { rows.push(...slopes(value).filter(({ formula }) => formulaSize(formula) <= LONGEST)); } catch { /* some functions have no formula for their slope */ }
  if (window) {
    const found = landmarks(value, window, others);
    for (const { kind, x, y } of found.slice(0, MOST)) rows.push({ label: FEATURE[kind], value: [x, y] });
    if (found.length > MOST) rows.push({ label: 'More', value: `${found.length - MOST} in view` });
  }
  return rows;
}

export const expression = {
  type: 'plane.expression',
  title: 'Expression',
  valueKind: 'curve',
  home: 'plane',
  describe: ({ line }) => line.trim() || 'Empty line',
  props: {
    line: { kind: 'relation', label: 'Expression', default: '' },
    color: { kind: 'color', label: 'Colour', default: '#518bfe', display: true, group: 'Look' },
    width: { kind: 'number', label: 'Thickness', default: 2.5, min: 0.5, max: 12, step: 0.5, display: true, group: 'Look' },
    style: { kind: 'enum', label: 'Line', default: 'solid', options: [['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']], display: true, group: 'Look' },
    fill: { kind: 'number', label: 'Shading', default: 0.22, min: 0, max: 1, step: 0.05, display: true, group: 'Look' },
    join: { kind: 'bool', label: 'Join points', default: false, display: true, group: 'Look' },
    label: { kind: 'text', label: 'Label', default: '', display: true, group: 'Look' },
    from: { kind: 'expr', label: 'From', default: '0', group: 'Range' },
    to: { kind: 'expr', label: 'To', default: '2pi', group: 'Range' },
  },
  uses(props) {
    const relation = kindOf(props);
    const ranged = relation?.kind === 'polar' || relation?.kind === 'path';
    const shaded = relation?.kind === 'region' ? relation.compares[0] !== '=' : relation?.compare !== undefined && relation.compare !== '=';
    return { from: ranged, to: ranged, fill: shaded, join: relation?.kind === 'points' && relation.points.length > 1 };
  },
  readoutTitle: 'In view',
  compute, readouts, picture, handles,
};

/** The graph behind a value, for tangent lines and areas, which make sense for no other kind of line. */
export const needGraph = (value, what) => {
  if (!(value.curve instanceof ExplicitCurve)) throw new Error(`${what} needs a graph such as y = x^2`);
  return value.curve;
};
