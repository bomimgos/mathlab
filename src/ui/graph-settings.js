/** What the 2D plane itself can be set to: its ranges, grid and axes. Shown while no object is selected. */
import { freeNames, parse } from '../math/parser.js';
import { Program } from '../math/program.js';
import { h } from './dom.js';
import { choiceField, formulaField, toggleField } from './fields.js';

const RANGES = [['x0', 'x from'], ['x1', 'x to'], ['y0', 'y from'], ['y1', 'y to']];

/** Turns 2pi into a number. */
function read(text) {
  const tree = parse(text), names = freeNames(tree);
  if (names.length) throw new Error(`A range is a number, so “${names[0]}” cannot be used`);
  return new Program([tree], [], []).at([], [])[0][0];
}

/** @param {{view: import('../plane/plane-view.js').PlaneView, report: (text: string) => void}} parts */
export function createGraphSettings({ view, report }) {
  const fields = RANGES.map(([name, label]) => {
    let typed = null;
    const field = formulaField({
      label,
      onInput: (text) => { typed = text; },
      onDone: () => {
        if (typed === null) return;
        const text = typed;
        typed = null;
        try { view.setRange({ ...view.window, [name]: read(text) }); } catch (error) { report(error.message); update(); }
      },
    });
    return { name, ...field };
  });
  const toggles = [['axes', 'Axes'], ['numbers', 'Numbers'], ['inPi', 'x in multiples of π']].map(([name, label]) =>
    ({ name, ...toggleField({ label, onChange: (value) => view.setOption(name, value) }) }));
  const grid = choiceField({ label: 'Grid', options: () => [['lines', 'Squares'], ['polar', 'Circles'], ['none', 'None']], onChange: (value) => view.setOption('grid', value) });
  const names = [['nameX', 'x is called'], ['nameY', 'y is called']].map(([name, label]) => ({ name, ...formulaField({ label, onInput: (value) => view.setOption(name, value) }) }));
  const square = h('button', { type: 'button', onclick: () => view.square() }, 'Same scale on both axes');

  const element = h('div', {},
    h('header', {}, h('span', { class: 'kind' }, 'Graph'), h('strong', {}, 'The plane')),
    h('section', {}, h('h3', {}, 'Range'), fields.map((field) => field.element), h('div', { class: 'actions' }, square)),
    h('section', {}, h('h3', {}, 'Grid and axes'), grid.element, toggles.map((field) => field.element), names.map((field) => field.element)));

  function update() {
    const window = view.window, digits = Math.max(1, Math.ceil(Math.log10(Math.max(1, Math.abs(window.x0), Math.abs(window.x1)) / (window.x1 - window.x0))) + 4);
    for (const { name, input, update: write } of fields) if (input !== document.activeElement) write(String(Number(window[name].toPrecision(digits))), null);
    for (const { name, update: write } of toggles) write(view.options[name]);
    for (const { name, input, update: write } of names) if (input !== document.activeElement) write(view.options[name], null);
    grid.update(view.options.grid);
    square.disabled = view.isSquare;
  }
  view.on('view', () => { if (element.isConnected) update(); });
  return { element, update };
}
