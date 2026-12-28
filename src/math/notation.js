/**
 * Syntax trees as text that can be typed again, and as LaTeX. They come from the parser and from the calculator, which
 * adds a few shapes of its own: relation, integral, derivative, limit, and, or, cases and text.
 */

const LEVEL = { relation: 0, add: 1, sub: 1, neg: 1.5, mul: 2, div: 2, pow: 4 };
const level = (x) => LEVEL[x.op] ?? 5;
const digits = (x) => x.text ?? String(x.value);

/** Numbers and signs on the way out, so that 3 · 4 does not become 34 and a · (−b) keeps its bracket. */
export const startsWithNumber = (x) => (x.op === 'num' ? true : ['mul', 'pow', 'add', 'sub'].includes(x.op) || (x.op === 'div') ? startsWithNumber(x.args[0]) : false);

export function toText(x) {
  const inside = (each, least) => (level(each) < least ? `(${toText(each)})` : toText(each));
  const [a, b] = x.args ?? [];
  switch (x.op) {
    case 'num': return digits(x);
    case 'var': return x.name;
    case 'neg': return `-${inside(a, 2)}`;
    case 'add': return `${toText(a)} + ${inside(b, 2)}`;
    case 'sub': return `${toText(a)} - ${inside(b, 2)}`;
    case 'mul': {
      // 3x^2 cos(x) as people type it. A sign stays where a gap could be misread: 3*4, x*(x + 1).
      const [left, right] = [inside(a, 2), inside(b, b.op === 'div' ? 3 : 2)];
      if (needsDot(a, b) || /^[\d.(e]/.test(right) || a.op === 'div') return `${left}*${right}`;
      return `${left}${a.op === 'num' ? '' : ' '}${right}`;
    }
    case 'div': return `${inside(a, 2)}/${inside(b, 3)}`;
    case 'pow': return `${inside(a, 5)}^${inside(b, 5)}`;
    case 'call':
      if (x.name === 'root') return `${inside(a, 5)}^(1/${toText(b)})`;
      if (x.name === 'factorial') return `${inside(a, 5)}!`;
      return `${x.name}(${x.args.map(toText).join(', ')})`;
    case 'apply': return `${x.name}${"'".repeat(x.primes)}(${x.args.map(toText).join(', ')})`;
    case 'relation': return x.args.map((side, i) => toText(side) + (x.compares[i] ? ` ${x.compares[i]} ` : '')).join('');
    case 'and': return x.args.map(toText).join(', ');
    case 'or': return x.args.map(toText).join('  or  ');
    case 'text': return x.math ? `${x.text} ${toText(x.math)}` : x.text;
    case 'integral': return `int ${toText(a)} d${x.name}${x.args.length > 1 ? ` from ${toText(x.args[1])} to ${toText(x.args[2])}` : ''}`;
    case 'derivative': return `d/d${x.name} (${toText(a)})`;
    case 'limit': return `limit of ${toText(a)} for ${x.name} to ${toText(b)}`;
    case 'cases': return x.args.map((each) => `${toText(each.args[0])} (${toText(each.args[1])})`).join('; ');
    default: throw new Error(`Unknown syntax node ${x.op}`);
  }
}

const TEX_NAMES = {
  sin: '\\sin', cos: '\\cos', tan: '\\tan', asin: '\\arcsin', acos: '\\arccos', atan: '\\arctan', sinh: '\\sinh', cosh: '\\cosh', tanh: '\\tanh',
  sec: '\\sec', csc: '\\csc', cot: '\\cot', log: '\\ln', log10: '\\log_{10}', log2: '\\log_{2}', min: '\\min', max: '\\max', Gamma: '\\Gamma', zeta: '\\zeta',
};
const TEX_LETTERS = { pi: '\\pi', tau: '\\tau', theta: '\\theta', infinity: '\\infty', undefined: '\\text{undefined}' };
const GREEK = /^(alpha|beta|gamma|delta|epsilon|lambda|mu|sigma|phi|omega|rho|eta|psi|kappa|nu|xi)$/;
const TEX_COMPARE = { '=': '=', '<': '<', '>': '>', '≤': '\\le', '≥': '\\ge', '≠': '\\neq' };

function texName(name) {
  if (Object.hasOwn(TEX_LETTERS, name)) return TEX_LETTERS[name];
  const [head, ...rest] = name.split('_');
  const main = GREEK.test(head) ? `\\${head}` : head.length > 1 ? `\\mathit{${head}}` : head;
  return rest.length ? `${main}_{${rest.join(',')}}` : main;
}

/** The parts of a product that is written without a sign need a dot only between numbers. */
export const needsDot = (a, b) => startsWithNumber(b) && !(b.op === 'div') ? true : a.op === 'div' && b.op === 'div';

export function toTex(x) {
  // Only what is taller than a line needs brackets that grow, and plain ones are easier to edit.
  const bracket = (text) => (/\\(frac|int|lim|binom|begin|left)/.test(text) ? `\\left(${text}\\right)` : `(${text})`);
  const inside = (each, least) => (level(each) < least ? bracket(toTex(each)) : toTex(each));
  const [a, b] = x.args ?? [];
  switch (x.op) {
    case 'num': {
      const [head, power] = digits(x).toLowerCase().split('e');
      return power ? `${head}\\cdot 10^{${Number(power)}}` : head;
    }
    case 'var': return texName(x.name);
    case 'neg': return `-${inside(a, 2)}`;
    case 'add': return `${toTex(a)}+${inside(b, 2)}`;
    case 'sub': return `${toTex(a)}-${inside(b, 2)}`;
    case 'mul': return `${inside(a, 2)}${needsDot(a, b) ? '\\cdot ' : ' '}${inside(b, 2)}`;
    case 'div': return `\\frac{${toTex(a)}}{${toTex(b)}}`;
    case 'pow':
      if (a.op === 'call' && Object.hasOwn(TEX_NAMES, a.name) && b.op === 'num') return `${TEX_NAMES[a.name]}^{${toTex(b)}}${bracket(toTex(a.args[0]))}`;
      return `${a.op === 'call' && !['abs', 'factorial'].includes(a.name) ? bracket(toTex(a)) : inside(a, 5)}^{${toTex(b)}}`;
    case 'call':
      if (x.name === 'sqrt') return `\\sqrt{${toTex(a)}}`;
      if (x.name === 'cbrt') return `\\sqrt[3]{${toTex(a)}}`;
      if (x.name === 'root') return `\\sqrt[${toTex(b)}]{${toTex(a)}}`;
      if (x.name === 'abs') return `\\left|${toTex(a)}\\right|`;
      if (x.name === 'exp') return `e^{${toTex(a)}}`;
      if (x.name === 'floor') return `\\left\\lfloor ${toTex(a)}\\right\\rfloor`;
      if (x.name === 'ceil') return `\\left\\lceil ${toTex(a)}\\right\\rceil`;
      if (x.name === 'factorial') return `${inside(a, 5)}!`;
      if (x.name === 'nCr') return `\\binom{${toTex(a)}}{${toTex(b)}}`;
      return `${TEX_NAMES[x.name] ?? `\\operatorname{${x.name}}`}${bracket(x.args.map(toTex).join(', '))}`;
    case 'apply': return `${texName(x.name)}${"'".repeat(x.primes)}${bracket(x.args.map(toTex).join(', '))}`;
    case 'relation': return x.args.map((side, i) => toTex(side) + (x.compares[i] ? ` ${TEX_COMPARE[x.compares[i]]} ` : '')).join('');
    case 'and': return x.args.map(toTex).join(',\\quad ');
    case 'or': return x.args.map(toTex).join('\\quad\\text{or}\\quad ');
    case 'text': return `\\text{${x.text}}${x.math ? `\\ ${toTex(x.math)}` : ''}`;
    case 'integral': return `\\int${x.args.length > 1 ? `_{${toTex(x.args[1])}}^{${toTex(x.args[2])}}` : ''} ${inside(a, 1.2)}\\,d${texName(x.name)}`;
    case 'derivative': return x.order > 1 ? `\\frac{d^{${x.order}}}{d${texName(x.name)}^{${x.order}}}${bracket(toTex(a))}` : `\\frac{d}{d${texName(x.name)}}${bracket(toTex(a))}`;
    case 'limit': return `\\lim_{${texName(x.name)}\\to ${toTex(b)}} ${inside(a, 1.2)}`;
    case 'cases': return `\\begin{cases}${x.args.map((each) => `${toTex(each.args[0])} & ${toTex(each.args[1])}`).join(' \\\\ ')}\\end{cases}`;
    default: throw new Error(`Unknown syntax node ${x.op}`);
  }
}
