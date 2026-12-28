/**
 * The property editor. It is generated from the type's schema, so a new kind of object gets a complete
 * editor without any interface code of its own.
 *
 * It has two parts: `element` holds what can be changed, and `readings` what can only be read. They go to opposite
 * sides of the window, so that neither list pushes the other out of sight.
 */
import { renameObject } from '../core/naming.js';
import { formatValue, h, mathText } from './dom.js';
import { typeset } from './formula.js';
import { choiceField, colorField, describeProblem, formulaField, numberField, toggleField } from './fields.js';

/**
 * @param {{idle?: HTMLElement, surroundings?: () => object, commands?: object}} options `idle` is shown while nothing is
 *   selected, and `surroundings` is handed to readouts that depend on more than the value, such as the window of a graph
 */
export function createInspector({ document: doc, evaluator, selection, defineParameter, commands, duplicate = true, report, idle, surroundings }) {
  const element = h('div', { class: 'inspector-body' });
  const readings = h('div', { class: 'readings' });
  let editor = null;

  const attempt = (action) => { try { action(); } catch (error) { report(error.message); editor?.update(); } };

  function build(id) {
    const object = doc.get(id);
    const definition = doc.registry.get(object.type);
    const set = (prop, value, merge) => attempt(() =>
      doc.transact(`Change ${definition.props[prop].label}`, (edit) => edit.setProps(id, { [prop]: value }), merge ? { merge: `${id}.${prop}` } : {}));
    const done = () => doc.closeMerge();

    const makeField = (prop, spec) => {
      const label = spec.label;
      switch (spec.kind) {
        case 'expr': return formulaField({
          label, prefix: spec.locals ? `${label}(${spec.locals.join(', ')}) =` : label,
          onInput: (text) => set(prop, text, true), onDone: done, onDefine: defineParameter,
        });
        case 'relation': return formulaField({ label, onInput: (text) => set(prop, text, true), onDone: done, onDefine: defineParameter });
        case 'text': return formulaField({ label, onInput: (text) => set(prop, text, true), onDone: done });
        case 'number': return numberField({ label, spec, onChange: (value) => set(prop, value) });
        case 'bool': return toggleField({ label, onChange: (value) => set(prop, value) });
        case 'color': return colorField({ label, onInput: (value) => set(prop, value, true), onDone: done });
        case 'enum': return choiceField({ label, options: () => spec.options, onChange: (value) => set(prop, value) });
        case 'ref': return choiceField({
          label, empty: spec.none ?? 'None', optional: spec.optional,
          options: () => doc.all().filter((other) => other.id !== id && doc.registry.get(other.type).valueKind === spec.accepts).map((other) => [other.id, doc.registry.label(other)]),
          onChange: (value) => set(prop, value),
        });
        default: throw new Error(`No editor for ${spec.kind}`);
      }
    };

    const nameInput = h('input', {
      class: 'name', 'aria-label': 'Name', spellcheck: 'false', autocomplete: 'off',
      onchange: () => attempt(() => { if (nameInput.value !== doc.get(id).name) renameObject(doc, id, nameInput.value.trim()); }),
      onkeydown: (event) => { if (event.key === 'Enter') nameInput.blur(); },
    });
    const problem = h('p', { class: 'problem general', role: 'status' });
    const fields = Object.entries(definition.props).map(([prop, spec]) => ({ prop, spec, ...makeField(prop, spec) }));
    const groups = Map.groupBy(fields, ({ spec }) => spec.group ?? '');
    const measures = h('dl', { class: 'readouts' });
    let rows = [];
    readings.replaceChildren(...(definition.readouts ? [h('h3', {}, definition.readoutTitle ?? 'Measurements'), measures] : []));
    readings.scrollTop = 0;

    function section(title, members) {
      const { columns } = members[0].spec;
      const elements = members.map((field) => field.element);
      return h('section', {}, title && h('h3', {}, mathText(title)),
        ...(columns ? [h('div', { class: 'grid', style: `--columns: ${columns}` }, elements)] : elements));
    }

    function readoutRow() {
      const row = { term: h('dt'), value: h('dd'), formula: h('dd', { class: 'formula' }), note: h('dd', { class: 'note' }) };
      row.elements = [row.term, row.value, row.formula, row.note];
      return row;
    }

    element.replaceChildren(...[
      h('header', {}, h('span', { class: 'kind' }, definition.title), definition.describe ? null : nameInput), problem,
      ...[...groups].map(([title, members]) => section(title, members)),
      commands && h('div', { class: 'actions' },
        duplicate && h('button', { type: 'button', onclick: () => commands.run('object.duplicate') }, 'Duplicate'),
        h('button', { type: 'button', onclick: () => commands.run('object.delete') }, 'Delete')),
    ].filter(Boolean));

    return {
      id,
      update() {
        const current = doc.get(id);
        const { value, error } = evaluator.result(id);
        if (nameInput !== document.activeElement) nameInput.value = current.name;
        const used = definition.uses?.(current.props) ?? {};
        for (const { prop, element: field } of fields) field.hidden = used[prop] === false;
        for (const { prop, update } of fields) update(current.props[prop], error?.prop === prop ? error : null);
        // A matrix entry is too narrow for a message, so its errors are shown at the top too.
        const attached = fields.find(({ prop, spec }) => error?.prop === prop && (['expr', 'relation', 'text'].includes(spec.kind)));
        const general = error && (!attached || attached.spec.columns);
        problem.replaceChildren(...(general ? describeProblem(error, attached ? current.props[error.prop] : '', defineParameter) : []));
      },

      /** What can be read off. Some of it takes long to work out, such as an integral over a surface. */
      read() {
        readings.hidden = !definition.readouts;
        if (!definition.readouts) return;
        const { value } = evaluator.result(id);
        const readouts = value === null ? [] : definition.readouts(value, surroundings?.(id));
        readings.hidden = !readouts.length;
        if (rows.length !== readouts.length) {
          rows = readouts.map(readoutRow);
          measures.replaceChildren(...rows.flatMap((row) => row.elements));
        }
        readouts.forEach((readout, i) => {
          const row = rows[i];
          if (row.label !== readout.label) row.term.replaceChildren(mathText(readout.label));
          row.label = readout.label;
          row.value.textContent = readout.value === undefined ? '' : formatValue(readout.value);
          row.value.classList.toggle('undefined', readout.value === null);
          // Dragging a slider leaves formulas as they are, so typeset only a new one.
          if (row.shown !== readout.formula) row.formula.replaceChildren(...(readout.formula ? [typeset(readout.formula)] : []));
          row.shown = readout.formula;
          row.formula.hidden = !readout.formula;
          row.note.replaceChildren(mathText(readout.note ?? ''));
        });
      },
    };
  }

  function show(id) {
    if (id === null) {
      editor = null;
      readings.replaceChildren();
      element.replaceChildren(idle ?? h('p', { class: 'empty' }, 'Select an object to edit it.'));
      return;
    }
    editor = build(id);
    editor.update();
    editor.read();
  }

  // While a slider moves, the picture comes first. The measurements follow right after it is drawn, once for each frame.
  let waiting = false;
  function readSoon() {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => setTimeout(() => {
      waiting = false;
      if (editor && doc.has(editor.id)) editor.read();
    }));
  }

  selection.on('change', show);
  evaluator.on('evaluated', () => {
    if (!editor || !doc.has(editor.id)) return;
    editor.update();
    readSoon();
  });
  show(selection.id);
  return { element, readings, readSoon };
}
