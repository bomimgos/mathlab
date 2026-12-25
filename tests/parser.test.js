import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FormulaError, freeNames, parse, renameInSource } from '../src/math/parser.js';
import { Program } from '../src/math/program.js';
import { close } from './helpers.js';

const value = (source, at = {}) => {
  const names = Object.keys(at);
  return new Program([parse(source)], [], names).at([], Object.values(at))[0][0];
};

test('precedence and associativity follow mathematical convention', () => {
  close(value('2+3*4'), 14);
  close(value('-2^2'), -4);
  close(value('(-2)^2'), 4);
  close(value('2^3^2'), 512);
  close(value('2^-1'), 0.5);
  close(value('8/4/2'), 1);
  close(value('7-4-2'), 1);
  close(value('-x^2*3', { x: 2 }), -12);
});

test('implicit multiplication', () => {
  close(value('2x', { x: 5 }), 10);
  close(value('3sin(0)+2(1+1)'), 4);
  close(value('(1+1)(2+1)'), 6);
  close(value('2x^2', { x: 3 }), 18);
  close(value('2pi'), 2 * Math.PI);
  close(value('2π·x', { x: 1 }), 2 * Math.PI);
});

test('numbers, including exponents next to the constant e', () => {
  close(value('1.5e2'), 150);
  close(value('.5'), 0.5);
  close(value('2e'), 2 * Math.E);
  close(value('ln(e)'), 1);
});

test('errors say what is wrong and where', () => {
  for (const [source, position] of [['cos(u', 3], ['u+', 2], ['u $ v', 2], ['sin u', 3], ['1)', 1], ['', 0], ['2*/3', 2]]) {
    assert.throws(() => parse(source), (error) => error instanceof FormulaError && error.position === position, source);
  }
  assert.throws(() => parse('('.repeat(3000)), FormulaError);
});

test('names inherited from JavaScript objects are ordinary unknown names', () => {
  assert.deepEqual(freeNames(parse('constructor + toString')), ['constructor', 'toString']);
});

test('renaming changes whole identifiers only and keeps the text around them', () => {
  assert.equal(renameInSource('a*cos( a )+ab', 'a', 'radius'), 'radius*cos( radius )+ab');
});
