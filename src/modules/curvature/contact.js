/** Properties shared by objects that sit at one point of a surface. */
export const contact = {
  surface: { kind: 'ref', label: 'Surface', accepts: 'surface', default: null, group: 'Point' },
  u: { kind: 'expr', label: 'u', default: '0', group: 'Point' },
  v: { kind: 'expr', label: 'v', default: '0', group: 'Point' },
};

/** The selected surface, or else the first. */
export function chooseSurface({ document, selected }) {
  const surfaces = document.all().filter((object) => document.registry.get(object.type).valueKind === 'surface');
  return { surface: (surfaces.find(({ id }) => id === selected) ?? surfaces[0])?.id ?? null };
}

/** Start near the middle of the domain, but off centre, because the centre is often a special point. */
export function startAtMiddle(context) {
  const { surface } = chooseSurface(context);
  const domain = surface && context.evaluator.result(surface).value?.domain;
  if (!domain) return { surface };
  const at = ([low, high], share) => String(Number((low + share * (high - low)).toPrecision(4)));
  return { surface, u: at(domain.u, 0.45), v: at(domain.v, 0.6) };
}
