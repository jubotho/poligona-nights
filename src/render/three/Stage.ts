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

/** What the camera sees this frame. */
export class Sight {
  private readonly frustum = new THREE.Frustum();
  private readonly m4 = new THREE.Matrix4();
  private readonly ball = new THREE.Sphere();

  /** The camera as it is placed now (its matrices worked out). */
  from(camera: THREE.Camera): this {
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    return this;
  }

  /** Whether a ball of `r` metres round a point is in sight, all of it or a part. */
  sees(x: number, y: number, z: number, r: number): boolean {
    this.ball.center.set(x, y, z);
    this.ball.radius = r;
    return this.frustum.intersectsSphere(this.ball);
  }
}
