/** A line of the 2D calculator's list: a colour to click for hiding, the text itself, and its value when it is a number. */
import { formatNumber, h } from './dom.js';
import { formulaField } from './fields.js';

/**
 * @param {{onEnter: (id: string) => void, onLeave: (id: string) => void}} actions what follows Enter, and leaving a line
 */
export function expressionRows({ document: doc, evaluator, selection, defineParameter, onEnter, onLeave }) {
  const inputs = new Map(); // id -> the text field, for moving between lines

  function row(id, select) {
    const swatch = h('button', {
      type: 'button', class: 'swatch-button',
      onclick: () => { select(); doc.transact('Show or hide', (edit) => edit.setVisible(id, !doc.get(id).visible)); },
    }, h('span', { class: 'swatch' }));
    const set = (line) => doc.transact('Change Expression', (edit) => edit.setProps(id, { line }), { merge: `${id}.line` });
    const field = formulaField({
      label: 'Expression', onInput: set, onDefine: defineParameter,
      onDone: () => { doc.closeMerge(); if (doc.has(id)) onLeave(id); },
      onEnter: () => onEnter(id),
    });
    field.input.addEventListener('focus', select);
    field.input.addEventListener('keydown', (event) => {
      if (event.key === 'Backspace' && !field.input.value) {
        event.preventDefault();
        const list = [...inputs.keys()].filter((each) => doc.has(each));
        const before = list[list.indexOf(id) - 1];
        doc.transact('Delete', (edit) => edit.remove(id));
        if (before) inputs.get(before).focus();
      }
    });
    inputs.set(id, field.input);
    const result = h('span', { class: 'result' });
    const remove = h('button', { type: 'button', class: 'remove', 'aria-label': 'Delete this line', title: 'Delete', onclick: () => doc.transact('Delete', (edit) => edit.remove(id)) }, '×');
    const element = h('li', { class: 'expression' }, swatch, field.element, result, remove);
    return {
      element,
      update(object, { value, error }) {
        const { line, color } = object.props;
        field.update(line, line.trim() ? error : null);
        element.classList.toggle('selected', selection.id === id);
        element.classList.toggle('is-hidden', !object.visible);
        swatch.firstChild.style.background = object.visible ? color : 'transparent';
        swatch.firstChild.style.borderColor = color;
        const drawn = value && (value.curve || value.points);
        swatch.classList.toggle('blank', !drawn);
        swatch.disabled = !drawn;
        swatch.title = object.visible ? 'Hide' : 'Show';
        swatch.ariaLabel = `${object.visible ? 'Hide' : 'Show'} ${line}`;
        result.textContent = value && !error && value.kind === 'number' ? `= ${formatNumber(value.number)}` : '';
      },
    };
  }

  return { row, focus(id, at) { const input = inputs.get(id); input?.focus(); if (at !== undefined) input?.setSelectionRange(at, at); } };
}
