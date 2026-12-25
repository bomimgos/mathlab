import { chooseSurface } from './contact.js';
import { examples } from './examples.js';
import { geodesicType } from './geodesic-type.js';
import { createGeodesicView } from './geodesic-view.js';
import { mapType } from './map-type.js';
import { createMapView } from './map-view.js';
import { pointType } from './point-type.js';
import { createPointView } from './point-view.js';

export function install({ registry, addExamples }) {
  registry.register({ ...mapType, createView: createMapView, initialProps: chooseSurface });
  registry.register({ ...pointType, createView: createPointView });
  registry.register({ ...geodesicType, createView: createGeodesicView });
  addExamples(examples);
}
