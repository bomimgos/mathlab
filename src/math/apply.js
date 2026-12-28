/** Functions that people define: putting the formula of f in place of f(…). */
import { FormulaError } from './parser.js';
import { differentiate, fromTree, toTree } from './symbolic.js';

const MAX_SIZE = 20_000; // parts of one formula; f(f(f(…))) doubles in size with every step

export const isApplied = (tree) => tree.op === 'apply' || (tree.args?.some(isApplied) ?? false);

const slopes = new WeakMap(); // tree -> its derivatives by its one input

function derivative(tree, input, times) {
  if (!slopes.has(tree)) slopes.set(tree, [fromTree(tree)]);
  const known = slopes.get(tree);
  while (known.length <= times) known.push(differentiate(known.at(-1), input));
  return toTree(known[times]);
}

/** @param {Record<string, {inputs: string[], tree: object}>} functions formulas that contain no function calls themselves */
export function applied(tree, functions) {
  let size = 0;
  const count = () => { if (++size > MAX_SIZE) throw new FormulaError('The functions in this formula make it too long', tree.start); };

  const substitute = (node, values) => {
    count();
    if (node.op === 'var' && Object.hasOwn(values, node.name)) return values[node.name];
    return node.args ? { ...node, args: node.args.map((x) => substitute(x, values)) } : node;
  };

  return (function visit(node) {
    if (!node.args) return node;
    const args = node.args.map(visit);
    if (node.op !== 'apply') return { ...node, args };
    const { inputs, tree: body } = functions[node.name];
    if (args.length !== inputs.length) throw new FormulaError(`${node.name} takes ${inputs.length} ${inputs.length === 1 ? 'number' : 'numbers'}: ${inputs.join(', ')}`, node.start);
    if (node.primes && inputs.length > 1) throw new FormulaError(`${node.name} has more than one input, so ${node.name}′ could mean several things`, node.start);
    const formula = node.primes ? derivative(body, inputs[0], node.primes) : body;
    return { ...substitute(formula, Object.fromEntries(inputs.map((name, i) => [name, args[i]]))), start: node.start, end: node.end };
  })(tree);
}
