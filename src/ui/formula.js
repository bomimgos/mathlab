/** Typesets a formula from math/symbolic.js as MathML, which browsers lay out themselves. */
import { formulaSize, num, prod, split } from '../math/symbolic.js';
import { formatNumber } from './dom.js';

const MATHML = 'http://www.w3.org/1998/Math/MathML';
const READABLE = 150; // parts of one formula, beyond which nobody reads it

function m(tag, ...children) {
  const element = document.createElementNS(MATHML, tag);
  element.append(...children);
  return element;
}
const row = (...children) => m('mrow', ...children);
const op = (text) => m('mo', text);
const thinSpace = () => { const space = m('mspace'); space.setAttribute('width', '0.17em'); return space; };

function bracket(content, open = '(', close = ')') {
  const sides = [open, close].map((text) => { const side = op(text); side.setAttribute('stretchy', 'false'); return side; });
  return row(sides[0], content, sides[1]);
}

function name(text) {
  const [letter, ...rest] = (text === 'pi' ? 'π' : text).split('_');
  const main = m('mi', letter);
  return rest.length && letter ? m('msub', main, m('mi', rest.join('_'))) : m('mi', rest.length ? text : letter);
}

const isAtom = (x) => x.kind === 'sym' || (x.kind === 'num' && x.n >= 0 && x.d === 1);
const wrapped = (x) => (isAtom(x) ? draw(x) : bracket(draw(x)));
const isNegative = (x) => split(x)[0].n < 0;
const negated = (x) => prod(num(-1), x);

function drawFunction(x, exponent) {
  if (x.name === 'exp') return m('msup', m('mi', 'e'), draw(x.arg));
  if (x.name === 'abs') return bracket(draw(x.arg), '|', '|');
  const label = m('mi', { log: 'ln' }[x.name] ?? x.name);
  const head = exponent ? m('msup', label, draw(exponent)) : label;
  return isAtom(x.arg) ? row(head, thinSpace(), draw(x.arg)) : row(head, bracket(draw(x.arg)));
}

function drawPower({ base, exp }) {
  if (exp.kind === 'num' && exp.n === 1 && exp.d === 2) return m('msqrt', draw(base));
  const named = base.kind === 'fn' && base.name !== 'exp' && base.name !== 'abs';
  if (named && exp.kind === 'num' && exp.n > 0 && exp.d === 1) return drawFunction(base, exp); // cos²v
  return m('msup', wrapped(base), draw(exp));
}

/** Factors with negative number exponents go below the fraction line. */
function drawProduct(number, factors) {
  const above = [], below = [];
  for (const x of factors) {
    if (x.kind === 'pow' && x.exp.kind === 'num' && x.exp.n < 0) {
      const exp = num(-x.exp.n, x.exp.d);
      below.push(exp.n === 1 && exp.d === 1 ? x.base : { kind: 'pow', base: x.base, exp });
    } else above.push(x);
  }
  const line = (n, list) => {
    const parts = n === 1 && list.length ? [] : [m('mn', formatNumber(n))];
    list.forEach((x, i) => {
      if (parts.length && (x.kind === 'fn' || x.kind === 'pow' || list[i - 1]?.kind === 'fn')) parts.push(thinSpace());
      const alone = list.length === 1 && parts.length === 0;
      parts.push(x.kind === 'sum' && !alone ? bracket(draw(x)) : draw(x));
    });
    return row(...parts);
  };
  if (!below.length && number.d === 1) return line(number.n, above);
  // Keep a plain fraction in front: ½ cos(u/2), but u/2 as one fraction.
  if (!below.length && above.some((x) => x.kind !== 'sym')) return row(m('mfrac', m('mn', String(number.n)), m('mn', String(number.d))), thinSpace(), line(1, above));
  return m('mfrac', line(number.n, above), line(number.d, below));
}

function draw(x) {
  if (isNegative(x)) return row(op('−'), x.kind === 'num' || !needsBracket(negated(x)) ? draw(negated(x)) : bracket(draw(negated(x))));
  switch (x.kind) {
    case 'num': return x.d === 1 ? m('mn', formatNumber(x.n)) : m('mfrac', m('mn', String(x.n)), m('mn', String(x.d)));
    case 'sym': return name(x.name);
    case 'fn': return drawFunction(x);
    case 'pow': return x.exp.kind === 'num' && x.exp.n < 0 ? drawProduct(num(1), [x]) : drawPower(x);
    case 'prod': return drawProduct(x.c, x.factors);
    case 'sum': return row(...x.terms.flatMap((term, i) => {
      if (isNegative(term)) return [op('−'), draw(negated(term))];
      return i ? [op('+'), draw(term)] : [draw(term)];
    }));
    default: throw new Error(`Unknown node ${x.kind}`);
  }
}
const needsBracket = (x) => x.kind === 'sum';

/** @param {object | object[]} formula one formula, or three for a vector */
export function typeset(formula) {
  const one = (x) => {
    if (formulaSize(x) <= READABLE) return draw(x);
    return m('mtext', 'too long to read here');
  };
  const math = m('math');
  if (Array.isArray(formula)) {
    const table = m('mtable', ...formula.map((x) => m('mtr', m('mtd', one(x)))));
    // The curved sides are drawn in CSS: growing brackets need a mathematics font, which may be missing.
    table.setAttribute('class', 'vector');
    math.append(table);
  } else math.append(one(formula));
  return math;
}
