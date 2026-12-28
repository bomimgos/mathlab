/** The 2D list: lines to type in, sliders among them, and an empty line at the end that is always ready. */
import { insertObject, lineToParameter } from '../core/insert.js';
import { h } from './dom.js';
import { expressionRows } from './expression-row.js';
import { createOutliner } from './outliner.js';

const EXPRESSION = 'plane.expression';

/** @param {object} own what core/insert.js needs, with `defineParameter` and `report` */
export function createExpressionList({ defineParameter, report, ...own }) {
  const { selection } = own;
  const attempt = (action) => { try { return action(); } catch (error) { report(error.message); return null; } };
  const rows = expressionRows({
    ...own, defineParameter,
    onLeave: (id) => { attempt(() => lineToParameter(own, id)); }, // this turns a = 2 into a slider
    onEnter: () => next.focus(),
  });
  // Typing in the last field makes a new line and carries on in it.
  const next = h('input', { type: 'text', class: 'formula', 'aria-label': 'New line', placeholder: 'y = x^2, a = 1, (2, 3), …', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off' });
  next.addEventListener('input', () => {
    const { value } = next;
    if (!value) return;
    const at = next.selectionStart;
    next.value = '';
    const id = attempt(() => insertObject(own, EXPRESSION, { props: { line: value } }));
    if (id) rows.focus(id, at);
  });
  next.addEventListener('focus', () => selection.set(null));
  const footer = h('div', { class: 'expression new-line' }, h('span', { class: 'swatch-button blank' }, h('span', { class: 'swatch' })), next);
  const element = createOutliner({ ...own, defineParameter, home: 'plane', rows: { [EXPRESSION]: rows.row }, footer, hint: 'Type an equation, a function or a point below, or open an example.' });
  return { element, focus: () => next.focus() };
}
