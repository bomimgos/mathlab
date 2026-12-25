/** The object list. Parameters show their value and slider here, within reach whatever is selected. */
import { literalValue } from '../core/literal.js';
import { formatNumber, h, mathText } from './dom.js';
import { formulaField } from './fields.js';

export function createOutliner({ document: doc, evaluator, selection, defineParameter }) {
  const list = h('ul', { class: 'objects' });
  const empty = h('p', { class: 'empty' }, 'Nothing here yet. Add an object or open an example.');
  const rows = new Map();

  function createRow(id) {
    const select = () => selection.set(id);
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
    const drawn = doc.registry.get(doc.get(id).type).createView;
    const element = h('li', { class: 'object' }, button, drawn && eye);
    return {
      element,
      update(object, { error }) {
        name.textContent = object.name;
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
    const name = h('button', { type: 'button', class: 'pick math' });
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

  const updateRow = (id) => rows.get(id)?.update(doc.get(id), evaluator.result(id));

  evaluator.on('evaluated', ({ changed, edited }) => {
    for (const id of new Set([...edited, ...changed])) {
      if (doc.has(id)) {
        if (!rows.has(id)) rows.set(id, createRow(id));
        updateRow(id);
      } else {
        rows.get(id)?.element.remove();
        rows.delete(id);
      }
    }
    // Moving a row takes its focus away, so touch only rows that are out of place.
    doc.all().forEach(({ id }, index) => {
      const { element } = rows.get(id);
      if (list.children[index] !== element) list.insertBefore(element, list.children[index] ?? null);
    });
    empty.hidden = doc.size > 0;
  });
  selection.on('change', () => { for (const id of rows.keys()) if (doc.has(id)) updateRow(id); });
  return h('div', { class: 'outliner-body' }, list, empty);
}
