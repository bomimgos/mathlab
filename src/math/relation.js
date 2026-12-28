/**
 * What a line of 2D graphing input means: y = x^2, x^2 + y^2 < 4, r = 1 + cos(θ), (cos(t), sin(t)), f(x) = x^3, a = 2.
 *
 * One text field takes all of these, so the kind of picture has to follow from the text. The rule is the one a reader
 * uses: look at what stands alone on one side. If that is y, the other side is a height above x; if it is r, a distance
 * from the origin; if nothing stands alone, the line is a condition that some points of the plane satisfy.
 *
 * The result is one of
 *   { kind: 'define',   name, inputs, tree }       f(x) = …; a curve too when it has one input
 *   { kind: 'assign',   name, tree, source }       a = …
 *   { kind: 'curve',    along: 'x' | 'y', tree, compare }   y = g(x), x = g(y), and y < g(x)
 *   { kind: 'polar',    tree }                     r = g(θ)
 *   { kind: 'points',   points: [[x, y], …] }      trees without t
 *   { kind: 'path',     x, y }                     trees in t
 *   { kind: 'region',   sides, compares }          a condition on x and y, of two or more sides
 *   { kind: 'number',   tree }                     just a number
 * each with `conditions`: the { … } at the end of the line, as { sides, compares }.
 */
import { FormulaError, freeNames, isBuiltinName, parse, splitName, tokenize } from './parser.js';

/** Names with a meaning of their own in the plane. θ is written theta or θ. */
export const PLANE_NAMES = Object.freeze(['x', 'y', 't', 'theta', 'r']);

const COMPARE = /<=|>=|[<>=≤≥]/g;
const SAME = { '<=': '≤', '>=': '≥' };

/** Take the part of `source` from start to end, with spaces before it, so that positions stay those of the whole text. */
const cut = (source, start, end) => ' '.repeat(start) + source.slice(start, end);

/** Split at the commas that are not inside parentheses. */
function splitList(source, start, end) {
  const parts = [];
  let depth = 0, from = start;
  for (let i = start; i < end; i++) {
    if (source[i] === '(') depth++;
    else if (source[i] === ')') depth--;
    else if (source[i] === ',' && depth === 0) { parts.push([from, i]); from = i + 1; }
  }
  return [...parts, [from, end]];
}

/** The parentheses around a whole piece of text, as the range inside them, or null. */
function insideParentheses(source, start, end) {
  while (source[start] === ' ') start++;
  while (source[end - 1] === ' ') end--;
  if (source[start] !== '(' || source[end - 1] !== ')') return null;
  let depth = 0;
  for (let i = start; i < end; i++) {
    if (source[i] === '(') depth++;
    else if (source[i] === ')' && --depth === 0 && i < end - 1) return null;
  }
  return [start + 1, end - 1];
}

function chain(source, start, end, options) {
  const text = source.slice(start, end);
  const marks = [...text.matchAll(COMPARE)];
  const edges = [start, ...marks.flatMap((mark) => [start + mark.index, start + mark.index + mark[0].length]), end];
  const sides = [];
  for (let i = 0; i < edges.length; i += 2) sides.push(parse(cut(source, edges[i], edges[i + 1]), options));
  return { sides, compares: marks.map(([mark]) => SAME[mark] ?? mark) };
}

function readConditions(source, options) {
  const conditions = [];
  let end = source.length;
  for (;;) {
    while (source[end - 1] === ' ') end--;
    if (source[end - 1] !== '}') break;
    const open = source.lastIndexOf('{', end - 1);
    if (open < 0) throw new FormulaError('This } was never opened', end - 1);
    for (const [from, to] of splitList(source, open + 1, end - 1)) {
      const condition = chain(source, from, to, options);
      if (!condition.compares.length) throw new FormulaError('A condition needs <, > or =', from);
      conditions.unshift(condition);
    }
    end = open;
  }
  const stray = source.slice(0, end).search(/[{}]/);
  if (stray >= 0) throw new FormulaError(source[stray] === '{' ? 'This { is never closed' : 'This } was never opened', stray);
  return { conditions, end };
}

const isName = (tree, name) => tree.op === 'var' && tree.name === name;
const mentions = (tree, ...names) => names.some((name) => freeNames(tree).includes(name));

/** The name and inputs in front of `=` in f(x) = …, or null. This looks at text only, before anything is parsed. */
export function definitionHead(source) {
  const match = /^\s*([A-Za-z_][A-Za-z_0-9]*)\s*\(([^()=<>]*)\)\s*=/.exec(source);
  if (!match || isBuiltinName(match[1]) || PLANE_NAMES.includes(match[1])) return null;
  const inputs = match[2].split(',').map((name) => (name.trim() === 'θ' ? 'theta' : name.trim()));
  if (!inputs.every((name) => /^[A-Za-z_][A-Za-z_0-9]*$/.test(name) && !isBuiltinName(name))) return null;
  if (new Set(inputs).size !== inputs.length) return null;
  return { name: match[1], inputs, end: match[0].length };
}

/** The name in front of `=` in a = …. It may be a whole word, but xy = 1 is an equation about x and y. */
function assignedName(source, known) {
  const [, name] = /^\s*([A-Za-z_][A-Za-z_0-9]*)\s*=/.exec(source) ?? [];
  if (!name || isBuiltinName(name) || PLANE_NAMES.includes(name)) return null;
  return name.length > 1 && !known.has(name) && splitName(name, known).every((piece) => PLANE_NAMES.includes(piece)) ? null : name;
}

/** @param {string} source @param {object} [options] passed on to parse() */
export function parseRelation(source, { known = new Set(), ...rest } = {}) {
  const assigned = assignedName(source, known);
  const options = { ...rest, known: assigned ? new Set([...known, assigned]) : known };
  if (!source.trim()) throw new FormulaError('Enter an equation, a function or a point', 0);
  const { conditions, end } = readConditions(source, options);

  const head = definitionHead(source);
  if (head) return { kind: 'define', name: head.name, inputs: head.inputs, tree: parse(cut(source, head.end, end), options), conditions };

  const pieces = splitList(source, 0, end).map(([from, to]) => insideParentheses(source, from, to));
  if (pieces.every(Boolean)) {
    const pairs = pieces.map(([from, to]) => splitList(source, from, to));
    if (pairs.every((pair) => pair.length === 2)) {
      const points = pairs.map((pair) => pair.map(([from, to]) => parse(cut(source, from, to), options)));
      const inPlane = points.flat().find((tree) => mentions(tree, 'x', 'y'));
      if (inPlane) throw new FormulaError('The coordinates of a point cannot use x or y. Use t for a curve that a point draws', inPlane.start);
      if (points.length === 1 && points[0].some((tree) => mentions(tree, 't'))) return { kind: 'path', x: points[0][0], y: points[0][1], conditions };
      return { kind: 'points', points, conditions };
    }
  }

  const { sides, compares } = chain(source, 0, end, options);
  if (!compares.length) {
    const [tree] = sides;
    if (mentions(tree, 'y')) throw new FormulaError('An expression with y needs =, < or > to be a graph', tree.start);
    return { kind: mentions(tree, 'x') ? 'curve' : 'number', along: 'x', tree, compare: '=', conditions };
  }
  if (sides.length === 2) {
    const [left, right] = sides, [compare] = compares;
    if (compare === '=') {
      for (const [side, other] of [[left, right], [right, left]]) {
        if (isName(side, 'r') && !mentions(other, 'x', 'y', 'r')) return { kind: 'polar', tree: other, conditions };
      }
      if (left.op === 'var' && !PLANE_NAMES.includes(left.name) && !mentions(right, 'x', 'y') && !isBuiltinName(left.name)) {
        const { start } = tokenize(cut(source, source.indexOf('=') + 1, end))[0];
        return { kind: 'assign', name: left.name, tree: right, source: source.slice(start, end).trim(), conditions };
      }
    }
    const flip = { '=': '=', '<': '>', '>': '<', '≤': '≥', '≥': '≤' };
    for (const [side, other, sign] of [[left, right, compare], [right, left, flip[compare]]]) {
      if (isName(side, 'y') && !mentions(other, 'y')) return { kind: 'curve', along: 'x', tree: other, compare: sign, conditions };
      if (isName(side, 'x') && !mentions(other, 'x')) return { kind: 'curve', along: 'y', tree: other, compare: sign, conditions };
    }
  }
  if (!sides.some((side) => mentions(side, 'x', 'y'))) throw new FormulaError('Nothing here depends on x or y, so there is no graph', sides[0].start);
  if (compares.length > 1 && compares.includes('=')) throw new FormulaError('Write one = at a time', source.indexOf('=', source.indexOf('=') + 1));
  return { kind: 'region', sides, compares, conditions };
}

/** Every formula in a relation, so that names can be looked up in all of them alike. */
export function relationTrees(relation) {
  const own = { points: () => relation.points.flat(), path: () => [relation.x, relation.y], region: () => relation.sides }[relation.kind];
  return [...(own ? own() : [relation.tree]), ...relation.conditions.flatMap(({ sides }) => sides)];
}

/** The same relation with each formula replaced by change(formula). */
export function mapRelation(relation, change) {
  const next = { ...relation, conditions: relation.conditions.map((each) => ({ ...each, sides: each.sides.map(change) })) };
  if (relation.kind === 'points') next.points = relation.points.map((point) => point.map(change));
  else if (relation.kind === 'path') Object.assign(next, { x: change(relation.x), y: change(relation.y) });
  else if (relation.kind === 'region') next.sides = relation.sides.map(change);
  else next.tree = change(relation.tree);
  return next;
}

/** Rename an identifier inside a relation, keeping spacing and everything else as typed. */
export const renameInRelation = (source, from, to, known = new Set([from])) =>
  source.replace(/(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z_][A-Za-z_0-9]*/g, (token) => {
    if (token === from) return to;
    const pieces = /^[A-Za-z_]/.test(token) ? splitName(token, known) : [token];
    return pieces.includes(from) ? pieces.map((piece) => (piece === from ? to : piece)).join(' ') : token;
  });

/** The names a relation may use without anyone defining them. */
export const relationLocals = (relation) => (relation.kind === 'define' ? relation.inputs : PLANE_NAMES);
