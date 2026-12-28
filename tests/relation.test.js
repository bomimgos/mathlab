import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FormulaError, freeNames, parse } from '../src/math/parser.js';
import { factorial, Program } from '../src/math/program.js';
import { definitionHead, parseRelation, renameInRelation } from '../src/math/relation.js';
import { close } from './helpers.js';

const kind = (source) => parseRelation(source).kind;
const value = (source) => new Program([parse(source)], [], []).at([], [])[0][0];
const value2 = (source, at) => new Program([parse(source, { known: new Set() })], [], Object.keys(at)).at([], Object.values(at))[0][0];

test('a line of input is recognised by what stands alone in it', () => {
  const cases = {
    'y = x^2': 'curve', 'sin(x)': 'curve', 'x = y^2 - 1': 'curve', 'x^2 = y': 'curve', 'y < 2x': 'curve',
    'x^2 + y^2 = 4': 'region', '1 < x^2 + y^2 <= 4': 'region', 'y^2 = x^3 - x': 'region',
    'r = 1 + cos(θ)': 'polar', 'r = 2': 'polar', '(1, 2)': 'points', '(0,0), (a, 2), (3, 1)': 'points',
    '(cos(t), sin(2t))': 'path', 'a = 2': 'assign', 'b = 2a + 1': 'assign', 'f(x) = x^2': 'define', 'g(x, y) = x y': 'define',
    '2 + 3': 'number', '(x+1)(x-1)': 'curve',
  };
  for (const [source, expected] of Object.entries(cases)) assert.equal(kind(source), expected, source);
});

test('inequalities keep their direction whichever side y is on', () => {
  assert.equal(parseRelation('y < 2x').compare, '<');
  assert.equal(parseRelation('2x < y').compare, '>');
  assert.equal(parseRelation('x >= y^2').along, 'y');
});

test('conditions in braces belong to the line in front of them', () => {
  const { kind: found, conditions } = parseRelation('y = x^2 {0 < x < 2}{y > 1}');
  assert.equal(found, 'curve');
  assert.deepEqual(conditions.map(({ compares }) => compares), [['<', '<'], ['>']]);
});

test('definitions are read from the text alone', () => {
  assert.deepEqual(definitionHead('f(x) = x^2').inputs, ['x']);
  assert.deepEqual(definitionHead(' area(w, h_1)=w h_1').inputs, ['w', 'h_1']);
  for (const source of ['sin(x) = 1', 'y = f(x)', 'f(2) = 1', 'x(t) = t', 'f(x, x) = 1']) assert.equal(definitionHead(source), null, source);
  assert.equal(parseRelation('a = 2 b').source, '2 b');
});

test('errors point at the place in the whole line', () => {
  for (const [source, position] of [['y = x +', 7], ['y = 2 {x}', 7], ['y = x {x > 1', 6], ['(x, 1)', 1], ['1 = 2', 0], ['', 0]]) {
    assert.throws(() => parseRelation(source), (error) => error instanceof FormulaError && error.position === position, source);
  }
});

test('a defined function is applied, and any other name multiplies', () => {
  const functions = new Set(['f']);
  assert.deepEqual([parse('f(x)^2', { functions }).args[0].op, parse("f''(x)", { functions }).primes, parse('a(x)').op], ['apply', 2, 'mul']);
  assert.throws(() => parse('f + 1', { functions }), /is a function/);
});

test('absolute bars, factorials and the functions built from others', () => {
  for (const [source, expected] of [['|-3|', 3], ['2|1-4|', 6], ['|2-|1-4||', 1], ['|(-2)|^2', 4], ['5!', 120], ['2*3!', 12], ['nCr(5, 2)', 10],
    ['max(1, 7, 3)', 7], ['min(4, 2)', 2], ['mod(-1, 5)', 4], ['cbrt(-8)', -2], ['sec(0)', 1], ['cot(pi/4)', 1], ['log10(1000)', 3], ['floor(-1.5)', -2]]) {
    close(value(source), expected, 1e-12, source);
  }
  close(factorial(0.5), Math.sqrt(Math.PI) / 2, 1e-13);
  close(factorial(-0.75), 3.625609908221908, 1e-12); // Γ(1/4)
  close(new Program([parse('x!')], ['x']).at([4], [], 1)[0][1], 24 * (25 / 12 - 0.5772156649015329), 1e-10);
  assert.throws(() => parse('max(1)'), /two or more/);
});

test('letters written together multiply, unless they are a name', () => {
  assert.equal(kind('xy = 1'), 'region');
  assert.equal(kind('speed = 2'), 'assign');
  const names = (source, known) => { const { sides, tree } = parseRelation(source, { known }); return [...new Set((sides ?? [tree]).flatMap((each) => freeNames(each)))]; };
  assert.deepEqual(names('x^2 + 3xy = ab', new Set()), ['x', 'y', 'a', 'b']);
  assert.deepEqual(names('x^2 + 3xy = ab', new Set(['ab'])), ['x', 'y', 'ab']);
  close(value2('xsin(pi)+2pix_1', { x: 1, x_1: 3 }), 6 * Math.PI, 1e-12);
  assert.equal(renameInRelation('y = ab x + a', 'a', 'left', new Set(['left'])), 'y = left b x + left');
});
