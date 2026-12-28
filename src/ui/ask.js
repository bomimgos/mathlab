/** Small windows that ask for something. They resolve to the answers, or to null when they were closed. */
import { h } from './dom.js';

/** @param {{label: string, control: HTMLInputElement | HTMLSelectElement}[]} fields */
function ask(title, fields, confirm, read) {
  return new Promise((resolve) => {
    const form = h('form', { method: 'dialog' },
      h('h2', {}, title),
      fields.map(({ label, control }) => h('div', { class: 'field' }, h('label', {}, h('span', {}, label), control))),
      h('div', { class: 'actions' }, h('button', { type: 'submit', value: 'yes', class: 'primary' }, confirm), h('button', { type: 'submit', value: 'no', formnovalidate: true }, 'Cancel')));
    const dialog = h('dialog', { class: 'ask', 'aria-label': title }, form);
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(dialog.returnValue === 'yes' ? fields.map(({ control }) => read(control)) : null);
    });
    dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
    document.body.append(dialog);
    dialog.showModal();
    fields[0].control.focus();
    fields[0].control.select?.();
  });
}

/** Text and choices. A field with `options` is a list of [value, words]. @param {{title: string, fields: {label: string, value?: string, options?: [string, string][]}[], confirm?: string}} question */
export const askText = ({ title, fields, confirm = 'Create' }) => ask(title, fields.map(({ label, value = '', options }) => ({
  label,
  control: options
    ? h('select', {}, options.map(([id, words]) => h('option', { value: id, selected: id === value }, words)))
    : h('input', { type: 'text', value, required: true, maxlength: 100, autocomplete: 'off', spellcheck: 'false' }),
})), confirm, (control) => control.value);

/** Whole numbers. @param {{title: string, fields: {label: string, min: number, max: number, value: number}[], confirm?: string}} question */
export const askNumbers = ({ title, fields, confirm = 'Create' }) => ask(title, fields.map(({ label, min, max, value }) => ({
  label, control: h('input', { type: 'number', min, max, step: 1, value, required: true, autocomplete: 'off' }),
})), confirm, (control) => control.valueAsNumber);
