/**
 * Keeps one 3D view per object in step with the document and its computed values.
 *
 * A module's createView(context) returns:
 *   object3D                               what to draw
 *   update({ object, value, selected, visible })   called after any change; value is the latest valid one
 *   frame(pixelSize)?                      called before each drawing, for screen-sized parts
 *   pick(raycaster, pixelSize)?            nearest hit as { distance, point, ... }, or null
 *   drag(raycaster)?                       new property values while dragging, or null for no change
 *   draggable()?                           whether a drag may start now
 *   dispose()                              release GPU memory
 */
export class SceneSync {
  #views = new Map();
  #selected = null;

  constructor({ document, evaluator, scene, labels, invalidate }) {
    Object.assign(this, { document, evaluator, scene, invalidate });
    this.context = {
      labels,
      /** Ray hit on another object's view, so that a point can be dragged along a surface. */
      pick: (id, raycaster) => this.#views.get(id)?.view.pick?.(raycaster, this.pixelSize) ?? null,
    };
    this.pixelSize = () => 1;
    this.stop = evaluator.on('evaluated', ({ changed, edited }) => {
      for (const id of new Set([...edited, ...changed])) this.#sync(id);
      invalidate();
    });
    // The document may have been loaded before there was anything to draw it.
    for (const { id } of document.all()) if (evaluator.result(id)) this.#sync(id);
  }

  /** Remove everything from the scene and stop listening. */
  dispose() {
    this.stop();
    for (const { view } of this.#views.values()) { this.scene.remove(view.object3D); view.dispose(); }
    this.#views.clear();
  }

  view(id) { return this.#views.get(id)?.view ?? null; }

  select(id) {
    const before = this.#selected;
    this.#selected = id;
    for (const each of new Set([before, id])) if (each !== null) this.#sync(each);
    this.invalidate();
  }

  /** Make every view again, after a change of colours that views read only while they build. */
  rebuild() {
    for (const [id, entry] of this.#views) {
      this.scene.remove(entry.view.object3D);
      entry.view.dispose();
      const { type } = this.document.get(id);
      entry.view = this.document.registry.get(type).createView({ ...this.context, id });
      this.scene.add(entry.view.object3D);
      this.#sync(id);
    }
    this.invalidate();
  }

  frame(pixelSize) {
    this.pixelSize = pixelSize;
    for (const { view } of this.#views.values()) if (view.object3D.visible) view.frame?.(pixelSize);
  }

  /** The nearest visible object under a ray. */
  pick(raycaster) {
    let best = null;
    for (const [id, { view }] of this.#views) {
      if (!view.object3D.visible) continue;
      const hit = view.pick?.(raycaster, this.pixelSize);
      if (hit && (!best || hit.distance < best.hit.distance)) best = { id, hit };
    }
    return best;
  }

  #sync(id) {
    const object = this.document.get(id);
    const entry = this.#views.get(id);
    if (!object) {
      if (entry) {
        this.scene.remove(entry.view.object3D);
        entry.view.dispose();
        this.#views.delete(id);
      }
      return;
    }
    const definition = this.document.registry.get(object.type);
    if (!definition.createView) return;
    const { value } = this.evaluator.result(id);
    // While a formula is half typed there is no value. Keep showing the last valid one, unless an
    // object this one was attached to no longer exists.
    const shown = value ?? entry?.value;
    if (shown === undefined || shown === null) return;
    const view = entry?.view ?? definition.createView({ ...this.context, id });
    if (!entry) this.scene.add(view.object3D);
    this.#views.set(id, { view, value: shown });
    const orphaned = Object.entries(definition.props)
      .some(([prop, spec]) => spec.kind === 'ref' && !this.document.has(object.props[prop]));
    const visible = object.visible && !orphaned;
    view.object3D.visible = visible;
    view.update({ object, value: shown, selected: id === this.#selected, visible });
  }
}
