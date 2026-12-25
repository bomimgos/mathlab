/** Appearance settings read by surface-view.js. Every type whose value is a surface includes them. */
const shared = { display: true, group: 'Appearance' };

export const surfaceAppearance = (color) => ({
  color: { kind: 'color', label: 'Colour', default: color, ...shared },
  opacity: { kind: 'number', label: 'Opacity', default: 1, min: 0.1, max: 1, step: 0.05, ...shared },
  lines: { kind: 'bool', label: 'Show u and v lines', default: true, ...shared },
  resolution: { kind: 'number', label: 'Grid cells per side', default: 128, min: 8, max: 400, step: 8, integer: true, ...shared },
});
