/** Editors for property values. Each returns { element, update(value, error) }. */
import { h, mathText } from './dom.js';

/**
 * A formula field. Every keystroke is applied at once, valid or not, because the document stores text and
 * reports errors by itself. Text that is not a formula, such as a list of edges, is edited the same way.
 * All typing until the field loses focus is one undo step.
 */
export function formulaField({ label, prefix, onInput, onDone, onDefine, onEnter }) {
  const input = h('input', {
    type: 'text', class: 'formula', 'aria-label': label, spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off',
    oninput: () => onInput(input.value),
    onblur: onDone,
    onkeydown: (event) => { if (event.key === 'Enter') (onEnter ?? (() => input.blur()))(); },
  });
  const problem = h('div', { class: 'problem', role: 'status' });
  const element = h('div', { class: 'field formula-field' }, h('label', {}, h('span', {}, mathText(prefix ?? label)), input), problem);
  let shown;

  return {
    element,
    input,
    update(value, error) {
      // Typing has already put this text in the document, so this writes only for outside changes.
      if (input.value !== value) input.value = value;
      const key = error && `${error.message}|${error.position}|${value}`;
      if (key === shown) return;
      shown = key;
      input.setAttribute('aria-invalid', String(Boolean(error)));
      problem.replaceChildren(...(error ? describeProblem(error, value, onDefine) : []));
    },
  };
}

/** The message, the formula with the offending place marked, and an offer to define an unknown name. */
export function describeProblem({ message, position, unknownName }, source, onDefine) {
  const parts = [message];
  if (position !== undefined && source) {
    const start = Math.max(0, position - 16);
    const rest = source.slice(position);
    const bad = /^\w+/.exec(rest)?.[0] ?? rest.slice(0, 1);
    parts.unshift(h('code', {}, start > 0 ? '…' : '', source.slice(start, position), h('mark', {}, bad || ' '),
      source.slice(position + bad.length, position + bad.length + 12)), ' ');
  }
  if (unknownName && onDefine) {
    parts.push(' ', h('button', { type: 'button', class: 'link', onclick: () => onDefine(unknownName) }, `Add parameter ${unknownName}`));
  }
  return parts;
}

export function numberField({ label, spec, onChange }) {
  const input = h('input', {
    type: 'number', min: spec.min, max: spec.max, step: spec.step ?? 'any',
    onchange: () => onChange(input.value === '' ? NaN : Number(input.value)),
  });
  return {
    element: h('div', { class: 'field' }, h('label', {}, h('span', {}, label), input)),
    update(value) { if (Number(input.value) !== value || input.value === '') input.value = value; },
  };
}

export function toggleField({ label, onChange }) {
  const input = h('input', { type: 'checkbox', onchange: () => onChange(input.checked) });
  return {
    element: h('div', { class: 'field' }, h('label', {}, h('span', {}, mathText(label)), input)),
    update(value) { input.checked = value; },
  };
}

export function colorField({ label, onInput, onDone }) {
  const input = h('input', { type: 'color', oninput: () => onInput(input.value), onchange: onDone });
  return {
    element: h('div', { class: 'field' }, h('label', {}, h('span', {}, label), input)),
    update(value) { input.value = value; },
  };
}

/** @param {{options: () => [string, string][]}} config choices are read again on every update */
export function choiceField({ label, options, onChange, empty, optional }) {
  const select = h('select', { onchange: () => onChange(select.value === '' ? null : select.value) });
  let known;
  return {
    element: h('div', { class: 'field' }, h('label', {}, h('span', {}, label), select)),
    update(value) {
      const list = options();
      const missing = value !== null && !list.some(([option]) => option === value);
      const all = [...(optional || value === null || !list.length ? [['', empty]] : []), ...(missing ? [[value, 'Deleted object']] : []), ...list];
      const key = JSON.stringify(all);
      if (key !== known) select.replaceChildren(...all.map(([option, text]) => h('option', { value: option }, text)));
      known = key;
      select.value = value ?? '';
    },
  };
}
