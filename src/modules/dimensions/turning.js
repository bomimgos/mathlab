/** Turning through the fourth dimension: the settings that polytopes and surfaces share. */

const angle = (label, value) => ({ kind: 'expr', label, default: value, group: 'Turn, in radians' });

export const turnProps = {
  xw: angle('x towards w', '0.4'),
  yw: angle('y towards w', '0.2'),
  zw: angle('z towards w', '0'),
  xy: angle('x towards y', '0'),
};
/** Turns for math/polytope.js. The one from x to y comes first; it moves nothing out of view by itself. */
export const turnsOf = ({ xy, xw, yw, zw }) => [[0, 1, xy], [0, 3, xw], [1, 3, yw], [2, 3, zw]];

export const projectionProps = {
  projection: {
    kind: 'enum', label: 'Light', default: 'perspective', group: 'Shadow in three dimensions',
    options: [['perspective', 'From a point'], ['parallel', 'Parallel rays']],
  },
};
