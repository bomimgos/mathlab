/**
 * What a person typed into the calculator, as a problem for solver.py. The operation comes from the text itself when it
 * says so ("int x^2 dx", "solve …", "d/dx …"), otherwise from the chosen button, otherwise from the shape of the formula.
 */
import { applied, isApplied } from '../math/apply.js';
import { FormulaError, freeNames, parse } from '../math/parser.js';

export const OPERATIONS = Object.freeze([
  ['auto', 'Automatic'], ['simplify', 'Simplify'], ['expand', 'Expand'], ['factor', 'Factor'],
  ['solve', 'Solve'], ['diff', 'Derivative'], ['integrate', 'Integral'], ['limit', 'Limit'],
]);

/** Names of several letters that are one letter in mathematics. Anything else written together is a product. */
const LONG = new Set(['infinity', 'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'lambda', 'mu', 'nu', 'rho', 'sigma', 'phi', 'psi', 'omega', 'kappa', 'eta', 'xi']);
const COMPARE = /<=|>=|[<>=≤≥]/g;
const WORDS = { solve: 'solve', simplify: 'simplify', expand: 'expand', factor: 'factor', factorise: 'factor', factorize: 'factor', differentiate: 'diff', derivative: 'diff', integrate: 'integrate', integral: 'integrate' };
const EVERYDAY = ['x', 'y', 'z', 't', 'theta', 'u', 'n'];

/** @param {Record<string, {inputs: string[], tree: object}>} functions what f, g, … mean, from the 2D calculator */
function reader(functions) {
  const options = { functions: new Set(Object.keys(functions)), shorthands: true, known: LONG };
  return (source) => {
    if (!source.trim()) throw new FormulaError('Something is missing here', 0);
    const tree = parse(source.replaceAll('∞', 'infinity'), options);
    return isApplied(tree) ? applied(tree, functions) : tree;
  };
}

function relation(source, read) {
  const signs = [...source.matchAll(COMPARE)];
  const cuts = [0, ...signs.flatMap(({ 0: sign, index }) => [index, index + sign.length]), source.length];
  const args = [];
  for (let i = 0; i < cuts.length; i += 2) args.push(read(source.slice(cuts[i], cuts[i + 1])));
  return { op: 'relation', args, compares: signs.map(([sign]) => ({ '<=': '≤', '>=': '≥' }[sign] ?? sign)) };
}

/** Split at commas that are not inside brackets. */
function pieces(text) {
  const parts = [''];
  let depth = 0;
  for (const letter of text) {
    depth += '([{'.includes(letter) ? 1 : ')]}'.includes(letter) ? -1 : 0;
    if (depth === 0 && ',;\n'.includes(letter)) parts.push('');
    else parts[parts.length - 1] += letter;
  }
  return parts.map((part) => part.trim()).filter(Boolean);
}

const usualLetter = (names) => EVERYDAY.find((name) => names.includes(name)) ?? names.toSorted()[0];
const namesOf = (tree) => (tree.op === 'relation' ? tree.args.flatMap((side) => freeNames(side)) : freeNames(tree)).filter((name, i, all) => name !== 'infinity' && name !== 'i' && all.indexOf(name) === i);

/** Instructions that are written in the text. Each returns the rest of the text and what the words settled. */
function instructions(text) {
  let match;
  const letter = '([a-z]|theta|θ)';
  if ((match = new RegExp(`^(?:int|integral|integrate|∫)(?![a-z])\\s*(.*?)\\s*(?:\\bd${letter})?$`, 'is').exec(text)) || (match = new RegExp(`^(?:int|∫)(.*?)\\s*(?:d${letter})$`, 'is').exec(text))) {
    let [, body, variable] = match;
    // "2x dx" and "2xdx" both end the integral.
    if (!variable && (match = new RegExp(`^(.*)d${letter}$`, 's').exec(body))) [, body, variable] = match;
    const limits = /^(?:from\s+)(.+?)\s+to\s+(.+?)\s+of\s+(.*)$/is.exec(body) ?? /^_\s*(\{[^}]*\}|\([^)]*\)|-?[\w.∞]+)\s*\^\s*(\{[^}]*\}|\([^)]*\)|-?[\w.∞]+)\s*(.*)$/s.exec(body);
    const plain = (part) => part.replace(/^\{(.*)\}$/s, '$1');
    return { operation: 'integrate', variable: variable?.replace('θ', 'theta'), text: limits ? limits[3] : body.replace(/^of\s+/i, ''), ...(limits && { from: plain(limits[1]), to: plain(limits[2]) }) };
  }
  if ((match = new RegExp(`^d(?:\\^(\\d))?\\s*/\\s*d${letter}(?:\\^\\1)?(?![a-z])\\s*(.*)$`, 's').exec(text))) return { operation: 'diff', order: Number(match[1] ?? 1), variable: match[2].replace('θ', 'theta'), text: match[3] };
  if ((match = new RegExp(`^lim(?:it)?\\s*(?:_?\\s*[({]?)\\s*${letter}\\s*(?:->|→|to)\\s*(.+?)\\s*(?:[)}]\\s*|\\s+(?:of\\s+)?)(.+)$`, 'is').exec(text))) return { operation: 'limit', variable: match[1].replace('θ', 'theta'), at: match[2], text: match[3] };
  if ((match = /^([a-z]+)\s+(?:of\s+)?(.+)$/is.exec(text)) && Object.hasOwn(WORDS, match[1].toLowerCase())) {
    const operation = WORDS[match[1].toLowerCase()];
    const target = operation === 'solve' && /^(.*)\s+for\s+([a-z]|theta)$/s.exec(match[2]);
    return { operation, text: target ? target[1] : match[2], ...(target && { variable: target[2] }) };
  }
  return { text };
}

/**
 * @param {string} source
 * @param {{operation?: string, variable?: string, order?: number, from?: string, to?: string, at?: string}} chosen
 * @returns {{problem: object, shown: object, variable: string}} the request for solver.py, and the problem as a tree to typeset
 */
export function readProblem(source, chosen = {}, functions = {}) {
  const said = instructions(source.trim());
  const wanted = { ...Object.fromEntries(Object.entries(chosen).filter(([, value]) => value !== '' && value !== undefined)), ...Object.fromEntries(Object.entries(said).filter(([, value]) => value !== undefined)) };
  const read = reader(functions);
  const { text } = said;
  if (!text.trim()) throw new FormulaError('Type a problem', 0);
  const compared = new RegExp(COMPARE.source).test(text);
  let operation = wanted.operation ?? 'auto';
  if (operation === 'auto') operation = compared ? 'solve' : 'simplify';

  if (operation === 'solve') {
    const relations = pieces(text).map((part) => {
      const found = relation(part, read);
      // A bare formula in an equation solver means "where is it 0".
      return found.compares.length ? found : { op: 'relation', args: [found.args[0], { op: 'num', value: 0 }], compares: ['='] };
    });
    const names = [...new Set(relations.flatMap(namesOf))];
    if (!names.length) throw new FormulaError('There is no letter to solve for', 0);
    if (relations.length > 1 && relations.some(({ compares }) => compares.some((sign) => sign !== '='))) throw new FormulaError('Several conditions can be solved together only when all of them are equations', 0);
    const variable = wanted.variable ?? usualLetter(names);
    const variables = relations.length > 1 ? EVERYDAY.filter((name) => names.includes(name)).concat(names.filter((name) => !EVERYDAY.includes(name)).toSorted()).slice(0, relations.length) : [variable];
    return {
      problem: { do: 'solve', variable, variables, relations: relations.map(({ args, compares }) => ({ sides: args, compares })) },
      shown: relations.length > 1 ? { op: 'and', args: relations } : relations[0], variable,
    };
  }
  if (compared) throw new FormulaError('This is an equation. Choose Solve, or remove the comparison sign', text.search(new RegExp(COMPARE.source)));

  const tree = read(text);
  const variable = wanted.variable ?? usualLetter(namesOf(tree)) ?? 'x';
  if (operation === 'diff') {
    const order = Math.max(1, Math.min(6, Number(wanted.order) || 1));
    return { problem: { do: 'diff', tree, variable, order }, shown: { op: 'derivative', name: variable, order, args: [tree] }, variable };
  }
  if (operation === 'integrate') {
    if (Boolean(wanted.from) !== Boolean(wanted.to)) throw new FormulaError('An area needs both limits, from and to', 0);
    const limits = wanted.from ? [read(wanted.from), read(wanted.to)] : null;
    return { problem: { do: 'integrate', tree, variable, limits }, shown: { op: 'integral', name: variable, args: [tree, ...(limits ?? [])] }, variable };
  }
  if (operation === 'limit') {
    const at = read(wanted.at ?? '0');
    return { problem: { do: 'limit', tree, variable, at }, shown: { op: 'limit', name: variable, args: [tree, at] }, variable };
  }
  return { problem: { do: operation, tree }, shown: tree, variable };
}
