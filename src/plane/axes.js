/** Grid, axes and numbers for a window of the plane, as a picture (see paint-canvas.js). */

/** 1, 2, 5, 10, 20, 50, ...: the first that is at least `x`, and how many fine lines divide it well. */
export function step(x) {
  const power = 10 ** Math.floor(Math.log10(x)), digit = x / power;
  if (digit <= 1.0001) return [power, 5];
  if (digit <= 2) return [2 * power, 4];
  if (digit <= 5) return [5 * power, 5];
  return [10 * power, 5];
}

const APART = 75; // pixels between numbered lines, at least

/** Numbered lines along one axis: multiples of π/2, π/4, … when angles are shown as such. */
function marks(from, to, pixels, inPi) {
  const unit = inPi ? Math.PI : 1;
  let [size, fine] = step(((to - from) / pixels) * APART / unit);
  if (inPi && size < 1) { size = [1 / 12, 1 / 6, 1 / 4, 1 / 2, 1].find((each) => each >= ((to - from) / pixels) * APART / unit) ?? 1; fine = size === 1 / 4 ? 2 : 3; }
  size *= unit;
  return { size, fine, unit };
}

function numberText(k, size, inPi) {
  const value = k * size;
  if (!inPi) {
    const digits = Math.max(0, -Math.floor(Math.log10(size) + 1e-9));
    const text = Math.abs(value) >= 1e6 || size < 1e-5 ? value.toExponential(Math.max(0, Math.min(6, Math.floor(Math.log10(Math.abs(value) / size) + 1e-9)))) : value.toFixed(digits);
    return text.replace('-', '−');
  }
  const twelfths = Math.round((value / Math.PI) * 12);
  const divisor = [12, 6, 4, 3, 2].find((d) => twelfths % d === 0) ?? 1;
  const [top, bottom] = [twelfths / divisor, 12 / divisor];
  const head = `${top < 0 ? '−' : ''}${Math.abs(top) === 1 ? '' : Math.abs(top)}π`;
  return bottom === 1 ? head : `${head}/${bottom}`;
}

const lineAlong = (window, axis, at) => (axis === 0
  ? Float64Array.of(at, window.y0, at, window.y1)
  : Float64Array.of(window.x0, at, window.x1, at));

/**
 * @param {object} window see math/plot.js
 * @param {{line: string, text: string, grid: number}} look an entry of ENVIRONMENTS, or the look for print
 * @param {{grid: 'lines'|'polar'|'none', axes: boolean, numbers: boolean, inPi: boolean, names: [string, string]}} options
 * @returns {{below: object[], above: object[]}} what goes under the graphs, and the numbers on top of them
 */
export function axes(window, look, options) {
  const below = [], above = [];
  const { x0, x1, y0, y1, width, height } = window;
  const ranges = [[x0, x1, width], [y0, y1, height]];
  const spacing = ranges.map(([from, to, pixels], axis) => marks(from, to, pixels, options.inPi && axis === 0));
  const strength = (alpha) => Math.min(1, alpha * look.grid);

  if (options.grid === 'lines') {
    ranges.forEach(([from, to], axis) => {
      const { size, fine } = spacing[axis];
      const thin = [], strong = [], small = size / fine;
      for (let k = Math.ceil(from / small); k * small <= to; k++) (k % fine === 0 ? strong : thin).push(lineAlong(window, axis, k * small));
      below.push({ type: 'line', lines: thin, color: look.line, alpha: strength(0.09), width: 1, dash: null, crisp: true });
      below.push({ type: 'line', lines: strong, color: look.line, alpha: strength(0.22), width: 1, dash: null, crisp: true });
    });
  } else if (options.grid === 'polar') {
    const { size } = spacing[1];
    const far = Math.hypot(Math.max(Math.abs(x0), Math.abs(x1)), Math.max(Math.abs(y0), Math.abs(y1)));
    const near = x0 < 0 && x1 > 0 && y0 < 0 && y1 > 0 ? 0 : Math.hypot(Math.max(x0, -x1, 0), Math.max(y0, -y1, 0));
    const circles = [], rays = [];
    for (let k = Math.max(1, Math.floor(near / size)); k * size <= far; k++) {
      circles.push(Float64Array.from({ length: 2 * 181 }, (_, i) => k * size * (i % 2 ? Math.sin : Math.cos)((Math.floor(i / 2) * Math.PI) / 90)));
    }
    for (let k = 0; k < 24; k++) rays.push(Float64Array.of(0, 0, far * Math.cos((k * Math.PI) / 12), far * Math.sin((k * Math.PI) / 12)));
    below.push({ type: 'line', lines: rays, color: look.line, alpha: strength(0.09), width: 1, dash: null });
    below.push({ type: 'line', lines: circles, color: look.line, alpha: strength(0.2), width: 1, dash: null });
  }

  if (options.axes) {
    const lines = [];
    if (x0 <= 0 && x1 >= 0) lines.push(lineAlong(window, 0, 0));
    if (y0 <= 0 && y1 >= 0) lines.push(lineAlong(window, 1, 0));
    below.push({ type: 'line', lines, color: look.line, alpha: Math.min(1, 0.62 * Math.max(1, look.grid * 0.75)), width: 1.5, dash: null, crisp: true });
  }

  if (options.numbers) {
    const sx = width / (x1 - x0), sy = height / (y1 - y0);
    const edge = 5;
    // Numbers stand beside their axis, or at the edge of the window when the axis is out of view.
    const baseY = Math.max(edge, Math.min(height - 20, (y1 - 0) * sy + 5));
    const baseX = Math.max(30, Math.min(width - edge, -x0 * sx - 6));
    const text = (x, y, value, align, more) => above.push({ type: 'text', x: 0, y: 0, at: [x, y], text: value, align, color: look.text, size: 12, halo: true, ...more });
    for (let { size } = spacing[0], k = Math.ceil(x0 / size); k * size <= x1; k++) {
      const x = (k * size - x0) * sx;
      if (k !== 0 && x > 12 && x < width - 12) text(x, baseY + 7, numberText(k, size, options.inPi), 'center');
    }
    for (let { size } = spacing[1], k = Math.ceil(y0 / size); k * size <= y1; k++) {
      const y = (y1 - k * size) * sy;
      if (k !== 0 && y > 10 && y < height - 10) text(baseX, y, numberText(k, size, false), 'right');
    }
    if (x0 < 0 && x1 > 0 && y0 < 0 && y1 > 0) text(-x0 * sx - 6, y1 * sy + 12, '0', 'right');
    const [nameX, nameY] = options.names;
    if (nameX) text(width - 10, Math.max(14, Math.min(height - 26, y1 * sy - 12)), nameX, 'right', { size: 14 });
    if (nameY) text(Math.max(12, Math.min(width - 30, -x0 * sx + 10)), 14, nameY, 'left', { size: 14 });
  }
  return { below, above };
}
