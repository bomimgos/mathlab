/** A 3 x 3 matrix as a map of space, with an optional path from the identity to it. */
import { combine, determinant, eigen, IDENTITY, rank, trace } from '../../math/linear.js';

const ENTRIES = [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => ({ i, j, prop: `m${i + 1}${j + 1}` })));
export const entryName = (i, j) => `m${i + 1}${j + 1}`;

export const matrixType = {
  type: 'linear.matrix',
  title: 'Matrix',
  valueKind: 'linearMap',
  props: {
    ...Object.fromEntries(ENTRIES.map(({ i, j, prop }) => [prop, {
      kind: 'expr', label: `Row ${i + 1}, column ${j + 1}`, default: i === j ? '1' : '0', columns: 3, group: 'Entries of A',
    }])),
    amount: { kind: 'expr', label: 'Amount', default: '1', group: 'From identity (0) to A (1)' },
    box: { kind: 'bool', label: 'Show image of the unit cube', default: true, display: true, group: 'Appearance' },
    eigen: { kind: 'bool', label: 'Show eigenvectors', default: true, display: true, group: 'Appearance' },
    color: { kind: 'color', label: 'Cube colour', default: '#7593c2', display: true, group: 'Appearance' },
  },

  compute({ amount, ...inputs }) {
    if (amount < 0 || amount > 1) throw Object.assign(new Error('Amount must be between 0 and 1'), { prop: 'amount' });
    const target = [0, 1, 2].map((i) => [0, 1, 2].map((j) => inputs[entryName(i, j)]));
    const matrix = combine(1 - amount, IDENTITY, amount, target);
    return { matrix, amount, det: determinant(matrix), trace: trace(matrix), rank: rank(matrix), eigen: eigen(matrix) };
  },

  readoutTitle: 'This map',
  readouts({ matrix, amount, det, trace: sum, rank: dimension, eigen: { real, complex } }) {
    const shape = ['a point', 'a line', 'a plane', 'all of space'][dimension];
    const orientation = dimension < 3 ? `Volume is flattened: the image is ${shape}`
      : det < 0 ? 'Volumes scale by |det|. The minus sign means space is turned inside out' : 'Every volume is multiplied by this';
    const rows = [
      { label: 'det', value: dimension < 3 ? 0 : det, note: orientation },
      { label: 'tr', value: sum, note: 'Sum of the diagonal, and of the eigenvalues' },
      { label: 'rank', value: dimension, note: `Dimension of the image, which is ${shape}` },
    ];
    if (amount < 1) matrix.forEach((row, i) => rows.push({ label: `row ${i + 1}`, value: row, note: i === 2 ? 'The map shown, partway from the identity to A' : '' }));
    real.forEach(({ value, multiplicity, vectors }, i) => {
      const label = real.length + (complex ? 1 : 0) > 1 ? `λ_${i + 1}` : 'λ';
      rows.push({ label, value, note: describe(value, multiplicity, vectors.length) });
      if (vectors.length < 3) vectors.forEach((vector) => rows.push({ label: 'v', value: vector, note: '' }));
    });
    if (complex) {
      const angle = (Math.atan2(complex.im, complex.re) * 180) / Math.PI;
      rows.push(
        { label: 'λ', value: `${short(complex.re)} ± ${short(complex.im)}i`, note: 'A complex pair: one plane has no direction that stays put' },
        { label: '|λ|', value: Math.hypot(complex.re, complex.im), note: 'How much one turn within that plane stretches, on average' },
        { label: 'angle', value: `${short(angle)}°`, note: 'How far it turns within that plane, seen in suitable coordinates' },
      );
    }
    return rows;
  },
};

const short = (x) => String(Number(x.toPrecision(5))).replace('-', '−');

function describe(value, multiplicity, dimension) {
  const effect = value === 0 ? 'flattened to zero' : value === 1 ? 'left alone' : value < 0 ? 'reversed and scaled' : 'only scaled';
  if (multiplicity === 1) return `Vectors along v are ${effect}`;
  if (dimension === 3) return `Every vector is ${effect}`;
  if (dimension === multiplicity) return `Repeated ${multiplicity} times: a whole plane of vectors is ${effect}`;
  return `Repeated ${multiplicity} times, but only ${dimension} independent eigenvector${dimension === 1 ? '' : 's'}: the matrix is defective`;
}
