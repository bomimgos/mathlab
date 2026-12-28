/** The calculator as a tool: keys to click, a line to type in, and answers with their steps. */
import { Solver } from '../algebra/client.js';
import { OPERATIONS, readProblem } from '../algebra/problem.js';
import { parseRelation } from '../math/relation.js';
import { toTex, toText } from '../math/notation.js';
import { freeNames } from '../math/parser.js';
import { h } from '../ui/dom.js';
import { describeProblem } from '../ui/fields.js';
import { mathElement } from '../ui/notation.js';

const GAP = '□'; // where the cursor goes in the text of a key
const MAX_CARDS = 200;

/** Each key is [label, text to type, spoken name?]. Selected text goes into the gap, so x + 1 becomes √(x + 1). */
const KEYS = [
  ['formulas', [
    ['x', 'x'], ['y', 'y'], ['x²', '^2', 'squared'], ['xⁿ', `^(${GAP})`, 'power'], ['√', `sqrt(${GAP})`, 'square root'], ['a/b', `(${GAP})/()`, 'fraction'],
    ['(', '('], [')', ')'], ['|x|', `abs(${GAP})`, 'absolute value'], ['n!', '!', 'factorial'], ['π', 'pi', 'pi'], ['e', 'e'],
    ['sin', `sin(${GAP})`], ['cos', `cos(${GAP})`], ['tan', `tan(${GAP})`], ['ln', `ln(${GAP})`], ['eˣ', `e^(${GAP})`, 'e to the power'], ['∞', '∞', 'infinity'],
    ['d/dx', `d/dx (${GAP})`, 'derivative'], ['∫ dx', `int ${GAP} dx`, 'integral'], ['∫ₐᵇ', `int from ${GAP} to  of  dx`, 'integral with limits'], ['lim', `lim x->${GAP} of `, 'limit'], ['<', '<'], ['≤', '≤'],
  ]],
  ['digits', [
    ['7', '7'], ['8', '8'], ['9', '9'], ['÷', '/', 'divide'],
    ['4', '4'], ['5', '5'], ['6', '6'], ['×', '*', 'times'],
    ['1', '1'], ['2', '2'], ['3', '3'], ['−', '-', 'minus'],
    ['0', '0'], ['.', '.'], ['=', '='], ['+', '+', 'plus'],
  ]],
];

/** Fields that belong to an operation: [name, label, placeholder]. */
const DETAILS = {
  solve: [['variable', 'Solve for', 'x']],
  diff: [['variable', 'By', 'x'], ['order', 'How often', '1']],
  integrate: [['variable', 'By', 'x'], ['from', 'From', 'no limit'], ['to', 'To', 'no limit']],
  limit: [['variable', 'Letter', 'x'], ['at', 'Goes to', '0']],
};

const EXAMPLES = [
  ['Quadratic equation', 'x^2 - x - 1 = 0', 'Completing the square, with exact and decimal answers.'],
  ['Two equations', 'x + 2y = 7, 3x - y = 0', 'Solved together.'],
  ['Inequality', 'x^2 - 5x + 6 > 0', 'The answer is a range.'],
  ['Simplify a fraction', '(x^2 - 1)/(x - 1)', 'A common factor cancels.'],
  ['Factor', 'factor x^3 - 6x^2 + 11x - 6', 'Zeros and factors are two views of one thing.'],
  ['Product and chain rule', 'd/dx (x^2 sin(3x))', 'A derivative step by step.'],
  ['Integration by parts', 'int x e^x dx', 'The product rule read backwards.'],
  ['Substitution', 'int x/(x^2 + 1) dx', 'The chain rule read backwards.'],
  ['Area', 'int from 0 to pi of sin(x) dx', 'An integral with limits is a number.'],
  ['Limit', 'lim x->0 of sin(x)/x', 'A 0/0 that has a value.'],
];

/** Can the 2D calculator draw this? Letters besides x become sliders there. */
function plotLine(tree, variable) {
  const rename = (node) => (node.op === 'var' && node.name === variable ? { ...node, name: 'x' } : node.args ? { ...node, args: node.args.map(rename) } : node);
  try {
    const formula = variable === 'x' ? tree : rename(tree);
    if (freeNames(formula).some((name) => ['i', 'infinity', 'undefined'].includes(name))) return null;
    const line = `y = ${toText(formula)}`;
    return ['curve'].includes(parseRelation(line, { functions: new Set(), known: new Set() }).kind) ? line : null;
  } catch { return null; }
}

export function createCalculatorTool({ parts, commands, report, shell, changed, plot, insertTex }) {
  const solver = new Solver();
  let cards = []; // newest first: { id, text, chosen, shown, variable, result? , problem? }
  let past = [], future = [];
  let nextId = 1;
  let operation = 'auto';
  const details = { variable: '', order: '', from: '', to: '', at: '' };

  // The line to type in, and what it was understood to mean.
  const entry = h('textarea', { class: 'entry', rows: 1, 'aria-label': 'Problem', placeholder: 'x^2 - 5x + 6 = 0', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', 'data-keys': 'own' });
  const preview = h('div', { class: 'entry-preview', 'aria-live': 'polite' });
  const go = h('button', { type: 'button', class: 'primary', onclick: () => submit() }, 'Work it out');
  const list = h('ol', { class: 'answers', 'aria-label': 'Answers' });
  const hint = h('p', { class: 'empty' }, 'Type a problem or use the keys. Try 2x + 3 = 11, d/dx x^3, int x^2 dx, or open an example.');
  const pane = h('section', { class: 'calculator', 'aria-label': 'Calculator' },
    h('div', { class: 'entry-box' }, h('div', { class: 'entry-line' }, entry, go), preview), hint, list);

  const functions = () => parts.evaluator.callables();
  const chosen = () => ({ operation, ...Object.fromEntries((DETAILS[operation] ?? []).map(([name]) => [name, details[name]])) });

  function understand() {
    entry.style.height = 'auto';
    entry.style.height = `${entry.scrollHeight + 2}px`;
    const text = entry.value;
    if (!text.trim()) { preview.replaceChildren(); return; }
    try { preview.replaceChildren(mathElement(readProblem(text, chosen(), functions()).shown)); } catch (error) {
      preview.replaceChildren(h('div', { class: 'problem' }, ...describeProblem({ message: error.message }, '')));
    }
  }
  entry.addEventListener('input', understand);
  entry.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); submit(); }
    // Up brings back the last problem, as in a terminal.
    if (event.key === 'ArrowUp' && !entry.value && cards.length) { event.preventDefault(); edit(cards[0]); }
  });

  /** Type text at the cursor. execCommand keeps the browser's own undo history of the field. */
  function type(text) {
    entry.focus();
    const { selectionStart: from, selectionEnd: to, value } = entry;
    const picked = value.slice(from, to);
    const gap = text.indexOf(GAP);
    const written = gap < 0 ? text : text.replace(GAP, picked);
    // A sign such as ² follows the marked text instead of replacing it.
    if (gap < 0 && picked && /^[\^!]/.test(text)) entry.setSelectionRange(to, to);
    const start = entry.selectionStart;
    // The key x² writes an x when there is nothing yet to square.
    if (!picked && text.startsWith('^') && !/[\w)!∞]$/.test(value.slice(0, start))) return type(`x${text}`);
    if (!document.execCommand('insertText', false, written)) entry.setRangeText(written, start, entry.selectionEnd, 'end');
    if (gap >= 0) {
      // With the marked text in its place, go on in the next empty place.
      const next = picked ? text.slice(gap + 1).search(/\(\)|to {2}|of {2}|of $/) : -1;
      const at = picked && next >= 0 ? gap + picked.length + 1 + next + (text.slice(gap + 1).startsWith('()', next) ? 1 : 3) : gap + picked.length;
      entry.setSelectionRange(start + at, start + at);
    }
    understand();
  }
  function erase() {
    entry.focus();
    const { selectionStart: from, selectionEnd: to } = entry;
    if (from === to) entry.setSelectionRange(Math.max(0, from - 1), from);
    if (entry.selectionStart !== entry.selectionEnd && !document.execCommand('delete')) entry.setRangeText('');
    understand();
  }
  const move = (by) => { entry.focus(); const at = Math.max(0, Math.min(entry.value.length, entry.selectionStart + by)); entry.setSelectionRange(at, at); };

  // Left panel: what to do, the details it needs, and the keys.
  const fields = h('div', { class: 'details' });
  const choices = h('div', { class: 'choices', role: 'radiogroup', 'aria-label': 'What to do' }, OPERATIONS.map(([id, title]) => h('button', {
    type: 'button', role: 'radio', 'data-operation': id, onclick: () => { choose(id); entry.focus(); },
  }, title)));
  function choose(id) {
    operation = id;
    for (const button of choices.children) button.ariaChecked = String(button.dataset.operation === id);
    fields.replaceChildren(...(DETAILS[id] ?? []).map(([name, label, placeholder]) => {
      const input = h('input', { type: 'text', placeholder, spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', 'aria-label': label });
      input.value = details[name];
      input.addEventListener('input', () => { details[name] = input.value.trim(); understand(); });
      input.addEventListener('keydown', (event) => { if (event.key === 'Enter') submit(); });
      return h('div', { class: 'field' }, h('label', {}, h('span', {}, label), input));
    }));
    understand();
  }
  const key = ([label, text, spoken]) => h('button', { type: 'button', title: spoken, 'aria-label': spoken, onpointerdown: (event) => event.preventDefault(), onclick: () => type(text) }, label);
  const control = (label, spoken, run, extra = '') => h('button', { type: 'button', class: extra, title: spoken, 'aria-label': spoken, onpointerdown: (event) => event.preventDefault(), onclick: run }, label);
  const left = h('div', { class: 'keypad' },
    h('h3', {}, 'What to do'), choices, fields,
    h('h3', {}, 'Keys'),
    h('div', { class: 'keys controls' },
      control('←', 'Move left', () => move(-1)), control('→', 'Move right', () => move(1)), control('⌫', 'Delete', erase),
      control('Clear', 'Clear the line', () => { entry.focus(); entry.select(); erase(); }), control('Enter', 'Work it out', () => submit(), 'primary')),
    ...KEYS.map(([name, keys]) => h('div', { class: `keys ${name}` }, keys.map(key))));

  // Answers.
  const remember = () => { past.push(cards); if (past.length > 100) past.shift(); future = []; };
  const replace = (next) => { cards = next; render(); changed(); shell.refresh(); };

  async function submit() {
    const text = entry.value.trim();
    if (!text) { entry.focus(); return; }
    let read;
    try { read = readProblem(text, chosen(), functions()); } catch (error) { report(error.message); understand(); return; }
    const card = { id: nextId++, text, chosen: chosen(), shown: read.shown, variable: read.variable, task: read.problem.do };
    remember();
    entry.value = '';
    understand();
    replace([card, ...cards].slice(0, MAX_CARDS));
    pane.scrollTop = 0;
    await work(card, read.problem);
  }
  async function work(card, problem) {
    let result;
    try { result = await solver.solve(problem); } catch (error) { result = { ok: false, message: error.message }; }
    const done = { ...card, result };
    // The card may have been removed, or undone and brought back, while the engine was working.
    const settle = (kept) => kept.map((each) => (each.id === card.id ? done : each));
    past = past.map(settle);
    future = future.map(settle);
    replace(settle(cards));
  }
  function edit(card) {
    entry.value = card.text;
    Object.assign(details, { variable: '', order: '', from: '', to: '', at: '' }, card.chosen);
    choose(card.chosen.operation);
    entry.focus();
    entry.setSelectionRange(entry.value.length, entry.value.length);
    pane.scrollTop = 0;
  }

  const drawn = new Map(); // card -> element, so that a new answer does not close the steps of the others
  const formula = (tree, options) => { try { return mathElement(tree, options); } catch { return h('span', {}, 'This cannot be shown.'); } };

  function draw(card) {
    const { result, shown, variable, task } = card;
    const act = (title, run) => h('button', { type: 'button', onclick: run }, title);
    const actions = [];
    const isRelation = shown.op === 'relation' || shown.op === 'and';
    const body = [];
    if (!result) {
      body.push(h('div', { class: 'working' }, h('span', {}, solver.state === 'ready' ? 'Working…' : 'Loading the algebra engine. The first time takes a few seconds.'), act('Stop', () => solver.stop())));
    } else if (!result.ok) {
      body.push(h('div', { class: 'problem', title: result.detail }, result.message));
    } else {
      const { answer, decimal, decimals = [], notes = [], steps = [], values = [], plain } = result;
      const isWords = answer.op === 'text';
      const equalSign = isRelation || isWords ? [] : [h('span', { class: 'equals' }, '=')];
      body.push(h('div', { class: 'answer' }, ...equalSign, formula(answer)));
      if (decimal) body.push(h('div', { class: 'decimal' }, '≈ ', formula(decimal)));
      if (decimals.length) body.push(h('div', { class: 'decimal' }, `${variable} ≈ `, ...decimals.flatMap((each, i) => (i ? [', ', formula(each)] : [formula(each)]))));
      if (result.approximate) body.push(h('div', { class: 'decimal' }, 'Rounded: no exact formula was found.'));
      for (const note of notes) body.push(h('div', { class: 'decimal' }, formula(note, { display: false })));
      if (steps.length) {
        body.push(h('details', { class: 'steps' }, h('summary', {}, `Steps (${steps.length})`), h('ol', {}, steps.map((step) => h('li', {},
          h('div', { class: 'step-title' }, step.title), step.math ? h('div', { class: 'step-math' }, formula(step.math)) : null, step.why ? h('p', {}, step.why) : null)))));
      }
      // Hand the result on.
      const value = plain ?? (values.length === 1 ? values[0] : isRelation || isWords ? null : answer);
      if (value) actions.push(act('Use the answer', () => type(`(${toText(value)})`)));
      const before = isRelation ? null : task === 'diff' || task === 'integrate' ? shown.args[0] : null;
      const lines = isRelation && shown.op === 'relation' ? (shown.args.length === 2 && shown.compares[0] === '=' ? shown.args : []).map((side) => plotLine(side, variable))
        : [before, freeNamesOf(value ?? {}).length ? value : null].filter(Boolean).map((tree) => plotLine(tree, variable));
      if (lines.length && lines.every(Boolean)) actions.push(act(isRelation ? 'Plot both sides' : 'Plot in 2D', () => plot([...new Set(lines)])));
      if (shown.op === 'and' && shown.args.every(({ args, compares }) => args.length === 2 && compares[0] === '=')) {
        const equations = shown.args.map((each) => toText(each));
        if (equations.every((line) => canDraw(line))) actions.push(act('Plot in 2D', () => plot(equations)));
      }
      actions.push(act('Insert in LaTeX', () => insertTex(texOf(card))));
    }
    return h('li', { class: 'answer-card' },
      h('header', {}, h('div', { class: 'asked' }, formula(shown)),
        h('div', { class: 'card-tools' }, act('Edit', () => edit(card)), h('button', { type: 'button', title: 'Remove', 'aria-label': 'Remove this answer', onclick: () => { remember(); replace(cards.filter((each) => each !== card)); } }, '×'))),
      ...body, actions.length ? h('footer', {}, actions) : null);
  }
  function render() {
    for (const card of drawn.keys()) if (!cards.includes(card)) drawn.delete(card);
    for (const card of cards) if (!drawn.has(card)) drawn.set(card, draw(card));
    const wanted = cards.map((card) => drawn.get(card));
    wanted.forEach((element, i) => { if (list.children[i] !== element) list.insertBefore(element, list.children[i] ?? null); });
    while (list.children.length > wanted.length) list.lastChild.remove();
    hint.hidden = cards.length > 0;
  }
  solver.on('state', () => {
    for (const card of cards) if (!card.result) drawn.delete(card);
    render();
  });

  const start = ([, text]) => { choose('auto'); entry.value = text; submit(); };
  const add = (group, items) => items.forEach((command) => commands.add({ group, tool: 'calculator', ...command }));
  add('Examples', EXAMPLES.map((example) => ({ id: `calculator.example.${example[0]}`, title: example[0], about: example[2], run: () => start(example) })));
  add('Add', OPERATIONS.map(([id, title]) => ({ id: `calculator.do.${id}`, title, checked: () => operation === id, run: () => { choose(id); entry.focus(); } })));

  choose('auto');
  return {
    id: 'calculator', title: 'Calculator', pane, left, leftTitle: 'Keys',
    onShown: () => { solver.warm(); understand(); },
    clear: () => { if (cards.length) { remember(); replace([]); } },
    undo: () => { future.push(cards); replace(past.pop()); },
    redo: () => { past.push(cards); replace(future.pop()); },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    save: () => ({ operation, details: { ...details }, cards: cards.filter(({ result }) => result).map(({ id, ...card }) => card) }),
    open(saved) {
      past = []; future = [];
      const known = OPERATIONS.map(([id]) => id);
      for (const name of Object.keys(details)) details[name] = typeof saved?.details?.[name] === 'string' ? saved.details[name].slice(0, 200) : '';
      choose(known.includes(saved?.operation) ? saved.operation : 'auto');
      // A file can hold anything, so a card is kept only if it can be drawn.
      cards = (Array.isArray(saved?.cards) ? saved.cards : []).slice(0, MAX_CARDS).map((card) => ({ ...card, id: nextId++ })).filter((card) => {
        try {
          if (typeof card.text !== 'string' || typeof card.variable !== 'string' || !known.includes(card.chosen?.operation)) return false;
          texOf(card);
          draw(card);
          return true;
        } catch { return false; }
      });
      render();
    },
  };
}

const freeNamesOf = (tree) => { try { return freeNames(tree); } catch { return []; } };
function canDraw(line) { try { return parseRelation(line, { functions: new Set(), known: new Set() }).kind !== 'number'; } catch { return false; } }

/** The problem and its answer as a displayed formula. */
function texOf({ shown, result }) {
  if (!result?.ok) return `\\[ ${toTex(shown)} \\]\n`;
  const link = shown.op === 'relation' || shown.op === 'and' ? '\\quad\\Longrightarrow\\quad' : result.answer.op === 'text' ? '\\quad' : result.approximate ? '\\approx' : '=';
  return `\\[ ${toTex(shown)} ${link} ${toTex(result.answer)} \\]\n`;
}
