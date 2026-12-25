/**
 * The property editor. It is generated from the type's schema, so a new kind of object gets a complete
 * editor without any interface code of its own.
 */
import { renameObject } from '../core/naming.js';
import { formatValue, h, mathText } from './dom.js';
import { choiceField, colorField, formulaField, numberField, toggleField } from './fields.js';

export function createInspector({ document: doc, evaluator, selection, defineParameter, commands, report }) {
  const element = h('div', { class: 'inspector-body' });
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
        case 'number': return numberField({ label, spec, onChange: (value) => set(prop, value) });
        case 'bool': return toggleField({ label, onChange: (value) => set(prop, value) });
        case 'color': return colorField({ label, onInput: (value) => set(prop, value, true), onDone: done });
        case 'enum': return choiceField({ label, options: () => spec.options, onChange: (value) => set(prop, value) });
        case 'ref': return choiceField({
          label, empty: 'None',
          options: () => doc.all().filter((other) => other.id !== id && doc.registry.get(other.type).valueKind === spec.accepts).map((other) => [other.id, other.name]),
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
    const measureSection = h('section', {}, h('h3', {}, 'At this point'), measures);
    let rows = [];

    element.replaceChildren(
      h('header', {}, h('span', { class: 'kind' }, definition.title), nameInput), problem,
      ...[...groups].map(([title, members]) => h('section', {}, title && h('h3', {}, mathText(title)), ...members.map((field) => field.element))),
      ...(definition.readouts ? [measureSection] : []),
      h('div', { class: 'actions' },
        h('button', { type: 'button', onclick: () => commands.run('object.duplicate') }, 'Duplicate'),
        h('button', { type: 'button', onclick: () => commands.run('object.delete') }, 'Delete')),
    );

    return {
      id,
      update() {
        const current = doc.get(id);
        const { value, error } = evaluator.result(id);
        if (nameInput !== document.activeElement) nameInput.value = current.name;
        for (const { prop, update } of fields) update(current.props[prop], error?.prop === prop ? error : null);
        const attached = fields.some(({ prop, spec }) => error?.prop === prop && spec.kind === 'expr');
        problem.textContent = error && !attached ? error.message : '';
        if (!definition.readouts) return;

        const readouts = value === null ? [] : definition.readouts(value);
        measureSection.hidden = !readouts.length;
        if (rows.length !== readouts.length) {
          rows = readouts.map(({ label }) => ({ value: h('dd'), note: h('dd', { class: 'note' }), term: h('dt', { class: 'math' }, mathText(label)) }));
          measures.replaceChildren(...rows.flatMap((row) => [row.term, row.value, row.note]));
        }
        readouts.forEach((readout, i) => {
          rows[i].value.textContent = formatValue(readout.value);
          rows[i].value.classList.toggle('undefined', readout.value === null);
          rows[i].note.replaceChildren(mathText(readout.note ?? ''));
        });
      },
    };
  }

  function show(id) {
    if (id === null) {
      editor = null;
      element.replaceChildren(h('p', { class: 'empty' }, 'Select an object to edit it.'));
      return;
    }
    editor = build(id);
    editor.update();
  }

  selection.on('change', show);
  evaluator.on('evaluated', () => { if (editor && doc.has(editor.id)) editor.update(); });
  show(selection.id);
  return element;
}
