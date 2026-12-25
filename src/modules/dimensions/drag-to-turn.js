/** Turning a shape through the fourth dimension by pulling it. */
import { Vector3 } from 'three';
import { literalValue } from '../../core/literal.js';
import { moveFacing, roundedText } from '../../render/handles.js';

const NAMES = ['xw', 'yw', 'zw'];

/**
 * Pulling a point of the shape to the right turns it from x towards w, by one radian for each radius. This works
 * while the object is selected. Otherwise a drag turns the camera, as it does everywhere else.
 * @param {(props: object) => number} radiusOf
 */
export function dragToTurn(radiusOf) {
  let object = null, selected = false, from = null;
  return {
    update(state) { ({ object, selected } = state); },
    /** Remember where a drag would start. */
    picked(hit) {
      from = hit && { place: new Vector3(...hit.point), angles: NAMES.map((name) => literalValue(object.props[name])) };
      return hit;
    },
    /** A turn that a formula controls stays as it is. The others follow the pointer. */
    draggable: () => selected && from !== null && from.angles.some((x) => x !== null),
    drag(raycaster) {
      const to = moveFacing(raycaster, from.place), radius = radiusOf(object.props);
      if (!to) return null;
      const props = {};
      NAMES.forEach((name, i) => {
        if (from.angles[i] !== null) props[name] = roundedText(from.angles[i] + (to[i] - from.place.getComponent(i)) / radius);
      });
      return props;
    },
  };
}
