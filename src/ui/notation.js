/** Typesets the syntax trees of math/notation.js as MathML. Text from a person only ever becomes text nodes. */
import { needsDot } from '../math/notation.js';

const MATHML = 'http://www.w3.org/1998/Math/MathML';
const LEVEL = { relation: 0, add: 1, sub: 1, neg: 1.5, mul: 2, div: 2, pow: 4, integral: 1.8, derivative: 1.8, limit: 1.2 };
const level = (x) => LEVEL[x.op] ?? 5;
const SYMBOLS = {
  pi: 'π', tau: 'τ', theta: 'θ', infinity: '∞', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', lambda: 'λ', mu: 'μ', nu: 'ν',
  rho: 'ρ', sigma: 'σ', phi: 'φ', psi: 'ψ', omega: 'ω', kappa: 'κ', eta: 'η', xi: 'ξ', Gamma: 'Γ', zeta: 'ζ',
};
const WORDS = { log: 'ln', asin: 'arcsin', acos: 'arccos', atan: 'arctan', undefined: 'undefined' };

function m(tag, ...children) {
  const element = document.createElementNS(MATHML, tag);
  element.append(...children);
  return element;
}
const row = (...children) => m('mrow', ...children);
const op = (text) => m('mo', text);
function space(width) { const gap = m('mspace'); gap.setAttribute('width', width); return gap; }

/** Tall brackets are drawn by hand as borders, because growing ones need a mathematics font that may be missing. */
function bracket(content, tall, kind = 'round') {
  if (!tall) {
    const [open, close] = { round: '()', bars: '||', floor: '⌊⌋', ceil: '⌈⌉' }[kind];
    return row(...[op(open), content, op(close)].map((part) => { if (part.localName === 'mo') part.setAttribute('stretchy', 'false'); return part; }));
  }
  const box = row(content);
  box.setAttribute('class', `tall ${kind}`);
  return box;
}

const isTall = (x) => ['div', 'integral', 'derivative', 'limit', 'cases'].includes(x.op) || (x.op === 'call' && x.name === 'nCr') || (x.op !== 'pow' && (x.args?.some(isTall) ?? false)) || (x.op === 'pow' && isTall(x.args[0]));
const around = (x, kind) => bracket(draw(x), isTall(x), kind);
const inside = (x, least) => (level(x) < least ? around(x) : draw(x));

function name(text) {
  const [head, ...rest] = text.split('_');
  const main = m('mi', SYMBOLS[head] ?? WORDS[head] ?? head);
  return rest.length ? m('msub', main, m('mi', rest.join(','))) : main;
}

function number(x) {
  const [digits, power] = String(x.text ?? x.value).toLowerCase().split('e');
  const main = m('mn', digits);
  return power ? row(main, op('·'), m('msup', m('mn', '10'), m('mn', String(Number(power)).replace('-', '−')))) : main;
}

function drawCall(x, exponent) {
  const [a, b] = x.args;
  switch (x.name) {
    case 'sqrt': return m('msqrt', draw(a));
    case 'cbrt': return m('mroot', draw(a), m('mn', '3'));
    case 'root': return m('mroot', draw(a), draw(b));
    case 'abs': return around(a, 'bars');
    case 'floor': case 'ceil': return around(a, x.name);
    case 'exp': return m('msup', m('mi', 'e'), draw(a));
    case 'factorial': return row(inside(a, 5), op('!'));
    case 'nCr': { const pair = m('mfrac', draw(a), draw(b)); pair.setAttribute('linethickness', '0'); return bracket(pair, true); }
    default: {
      const based = { log10: '10', log2: '2' }[x.name];
      const word = based ? m('msub', m('mi', 'log'), m('mn', based)) : name(x.name);
      const list = row(...x.args.flatMap((each, i) => (i ? [op(','), space('0.2em'), draw(each)] : [draw(each)])));
      return row(exponent ? m('msup', word, draw(exponent)) : word, bracket(list, x.args.some(isTall)));
    }
  }
}

const NAMED = /^(a?(sin|cos|tan)h?|sec|csc|cot|log)$/;

function draw(x) {
  const [a, b] = x.args ?? [];
  switch (x.op) {
    case 'num': return number(x);
    case 'var': return name(x.name);
    case 'neg': return row(op('−'), inside(a, 1.7));
    case 'add': return row(draw(a), op('+'), inside(b, 2));
    case 'sub': return row(draw(a), op('−'), inside(b, 1.8));
    case 'mul': return row(inside(a, 2), needsDot(a, b) ? op('·') : space('0.17em'), inside(b, 2));
    case 'div': return m('mfrac', draw(a), draw(b));
    case 'pow':
      if (a.op === 'call' && NAMED.test(a.name) && b.op === 'num') return drawCall(a, b); // sin²(x)
      return m('msup', a.op === 'call' && !['abs', 'nCr', 'floor', 'ceil'].includes(a.name) ? around(a) : inside(a, 5), draw(b));
    case 'call': return drawCall(x);
    case 'apply': return row(name(x.name), ...(x.primes ? [op('′'.repeat(x.primes))] : []), bracket(row(...x.args.flatMap((each, i) => (i ? [op(','), draw(each)] : [draw(each)]))), x.args.some(isTall)));
    case 'relation': return row(...x.args.flatMap((side, i) => [draw(side), ...(x.compares[i] ? [op(x.compares[i])] : [])]));
    case 'and': return row(...x.args.flatMap((each, i) => (i ? [op(','), space('1em'), draw(each)] : [draw(each)])));
    case 'or': return row(...x.args.flatMap((each, i) => (i ? [space('0.8em'), m('mtext', 'or'), space('0.8em'), draw(each)] : [draw(each)])));
    case 'text': return row(m('mtext', x.text), ...(x.math ? [space('0.4em'), draw(x.math)] : []));
    case 'integral': {
      const sign = op('∫');
      sign.setAttribute('class', 'integral');
      sign.setAttribute('stretchy', 'false');
      const head = x.args.length > 1 ? m('msubsup', sign, draw(x.args[1]), draw(x.args[2])) : sign;
      return row(head, space('0.25em'), inside(a, 1.7), space('0.25em'), m('mi', 'd'), name(x.name));
    }
    case 'derivative': {
      const order = x.order > 1 ? String(x.order) : null;
      const d = order ? m('msup', m('mi', 'd'), m('mn', order)) : m('mi', 'd');
      const by = order ? row(m('mi', 'd'), m('msup', name(x.name), m('mn', order))) : row(m('mi', 'd'), name(x.name));
      return row(m('mfrac', d, by), level(a) < 5 ? around(a) : row(space('0.17em'), draw(a)));
    }
    case 'limit': return row(m('munder', m('mi', 'lim'), row(name(x.name), op('→'), draw(b))), space('0.25em'), inside(a, 2));
    case 'cases': return m('mtable', ...x.args.map(({ args: [value, when] }) => m('mtr', m('mtd', draw(value)), m('mtd', draw(when)))));
    default: throw new Error(`Unknown syntax node ${x.op}`);
  }
}

/** @param {object} tree */
export function mathElement(tree, { display = true } = {}) {
  const math = m('math', draw(tree));
  if (display) math.setAttribute('displaystyle', 'true');
  return math;
}
