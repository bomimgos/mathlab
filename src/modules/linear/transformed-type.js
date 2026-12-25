/**
 * The image of a surface under a matrix. Its value is itself a surface, so tangent planes, and later
 * flux and curvature, work on it without knowing that a matrix was involved.
 */
import { TransformedSurface } from '../../math/surface.js';
import { surfaceAppearance } from '../../render/surface-props.js';

export const transformedType = {
  type: 'linear.transformedSurface',
  title: 'Transformed surface',
  valueKind: 'surface',
  props: {
    surface: { kind: 'ref', label: 'Surface', accepts: 'surface', default: null, group: 'Map' },
    matrix: { kind: 'ref', label: 'Matrix', accepts: 'linearMap', default: null, group: 'Map' },
    ...surfaceAppearance('#d9705f'),
  },
  compute: ({ surface, matrix }) => new TransformedSurface(surface, matrix.matrix),
};
