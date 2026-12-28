/** The axis triad in the corner: shows the orientation, and turns the view when an end is clicked. */
const SVG = 'http://www.w3.org/2000/svg';
const RADIUS = 34;
const ENDS = [
  { name: 'x', axis: [1, 0, 0], color: '#fe3b3d', view: [0, 0], title: 'Look along x' },
  { name: 'y', axis: [0, 1, 0], color: '#44bb47', view: [Math.PI / 2, 0], title: 'Look along y' },
  { name: 'z', axis: [0, 0, 1], color: '#4b90ff', view: [-Math.PI / 2, Math.PI / 2], title: 'Look from above' },
  { name: '', axis: [-1, 0, 0], color: '#fe3b3d', view: [Math.PI, 0], title: 'Look along x from behind' },
  { name: '', axis: [0, -1, 0], color: '#44bb47', view: [-Math.PI / 2, 0], title: 'Look along y from the front' },
  { name: '', axis: [0, 0, -1], color: '#4b90ff', view: [-Math.PI / 2, -Math.PI / 2], title: 'Look from below' },
];

export function createGizmo(viewport) {
  const make = (tag, attributes = {}) => {
    const element = document.createElementNS(SVG, tag);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
  };
  const svg = make('svg', { viewBox: '-48 -48 96 96', class: 'gizmo', role: 'group', 'aria-label': 'View direction' });
  const parts = ENDS.map((end) => {
    const group = make('g', { tabindex: 0, role: 'button', 'aria-label': end.title });
    const title = make('title');
    title.textContent = end.title;
    // Solid towards the positive end, dotted towards the negative one. Dashes of length 0 with round caps are dots.
    const line = make('line', { stroke: end.color, 'stroke-width': 2, 'stroke-linecap': 'round', ...(!end.name && { 'stroke-dasharray': '0 4.5' }) });
    const disc = make('circle', { r: end.name ? 9 : 6, fill: end.name ? end.color : 'var(--sky)', stroke: end.color, 'stroke-width': 1.5 });
    const text = make('text', { 'text-anchor': 'middle', dy: '0.34em' });
    text.textContent = end.name;
    group.append(title, line, disc, text);
    const turn = () => { viewport.rig.look(...end.view); viewport.invalidate(); };
    group.addEventListener('click', turn);
    group.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      event.stopPropagation();
      turn();
    });
    svg.append(group);
    return { ...end, group, line, disc, text };
  });

  viewport.on('drawn', ({ right, up, back }) => {
    const along = (axis, vector) => axis[0] * vector.x + axis[1] * vector.y + axis[2] * vector.z;
    for (const part of parts) {
      const x = along(part.axis, right) * RADIUS, y = -along(part.axis, up) * RADIUS;
      part.depth = along(part.axis, back);
      part.line.setAttribute('x2', x); part.line.setAttribute('y2', y);
      part.disc.setAttribute('cx', x); part.disc.setAttribute('cy', y);
      part.text.setAttribute('x', x); part.text.setAttribute('y', y);
      part.group.setAttribute('opacity', part.depth < -0.05 ? 0.45 : 1);
    }
    // Later SVG elements cover earlier ones, so order by depth, touching the page only when it changes.
    const order = parts.toSorted((a, b) => a.depth - b.depth).map((part) => part.group);
    if (order.some((group, i) => svg.children[i] !== group) && !svg.contains(document.activeElement)) svg.append(...order);
  });
  return svg;
}
