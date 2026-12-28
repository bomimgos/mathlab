/**
 * The file format. A file holds what the person entered and never computed results, so improving an
 * algorithm improves old files too. Everything read from outside is checked before it is used.
 */
export const FORMAT = 'mathlab';
export const VERSION = 2;
const READABLE = [1, 2]; // version 1 had the 3D scene only
const MAX_OBJECTS = 5000;

/**
 * @param {object} [view] optional state of the 3D camera, stored as is
 * @param {Record<string, object>} [tools] what each other tool keeps besides objects, such as the LaTeX text
 */
export function serialize(document, view, tools) {
  return { format: FORMAT, version: VERSION, ...(view && { view }), ...(tools && { tools }), objects: document.all() };
}

export const toText = (document, view, tools) => JSON.stringify(serialize(document, view, tools), null, 2);

/** Parse and validate a file. Returns { objects, view, tools } or throws an Error that names the problem. */
export function fromText(text, registry) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('This is not a MathLab file: it is not valid JSON'); }
  if (data?.format !== FORMAT || !Array.isArray(data.objects)) throw new Error('This is not a MathLab file');
  if (!READABLE.includes(data.version)) throw new Error(`This file uses format version ${data.version}; this app reads version ${VERSION}`);
  const tools = data.tools && typeof data.tools === 'object' && !Array.isArray(data.tools) ? data.tools : {};
  return { objects: checkObjects(data, registry), view: checkView(data.view), tools };
}

/** Check the objects of a file, or of a figure inside one. */
export function checkObjects(data, registry) {
  if (!Array.isArray(data?.objects)) throw new Error('This is not a MathLab file');
  if (data.objects.length > MAX_OBJECTS) throw new Error(`This file has more than ${MAX_OBJECTS} objects`);

  const ids = new Set();
  return data.objects.map((object, index) => {
    const where = `Object ${index + 1}`;
    if (typeof object?.id !== 'string' || !object.id || ids.has(object.id)) throw new Error(`${where} has a missing or repeated id`);
    ids.add(object.id);
    if (typeof object.type !== 'string' || !registry.has(object.type)) throw new Error(`${where} has the unknown type “${object.type}”`);
    if (typeof object.name !== 'string' || !object.name.trim()) throw new Error(`${where} has no name`);
    if (typeof object.visible !== 'boolean') throw new Error(`${where} has no visibility`);
    try {
      const props = registry.completeProps(object.type, object.props ?? {});
      return { id: object.id, type: object.type, name: object.name, visible: object.visible, props };
    } catch (error) {
      throw new Error(`${where} (“${object.name}”): ${error.message}`);
    }
  });
}

function checkView(view) {
  const numbers = [view?.yaw, view?.pitch, view?.distance, ...(Array.isArray(view?.target) ? view.target : [])];
  if (numbers.length !== 6 || !numbers.every(Number.isFinite) || view.distance <= 0) return null;
  return { yaw: view.yaw, pitch: view.pitch, distance: view.distance, target: [...view.target], orthographic: view.orthographic === true };
}

/** Browser storage that never throws: it can be full, blocked or absent. */
export class Autosave {
  constructor(key) { this.key = key; }
  read() { try { return localStorage.getItem(this.key); } catch { return null; } }
  write(text) { try { localStorage.setItem(this.key, text); return true; } catch { return false; } }
}
