/** Turning a drag in the plane into changes of what a person typed. */
import { literalValue } from '../../core/literal.js';

/** Round to about a third of a pixel, so that dragging writes 1.25 and not 1.2487362. */
export function rounded(value, unitsPerPixel) {
  const digits = Math.max(0, Math.min(12, Math.ceil(-Math.log10(unitsPerPixel * 3))));
  return String(Number(value.toFixed(digits)));
}

/** The parameter with this name, if its value is a plain number that a drag may replace. */
function movableParameter(document, name) {
  const found = document.all().find((object) => object.name === name && document.registry.get(object.type).symbol);
  return found && literalValue(found.props.value) !== null ? found : null;
}

/**
 * How a formula can be made equal to another number: by writing the number in its place, or, when it is just the name of
 * a parameter, by changing that parameter. Returns null for anything else, such as 2a + 1, which a drag must not destroy.
 * @returns {{own: true} | {parameter: string} | null}
 */
export function movable(document, tree, text) {
  if (literalValue(text) !== null) return { own: true };
  const parameter = tree.op === 'var' ? movableParameter(document, tree.name) : null;
  return parameter ? { parameter: parameter.id } : null;
}
