/** Captions that say what a graph shows. */
import { toTex } from '../math/notation.js';
import { parse } from '../math/parser.js';

/** A line of the 2D list as a formula. @returns {string | null} null when the line is no plain formula */
function formulaTex(line, functions) {
  const text = line.replace(/\{[^}]*\}\s*$/, '').trim(); // conditions such as {0 < x < 2} are left out
  const signs = [...text.matchAll(/<=|>=|[<>=≤≥]/g)];
  if (signs.length !== 1) return null;
  const [{ 0: sign, index }] = signs;
  try {
    const [left, right] = [text.slice(0, index), text.slice(index + sign.length)].map((side) => toTex(parse(side, { functions, known: new Set() })));
    return `$${left} ${{ '<=': '\\le', '≤': '\\le', '>=': '\\ge', '≥': '\\ge' }[sign] ?? sign} ${right}$`;
  } catch { return null; }
}

/** Visible lines as formulas, or the names of 3D objects. */
export function captionOf({ document, evaluator }, kind) {
  const { registry } = document;
  const shown = document.all().filter(({ visible, type }) => visible && (registry.get(type).home ?? 'space') === kind).slice(0, 3);
  const words = shown.map(({ type, name, props }) => (type === 'plane.expression' ? formulaTex(props.line, evaluator.functionNames) : null) ?? name.replace(/[\\{}$&#^_%~]/g, ' ').trim());
  return words.length ? words.join(', ') : 'Caption';
}
