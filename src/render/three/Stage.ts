import * as THREE from 'three';

/**
 * The group the models of the actors hang in. three works out the matrices of every object
 * of a scene each frame, in sight or not, moved or not: with a hundred cars of thirty parts
 * each that was a fifth of a phone's frame. Here a model that `rest`s is passed over: its
 * matrices stay as they were last worked out. The view rests a model that is out of the
 * camera's sight (hidden, so nothing reads its matrices) and one that stands as it stood
 * (a parked car), and wakes it in the frame something of it moves.
 *
 * The stage itself stands at the scene's origin and is never moved.
 */
export class Stage extends THREE.Group {
  override updateMatrixWorld(force?: boolean): void {
    const children = this.children;
    for (let i = 0, l = children.length; i < l; i++) {
      const child = children[i]!;
      if (child.userData.rests !== true) child.updateMatrixWorld(force);
    }
  }
}

/** From now on the model's matrices are left as they are (`on`), or worked out each frame again. Only for a child of a `Stage`. */
export function rest(model: THREE.Object3D, on: boolean): void {
  model.userData.rests = on;
}

/** Whether the model's matrices were left as they were in this frame. */
export const rests = (model: THREE.Object3D): boolean => model.userData.rests === true;

/**
 * How many models a frame builds. Building one takes milliseconds (a lorry's many), and
 * five cars that came near together were one long frame: a frame builds for `ms` and leaves
 * the rest to the next ones. The model that goes over the time is the last of its frame, so
 * every frame builds one at least.
 */
export class BuildPace {
  private spent = 0;

  constructor(private readonly ms: number) {}

  /** A new frame. */
  frame(): void {
    this.spent = 0;
  }

  /** Whether one more may be built in this frame. `must`: it cannot wait for the next. */
  may(must = false): boolean {
    return must || this.spent < this.ms;
  }

  /** One was built, and took this long. */
  took(ms: number): void {
    this.spent += ms;
  }
}

/** What the camera sees this frame. */
export class Sight {
  private readonly frustum = new THREE.Frustum();
  private readonly m4 = new THREE.Matrix4();
  private readonly ball = new THREE.Sphere();
  private readonly eye = new THREE.Vector3();
  private readonly axis = new THREE.Vector3();
  private deep = Infinity;

  /**
   * The camera as it is placed now (its matrices worked out). `deep`: how deep into the
   * view the fog lets anything be told, metres along the camera's axis (the fog's far end,
   * which is measured the same way). What lies wholly past it is the fog's colour on ground
   * of the fog's colour: not in sight, though the lens reaches further.
   */
  from(camera: THREE.Camera, deep = Infinity): this {
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.deep = deep;
    if (deep < Infinity) {
      camera.getWorldPosition(this.eye);
      camera.getWorldDirection(this.axis);
    }
    return this;
  }

  /**
   * Whether a ball of `r` metres round a point is in sight, all of it or a part. `aloft`:
   * it may stand against the sky, where the fog's colour hides nothing (an aeroplane).
   */
  sees(x: number, y: number, z: number, r: number, aloft = false): boolean {
    if (!aloft && this.deep < Infinity) {
      const e = this.eye,
        a = this.axis;
      if ((x - e.x) * a.x + (y - e.y) * a.y + (z - e.z) * a.z - r > this.deep) return false;
    }
    this.ball.center.set(x, y, z);
    this.ball.radius = r;
    return this.frustum.intersectsSphere(this.ball);
  }
}
