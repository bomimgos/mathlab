/** Adding objects: single ones with sensible starting values, and whole examples. */
import { translated } from './appearance.js';
import { COLOR_SETS } from './looks.js';
import { nextSymbol, uniqueName } from './naming.js';

/** Colours for new objects, unless the caller brings a set of its own. Examples are written in these. */
const STANDARD = COLOR_SETS[0].objects;

/** Add one object of a type as an undo step. Returns its id. */
export function insertObject({ document, evaluator, selection, colors = STANDARD }, type, { name, props = {} } = {}) {
  const definition = document.registry.get(type);
  const start = { ...definition.initialProps?.({ document, evaluator, selected: selection.id }), ...props };
  if (definition.valueKind === 'surface' && definition.props.color) {
    const count = document.all().filter((object) => document.registry.get(object.type).valueKind === 'surface').length;
    start.color ??= colors[count % colors.length];
  }
  const { symbol } = definition;
  const chosen = name ?? (symbol ? nextSymbol(document) : definition.title);
  const id = document.transact(`Add ${definition.title.toLowerCase()}`, (edit) =>
    edit.add({ type, name: uniqueName(document, chosen, { symbol }), props: start }));
  selection.set(id);
  return id;
}

/** Replace the document's contents with an example. One undo brings the previous contents back. */
export function openExample({ document, selection, colors = STANDARD }, example) {
  const ids = new Map();
  document.transact(`Open ${example.title}`, (edit) => {
    for (const { id } of document.all()) edit.remove(id);
    for (const [name, [value, min, max]] of Object.entries(example.parameters)) {
      edit.add({ type: 'parameters.number', name, props: { value, min, max } });
    }
    for (const { key, type, name, props, visible } of example.objects) {
      const specs = document.registry.get(type).props;
      const resolved = Object.fromEntries(Object.entries(props)
        .map(([prop, given]) => [prop, specs[prop].kind === 'ref' ? ids.get(given.slice(1)) : given]));
      const color = specs.color && translated(resolved.color ?? specs.color.default, [STANDARD], colors);
      const id = edit.add({ type, name, visible, props: color ? { ...resolved, color } : resolved });
      if (key) ids.set(key, id);
    }
  });
  selection.set(document.all().at(-1).id);
}
