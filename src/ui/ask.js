/** A small window that asks for whole numbers. Resolves to them, or to null when it was closed. */
import { h } from './dom.js';

/** @param {{title: string, fields: {label: string, min: number, max: number, value: number}[], confirm?: string}} question */
export function askNumbers({ title, fields, confirm = 'Create' }) {
  return new Promise((resolve) => {
    const inputs = fields.map(({ min, max, value }) => h('input', { type: 'number', min, max, step: 1, value, required: true, autocomplete: 'off' }));
    const form = h('form', { method: 'dialog' },
      h('h2', {}, title),
      fields.map(({ label }, i) => h('div', { class: 'field' }, h('label', {}, h('span', {}, label), inputs[i]))),
      h('div', { class: 'actions' }, h('button', { type: 'submit', value: 'yes', class: 'primary' }, confirm), h('button', { type: 'submit', value: 'no', formnovalidate: true }, 'Cancel')));
    const dialog = h('dialog', { class: 'ask', 'aria-label': title }, form);
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(dialog.returnValue === 'yes' ? inputs.map((input) => input.valueAsNumber) : null);
    });
    dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
    document.body.append(dialog);
    dialog.showModal();
    inputs[0].select();
  });
}
