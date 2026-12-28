/**
 * Writes a picture (see paint-canvas.js) as a one-page PDF, which LaTeX can include. Lines stay lines, so a graph is as
 * sharp in print as the text around it.
 *
 * A PDF is a list of numbered objects and a table that says at which byte each one starts. The drawing itself is a text
 * of short commands: "10 20 m" moves the pen, "30 40 l" draws a line to a point, "S" strokes it.
 */
import { projection } from './paint-canvas.js';

const POINTS = 0.75; // points per CSS pixel
const n = (value) => String(Number(value.toFixed(2)));
const channels = (color) => [1, 3, 5].map((i) => n(parseInt(color.slice(i, i + 2), 16) / 255)).join(' ');

/** Widths of the characters from space to ~ in Helvetica, in thousandths of the size. */
const WIDTHS = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556,
  278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667,
  944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500,
  278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
/** Greek letters live in a second standard font, in the places of Latin ones. */
const GREEK = { π: 'p', θ: 'q', α: 'a', β: 'b', γ: 'g', δ: 'd', ε: 'e', λ: 'l', μ: 'm', σ: 's', τ: 't', φ: 'f', ω: 'w', Δ: 'D', Σ: 'S', Ω: 'W', '∞': '\xa5', '√': '\xd6', '≤': '\xa3', '≥': '\xb3' };
const LATIN = { '−': '\x96', '–': '\x96', '’': '\x92', '′': "'" };

/** Split text into runs of one font each, with their widths. */
function runs(text) {
  const list = [];
  for (const letter of text) {
    const greek = Object.hasOwn(GREEK, letter);
    const code = greek ? GREEK[letter] : LATIN[letter] ?? (letter.charCodeAt(0) < 256 ? letter : '?');
    const width = greek ? 560 : letter === '−' ? 556 : WIDTHS[letter.charCodeAt(0) - 32] ?? 556;
    const font = greek ? 'F2' : 'F1';
    if (list.at(-1)?.font === font) { list.at(-1).text += code; list.at(-1).width += width; } else list.push({ font, text: code, width });
  }
  return list;
}

const quoted = (text) => `(${text.replace(/[\\()]/g, '\\$&')})`;

function drawing(items, window) {
  const to = projection(window);
  const X = (x) => n(to.x(x) * POINTS), Y = (y) => n((window.height - to.y(y)) * POINTS);
  const alphas = new Map();
  const alpha = (value = 1) => {
    if (!alphas.has(value)) alphas.set(value, `G${alphas.size}`);
    return `/${alphas.get(value)} gs`;
  };
  const out = ['1 j', `0 0 ${n(window.width * POINTS)} ${n(window.height * POINTS)} re W n`];
  for (const item of items) {
    out.push(alpha(item.alpha));
    if (item.type === 'line') {
      const scale = Math.max(1, item.width / 2.5);
      out.push(`${channels(item.color)} RG ${n(item.width * POINTS)} w ${item.crisp ? 0 : 1} J [${(item.dash ?? []).map((size) => n(size * scale * POINTS)).join(' ')}] 0 d`);
      for (const line of item.lines) {
        out.push(`${X(line[0])} ${Y(line[1])} m`);
        for (let i = 2; i < line.length; i += 2) out.push(`${X(line[i])} ${Y(line[i + 1])} l`);
      }
      out.push('S');
    } else if (item.type === 'area') {
      out.push(`${channels(item.color)} rg`);
      for (const area of item.areas) {
        out.push(`${X(area[0])} ${Y(area[1])} m`);
        for (let i = 2; i < area.length; i += 2) out.push(`${X(area[i])} ${Y(area[i + 1])} l`);
        out.push('h');
      }
      out.push('f');
    } else if (item.type === 'dot') {
      // Four curves make a circle; 0.5523 is how far their handles reach.
      const x = to.x(item.x) * POINTS, y = (window.height - to.y(item.y)) * POINTS, r = item.radius * POINTS, k = 0.5523 * r;
      const p = (...list) => list.map(n).join(' ');
      out.push(`${channels(item.color)} rg ${p(x + r, y)} m ${p(x + r, y + k, x + k, y + r, x, y + r)} c ${p(x - k, y + r, x - r, y + k, x - r, y)} c ${p(x - r, y - k, x - k, y - r, x, y - r)} c ${p(x + k, y - r, x + r, y - k, x + r, y)} c h f`);
    } else if (item.type === 'text') {
      const size = item.size ?? 14;
      const [px, py] = item.at ?? [to.x(item.x) + (item.dx ?? 0), to.y(item.y) + (item.dy ?? 0)];
      const parts = runs(item.text);
      const width = (parts.reduce((total, part) => total + part.width, 0) / 1000) * size;
      const left = px - { left: 0, center: width / 2, right: width }[item.align ?? 'left'];
      out.push(`BT ${channels(item.color)} rg ${n(left * POINTS)} ${n((window.height - py - size * 0.36) * POINTS)} Td`,
        ...parts.map((part) => `/${part.font} ${n(size * POINTS)} Tf ${quoted(part.text)} Tj`), 'ET');
    }
  }
  return { content: out.join('\n'), alphas };
}

const bytes = (text) => Uint8Array.from(text, (letter) => letter.charCodeAt(0) & 255);

/** @returns {Uint8Array} */
export function toPdf(items, window) {
  const { content, alphas } = drawing(items, window);
  const box = `[0 0 ${n(window.width * POINTS)} ${n(window.height * POINTS)}]`;
  const states = [...alphas].map(([value, name]) => `/${name} << /ca ${n(value)} /CA ${n(value)} >>`).join(' ');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    // The group keeps see-through colours right when the page they are put on is mixed in another way.
    `<< /Type /Page /Parent 2 0 R /MediaBox ${box} /Contents 4 0 R /Group << /S /Transparency /CS /DeviceRGB >> /Resources << /ExtGState << ${states} >> /Font << /F1 5 0 R /F2 6 0 R >> >> >>`,
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Symbol >>',
  ];
  let text = '%PDF-1.5\n';
  const offsets = objects.map((object, i) => {
    const offset = text.length;
    text += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const table = text.length;
  text += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}`;
  text += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`;
  return bytes(text);
}
