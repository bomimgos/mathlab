/** Many dots or lines of constant thickness on screen, each kind in one draw call. */
import { Color, CylinderGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, SphereGeometry, Vector3 } from 'three';

const ball = new SphereGeometry(1, 16, 12);
const rod = new CylinderGeometry(1, 1, 1, 8).translate(0, 0.5, 0);
const Y = new Vector3(0, 1, 0);
const a = new Vector3(), b = new Vector3(), size = new Vector3(), turn = new Quaternion(), matrix = new Matrix4(), tint = new Color();

class Marks {
  constructor(shape) {
    this.shape = shape;
    this.material = new MeshBasicMaterial();
    this.items = [];
    this.mesh = new InstancedMesh(shape, this.material, 0);
    this.mesh.frustumCulled = false;
  }

  /** The mesh is replaced when it has become too small, so ask for `mesh` through the parent given here. */
  set(items, parent) {
    this.items = items;
    if (this.mesh.instanceMatrix.count < items.length || !this.mesh.parent) {
      this.mesh.removeFromParent();
      this.mesh.dispose();
      this.mesh = new InstancedMesh(this.shape, this.material, Math.max(16, items.length));
      this.mesh.frustumCulled = false;
      parent.add(this.mesh);
    }
    this.mesh.count = items.length;
    items.forEach(({ color }, i) => this.mesh.setColorAt(i, tint.set(color)));
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.frame(() => 1e-6); // thin until the first drawing, so that framing the view ignores the thickness
  }

  frame(pixelSize) {
    this.items.forEach((item, i) => this.mesh.setMatrixAt(i, this.place(item, pixelSize)));
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.boundingBox = this.mesh.boundingSphere = null;
  }

  dispose() {
    this.mesh.dispose();
    this.material.dispose();
  }
}

/** Items are { point, color, pixels }. */
export class Dots extends Marks {
  constructor() { super(ball); }

  place({ point, pixels }, pixelSize) {
    return matrix.makeScale(...size.setScalar(pixels * pixelSize(a.fromArray(point)))).setPosition(a);
  }

  /** The nearest dot under the pointer, as a pick result with its `index`, or null. */
  pick(raycaster, pixelSize, reach = 12) {
    const { ray } = raycaster;
    let best = null;
    this.items.forEach(({ point }, index) => {
      a.fromArray(point);
      const along = b.copy(a).sub(ray.origin).dot(ray.direction), near = reach * pixelSize(a), miss = ray.distanceToPoint(a);
      if (along <= 0 || miss > near || (best && best.miss < miss)) return;
      best = { distance: along - near, point, miss, index };
    });
    return best;
  }
}

/** Items are { from, to, color, pixels }, where pixels is the thickness. */
export class Rods extends Marks {
  constructor() { super(rod); }

  place({ from, to, pixels }, pixelSize) {
    a.fromArray(from);
    b.fromArray(to).sub(a);
    const length = b.length();
    turn.setFromUnitVectors(Y, length > 0 ? b.divideScalar(length) : Y);
    const radius = (pixels / 2) * pixelSize(b.fromArray(to).add(a).multiplyScalar(0.5));
    return matrix.compose(a, turn, size.set(radius, length || 1e-9, radius));
  }

  /** The nearest rod under the pointer, as a pick result with its `index`, or null. */
  pick(raycaster, pixelSize, reach = 6) {
    const { ray } = raycaster;
    let best = null;
    this.items.forEach(({ from, to }, index) => {
      const miss = Math.sqrt(ray.distanceSqToSegment(a.fromArray(from), b.fromArray(to), null, size));
      const along = b.copy(size).sub(ray.origin).dot(ray.direction), near = reach * pixelSize(size);
      if (along <= 0 || miss > near || (best && best.distance < along)) return;
      best = { distance: along, point: size.toArray(), index };
    });
    return best;
  }
}
