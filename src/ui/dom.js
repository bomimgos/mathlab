/**
 * Create an element. Strings become text nodes, never markup, so names and formulas from an opened file
 * cannot inject anything into the page.
 */
export function h(tag, attributes = {}, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on')) element.addEventListener(key.slice(2), value);
    else if (key === 'class') element.className = value;
    else element.setAttribute(key, value === true ? '' : value);
  }
  element.append(...children.flat().filter((child) => child !== null && child !== undefined));
  return element;
}

/** Turn "r_u × r_v" into text with subscripts. */
export function mathText(text) {
  const fragment = document.createDocumentFragment();
  for (const part of text.split(/(_\w+)/)) {
    if (!part) continue;
    fragment.append(part.startsWith('_') ? h('sub', {}, part.slice(1)) : part);
  }
  return fragment;
}

export function formatNumber(x, digits = 6) {
  if (x === null || Number.isNaN(x)) return 'undefined';
  if (!Number.isFinite(x)) return x > 0 ? '∞' : '−∞';
  const size = Math.abs(x);
  if (size === 0) return '0';
  if (size < 1e-12) return '≈ 0'; // rounding residue of an exact zero
  const text = size >= 1e6 || size < 1e-4 ? x.toExponential(4) : String(Number(x.toPrecision(digits)));
  return text.replaceAll('-', '−');
}

export const formatValue = (value) => (Array.isArray(value) ? `(${value.map((x) => formatNumber(x, 5)).join(', ')})`
  : typeof value === 'string' ? value : formatNumber(value));
