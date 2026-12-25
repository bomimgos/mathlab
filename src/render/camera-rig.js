/**
 * Turntable camera with perspective and orthographic projection.
 *
 * The state is a target point, two angles and a distance. The camera's axes are computed directly from
 * the angles, so looking straight down is an ordinary view. A look-at construction would fail there,
 * because the viewing direction and the "up" hint become parallel.
 *
 * Input changes a goal, and the visible state follows it with exponential smoothing. The step
 * 1 - exp(-dt / tau) depends on elapsed time, so motion feels the same at 60 Hz and 144 Hz.
 */
import { MathUtils, Matrix4, OrthographicCamera, PerspectiveCamera, Vector3 } from 'three';

const FIELD_OF_VIEW = 35;
const HALF_TAN = Math.tan(MathUtils.degToRad(FIELD_OF_VIEW / 2));
const SMOOTHING = 0.055; // seconds
const LIMITS = { min: 1e-3, max: 1e5 };
const HOME = { yaw: -Math.PI / 3.2, pitch: 0.42, distance: 13, target: [0, 0, 0] };

export class CameraRig {
  #perspective = new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.1, 1000);
  #orthographic = new OrthographicCamera(-1, 1, 1, -1, 0, 1000);
  #size = { width: 1, height: 1 };
  right = new Vector3();
  up = new Vector3();
  back = new Vector3(); // from the target towards the camera

  constructor() {
    this.orthographic = false;
    this.goal = { yaw: HOME.yaw, pitch: HOME.pitch, distance: HOME.distance, target: new Vector3(...HOME.target) };
    this.state = { ...this.goal, target: this.goal.target.clone() };
    this.instant = false; // set when the person prefers reduced motion
    this.#apply();
  }

  get camera() { return this.orthographic ? this.#orthographic : this.#perspective; }

  resize(width, height) {
    this.#size = { width, height };
    this.#apply();
  }

  /** World length covered by one pixel at a point. Used to keep markers a constant size on screen. */
  pixelSize(point) {
    const depth = this.orthographic ? this.state.distance : this.back.dot(scratch.copy(this.camera.position).sub(point));
    return (2 * HALF_TAN * Math.max(depth, 1e-6)) / this.#size.height;
  }

  orbit(dx, dy) {
    this.goal.yaw -= dx * 0.0065;
    this.goal.pitch = MathUtils.clamp(this.goal.pitch + dy * 0.0065, -Math.PI / 2, Math.PI / 2);
  }

  /** Move so that the target plane follows the pointer exactly. */
  pan(dx, dy) {
    const size = (2 * HALF_TAN * this.goal.distance) / this.#size.height;
    this.goal.target.addScaledVector(this.right, -dx * size).addScaledVector(this.up, dy * size);
  }

  /**
   * Zoom about the point under the pointer. Scaling the distance and the offset of the target from that
   * point by the same factor leaves its position on screen unchanged.
   * @param {number} factor below 1 moves closer
   * @param {number} x @param {number} y pointer position in pixels from the top left
   */
  zoom(factor, x = this.#size.width / 2, y = this.#size.height / 2) {
    const distance = MathUtils.clamp(this.goal.distance * factor, LIMITS.min, LIMITS.max);
    const applied = distance / this.goal.distance;
    const size = (2 * HALF_TAN * this.goal.distance) / this.#size.height;
    scratch.set(0, 0, 0)
      .addScaledVector(this.right, (x - this.#size.width / 2) * size)
      .addScaledVector(this.up, (this.#size.height / 2 - y) * size);
    this.goal.target.addScaledVector(scratch, 1 - applied);
    this.goal.distance = distance;
  }

  /** Turn to given angles by the shorter way round. */
  look(yaw, pitch) {
    const turn = 2 * Math.PI;
    this.goal.yaw = this.state.yaw + MathUtils.euclideanModulo(yaw - this.state.yaw + Math.PI, turn) - Math.PI;
    this.goal.pitch = pitch;
  }

  frame(center, radius) {
    const aspect = Math.min(1, this.#size.width / this.#size.height);
    this.goal.target.copy(center);
    this.goal.distance = MathUtils.clamp((Math.max(radius, 1e-3) * 1.15) / (Math.sin(MathUtils.degToRad(FIELD_OF_VIEW / 2)) * aspect), LIMITS.min, LIMITS.max);
  }

  home() {
    this.look(HOME.yaw, HOME.pitch);
    this.goal.distance = HOME.distance;
    this.goal.target.set(...HOME.target);
  }

  save() {
    const { yaw, pitch, distance, target } = this.goal;
    return { yaw, pitch, distance, target: target.toArray(), orthographic: this.orthographic };
  }

  restore(view) {
    this.goal.yaw = view.yaw;
    this.goal.pitch = MathUtils.clamp(view.pitch, -Math.PI / 2, Math.PI / 2);
    this.goal.distance = MathUtils.clamp(view.distance, LIMITS.min, LIMITS.max);
    this.goal.target.fromArray(view.target);
    this.orthographic = view.orthographic;
    this.#follow(1);
  }

  /** Advance towards the goal. Returns true while still moving. */
  update(seconds) {
    const { state, goal } = this;
    const remaining = Math.max(
      Math.abs(goal.yaw - state.yaw), Math.abs(goal.pitch - state.pitch),
      Math.abs(goal.distance - state.distance) / state.distance, goal.target.distanceTo(state.target) / state.distance,
    );
    const settled = this.instant || remaining < 1e-4;
    this.#follow(settled ? 1 : 1 - Math.exp(-seconds / SMOOTHING));
    return !settled;
  }

  #follow(amount) {
    const { state, goal } = this;
    for (const key of ['yaw', 'pitch', 'distance']) state[key] = amount === 1 ? goal[key] : state[key] + (goal[key] - state[key]) * amount;
    state.target.lerp(goal.target, amount);
    this.#apply();
  }

  #apply() {
    const { yaw, pitch, distance, target } = this.state;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    this.right.set(-sy, cy, 0);
    this.back.set(cp * cy, cp * sy, sp);
    this.up.set(-sp * cy, -sp * sy, cp);

    const camera = this.camera;
    const aspect = this.#size.width / this.#size.height;
    if (this.orthographic) {
      // Stand far back so that nothing in view is behind the camera. Distance only sets the scale.
      camera.position.copy(target).addScaledVector(this.back, distance * 50);
      camera.top = HALF_TAN * distance;
      camera.bottom = -camera.top;
      camera.right = camera.top * aspect;
      camera.left = -camera.right;
      camera.far = distance * 100;
    } else {
      camera.position.copy(target).addScaledVector(this.back, distance);
      camera.aspect = aspect;
      // A fixed ratio keeps depth precision the same at every scale.
      camera.near = distance / 100;
      camera.far = distance * 100;
    }
    camera.quaternion.setFromRotationMatrix(basis.makeBasis(this.right, this.up, this.back));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}

const scratch = new Vector3();
const basis = new Matrix4();
