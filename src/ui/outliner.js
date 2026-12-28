/** The object list. Parameters show their value and slider here, within reach whatever is selected. */
import { literalValue } from '../core/literal.js';
import { formatNumber, h, mathText } from './dom.js';
import { formulaField } from './fields.js';

/**
 * @param {{home: string, rows?: Record<string, Function>, footer?: HTMLElement, hint?: string}} options `home` says which
 *   objects to list, and `rows` gives a type a row of its own; see expression-row.js
 */
export function createOutliner({ document: doc, evaluator, selection, defineParameter, home = 'space', rows: special = {}, footer = null, hint = 'Nothing here yet. Add an object or open an example.' }) {
  const list = h('ul', { class: 'objects' });
  const empty = h('p', { class: 'empty' }, hint);
  const rows = new Map();

  function createRow(id) {
    const select = () => selection.set(id);
    const { type } = doc.get(id);
    if (special[type]) return special[type](id, select);
    const isParameter = doc.registry.get(doc.get(id).type).symbol;
    return isParameter ? parameterRow(id, select) : objectRow(id, select);
  }

  function objectRow(id, select) {
    const swatch = h('span', { class: 'swatch' });
    const name = h('span', { class: 'title' });
    const eye = h('button', {
      type: 'button', class: 'eye',
      onclick: () => doc.transact('Show or hide', (edit) => edit.setVisible(id, !doc.get(id).visible)),
    });
    const button = h('button', { type: 'button', class: 'pick', onclick: select }, swatch, name);
    // Nothing to hide where nothing is drawn, as for a scalar field.
    const { createView, picture } = doc.registry.get(doc.get(id).type);
    const drawn = createView || picture;
    const element = h('li', { class: 'object' }, button, drawn && eye);
    return {
      element,
      update(object, { error }) {
        name.textContent = doc.registry.label(object);
        swatch.style.background = object.props.color ?? 'transparent';
        element.classList.toggle('has-error', Boolean(error));
        element.classList.toggle('is-hidden', !object.visible);
        button.title = error ? error.message : '';
        eye.textContent = object.visible ? 'Hide' : 'Show';
        eye.ariaLabel = `${object.visible ? 'Hide' : 'Show'} ${object.name}`;
        button.ariaCurrent = String(selection.id === id);
      },
    };
  }

  function parameterRow(id, select) {
    const setValue = (value) => doc.transact(`Change ${doc.get(id).name}`, (edit) => edit.setProps(id, { value }), { merge: `${id}.value` });
    const done = () => doc.closeMerge();
    const name = h('button', { type: 'button', class: 'pick' });
    name.addEventListener('click', select);
    const field = formulaField({ label: 'Value', prefix: '=', onInput: setValue, onDone: done, onDefine: defineParameter });
    const slider = h('input', {
      type: 'range', oninput: () => setValue(String(Number(Number(slider.value).toPrecision(10)))), onchange: done,
    });
    const result = h('span', { class: 'result' });
    const element = h('li', { class: 'parameter' }, h('div', { class: 'line' }, name, field.element, result), slider);
    return {
      element,
      update(object, { value, error }) {
        const { min, max } = object.props;
        name.replaceChildren(mathText(object.name));
        name.ariaCurrent = String(selection.id === id);
        element.classList.toggle('selected', selection.id === id);
        field.input.ariaLabel = `Value of ${object.name}`;
        field.update(object.props.value, error);
        const literal = literalValue(object.props.value);
        result.textContent = literal === null && value !== null ? `= ${formatNumber(value)}` : '';
        slider.hidden = literal === null || min >= max;
        slider.ariaLabel = `Slider for ${object.name}`;
        if (slider.hidden) return;
        slider.min = min;
        slider.max = max;
        slider.step = 10 ** Math.floor(Math.log10((max - min) / 200));
        if (Number(slider.value) !== literal) slider.value = literal;
        slider.style.setProperty('--at', `${Math.max(0, Math.min(1, (literal - min) / (max - min))) * 100}%`);
      },
    };
  }

  /** Shared parameters that only another tool uses would fill this list with sliders that change nothing here. */
  function listed() {
    const users = new Map();
    for (const { id } of doc.all()) for (const used of evaluator.result(id)?.dependencies ?? []) users.has(used) ? users.get(used).push(id) : users.set(used, [id]);
    const mine = (id, seen = new Set()) => {
      const where = doc.registry.get(doc.get(id).type).home ?? 'space';
      if (where !== 'shared') return where === home;
      const all = users.get(id) ?? [];
      seen.add(id);
      return !all.length || all.some((user) => !seen.has(user) && mine(user, seen));
    };
    return doc.all().filter(({ id, type }) => doc.registry.belongs(type, home) && mine(id));
  }

  const updateRow = (id) => rows.get(id)?.update(doc.get(id), evaluator.result(id));

  evaluator.on('evaluated', ({ changed, edited }) => {
    for (const id of new Set([...edited, ...changed])) {
      if (doc.has(id)) {
        if (!doc.registry.belongs(doc.get(id).type, home)) continue;
        if (!rows.has(id)) rows.set(id, createRow(id));
        updateRow(id);
      } else {
        rows.get(id)?.element.remove();
        rows.delete(id);
      }
    }
    // Moving a row takes its focus away, so touch only rows that are out of place.
    const shown = listed();
    const kept = new Set(shown.map(({ id }) => id));
    for (const [id, { element }] of rows) if (!kept.has(id)) element.remove();
    shown.forEach(({ id }, index) => {
      const { element } = rows.get(id);
      if (list.children[index] !== element) list.insertBefore(element, list.children[index] ?? null);
    });
    empty.hidden = shown.length > 0;
  });
  selection.on('change', () => { for (const id of rows.keys()) if (doc.has(id)) updateRow(id); });
  return h('div', { class: 'outliner-body' }, list, empty, footer);
}
