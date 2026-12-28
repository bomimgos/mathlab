/**
 * Draws a picture on a canvas. A picture is a list of simple items in the units of the plane, so the same list can also
 * become a PDF (paint-pdf.js) for LaTeX:
 *
 *   { type: 'line', lines, color, width, dash, alpha?, crisp? }   polylines x, y, x, y, …; widths and dashes in pixels
 *   { type: 'area', areas, color, alpha }                         polygons, painted as one shape
 *   { type: 'dot',  x, y, radius, color, ring? }
 *   { type: 'text', x, y, dx?, dy?, text, color, size?, align?, halo?, at? }   `at` is a place in pixels instead
 */
export const FONT = 'Inter, sans-serif';

/** Units of the plane to pixels, y upwards. */
export function projection({ x0, x1, y0, y1, width, height }) {
  const sx = width / (x1 - x0), sy = height / (y1 - y0);
  return { x: (x) => (x - x0) * sx, y: (y) => (y1 - y) * sy };
}

export function paint(context, items, window, { halo = null } = {}) {
  const to = projection(window);
  context.lineJoin = 'round';
  for (const item of items) {
    context.globalAlpha = item.alpha ?? 1;
    switch (item.type) {
      case 'line': {
        const shift = (v) => (item.crisp ? Math.round(v - 0.5) + 0.5 : v); // straight lines sharp on the pixel grid
        context.beginPath();
        for (const line of item.lines) {
          context.moveTo(shift(to.x(line[0])), shift(to.y(line[1])));
          for (let i = 2; i < line.length; i += 2) context.lineTo(shift(to.x(line[i])), shift(to.y(line[i + 1])));
        }
        context.lineCap = item.crisp ? 'butt' : 'round';
        context.setLineDash((item.dash ?? []).map((size) => size * Math.max(1, item.width / 2.5)));
        context.lineWidth = item.width;
        context.strokeStyle = item.color;
        context.stroke();
        context.setLineDash([]);
        break;
      }
      case 'area':
        context.beginPath();
        for (const area of item.areas) {
          context.moveTo(to.x(area[0]), to.y(area[1]));
          for (let i = 2; i < area.length; i += 2) context.lineTo(to.x(area[i]), to.y(area[i + 1]));
          context.closePath();
        }
        context.fillStyle = item.color;
        context.fill();
        break;
      case 'dot':
        context.beginPath();
        context.arc(to.x(item.x), to.y(item.y), item.radius, 0, 2 * Math.PI);
        context.fillStyle = item.color;
        context.fill();
        if (item.ring) { context.lineWidth = 2; context.strokeStyle = item.ring; context.stroke(); }
        break;
      case 'text': {
        const [x, y] = item.at ?? [to.x(item.x) + (item.dx ?? 0), to.y(item.y) + (item.dy ?? 0)];
        context.font = `${item.size ?? 14}px ${FONT}`;
        context.textAlign = item.align ?? 'left';
        context.textBaseline = 'middle';
        if (item.halo && halo) {
          context.lineWidth = 4;
          context.strokeStyle = halo;
          context.strokeText(item.text, x, y);
        }
        context.fillStyle = item.color;
        context.fillText(item.text, x, y);
        break;
      }
      default: throw new Error(`Unknown item ${item.type}`);
    }
  }
  context.globalAlpha = 1;
}
