/** The part of a four-dimensional polytope that lies in one three-dimensional space. */
import { hullOf } from '../../math/polyhedron.js';
import { slicePoints, towards } from '../../math/polytope.js';
import { solidLook, solidReadouts } from '../../render/solid-props.js';

const FIRST = { corner: 0, edge: 1, polygon: 2, cell: 3 };

export const sliceType = {
  type: 'dimensions.slice',
  title: 'Slice of a polytope',
  valueKind: 'cellComplex',
  props: {
    source: { kind: 'ref', label: 'Polytope', accepts: 'cellComplex', default: null, group: 'Slice' },
    along: {
      kind: 'enum', label: 'Enters through', default: 'corner', group: 'Slice',
      options: [['corner', 'A corner first'], ['edge', 'An edge first'], ['polygon', 'A polygon first'], ['cell', 'A cell first'], ['w', 'The w axis, as turned']],
    },
    position: { kind: 'expr', label: 'Position', default: '0', group: 'From where it enters (1) to where it leaves (−1)' },
    ...solidLook,
  },

  compute({ source, along, position }) {
    const { polytope } = source;
    if (polytope?.dimension !== 4) throw Object.assign(new Error('Only a polytope in 4 dimensions has slices that are solids'), { prop: 'source' });
    if (!(position >= -1 && position <= 1)) throw Object.assign(new Error('Must be between −1 and 1'), { prop: 'position' });
    const normal = along === 'w' ? [0, 0, 0, 1] : towards(polytope, FIRST[along]);
    const heights = polytope.points.map((p) => p.reduce((sum, x, i) => sum + x * normal[i], 0));
    const low = Math.min(...heights), high = Math.max(...heights);
    const points = slicePoints(polytope, normal, low + ((high - low) * (position + 1)) / 2);
    try {
      return hullOf(points);
    } catch {
      throw Object.assign(new Error('Here the slice only touches the polytope and has no volume'), { prop: 'position' });
    }
  },
  readoutTitle: 'This slice',
  readouts: solidReadouts,
};
