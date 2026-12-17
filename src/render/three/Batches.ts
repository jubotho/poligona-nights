import * as THREE from 'three';

/**
 * Parts many models share, drawn together: every part of the same shape (and the same
 * material, or any flat colour) across all people and cars is one draw call, however
 * many people and cars there are. A phone pays for each draw call, not for each box.
 *
 * A model marks such parts (`batchable`) and is `adopt`ed once it is built: the parts
 * stay in the model, posed by it as before, but are no longer drawn by it. Each frame,
 * after the models are posed, `draw` collects the parts of every visible model in sight
 * into one InstancedMesh per kind.
 */

/**
 * How a part joins others: 'tint' = a flat-coloured part (MeshLambertMaterial, no
 * glow), batched by shape alone, each keeping its colour; 'same' = batched by shape and
 * material (lamps, tyres, rims, plates). The material may be swapped at any time.
 */
export type BatchMode = 'tint' | 'same';

/** Marks a part to be drawn with the others like it. */
export function batchable<T extends THREE.Mesh>(mesh: T, mode: BatchMode): T {
  mesh.userData.batch = mode;
  return mesh;
}

/** Marks every part of a model. */
export function batchAll(root: THREE.Object3D, mode: BatchMode): void {
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.userData.batch = mode;
  });
}

interface Owner {
  root: THREE.Object3D;
  parts: THREE.Mesh[];
  /** Radius round the model's origin that holds all of it (metres). */
  radius: number;
}

class Batch {
  mesh: THREE.InstancedMesh;
  count = 0;

  constructor(
    private readonly geo: THREE.BufferGeometry,
    private readonly material: THREE.Material,
    private readonly tint: boolean,
    private readonly parent: THREE.Object3D,
    renderOrder: number,
  ) {
    this.mesh = this.make(64);
    this.mesh.renderOrder = renderOrder;
  }

  private make(cap: number): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(this.geo, this.material, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (this.tint) {
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    // the models in sight are picked in `draw`; their parts are everywhere round the camera
    m.frustumCulled = false;
    m.count = 0;
    this.parent.add(m);
    return m;
  }

  push(matrix: THREE.Matrix4, color: THREE.Color | null): void {
    const cap = this.mesh.instanceMatrix.count;
    if (this.count === cap) {
      // twice the room, keeping what is already in
      const old = this.mesh;
      const grown = this.make(cap * 2);
      grown.renderOrder = old.renderOrder;
      (grown.instanceMatrix.array as Float32Array).set(old.instanceMatrix.array);
      if (old.instanceColor && grown.instanceColor) (grown.instanceColor.array as Float32Array).set(old.instanceColor.array);
      this.parent.remove(old);
      old.dispose();
      this.mesh = grown;
    }
    this.mesh.setMatrixAt(this.count, matrix);
    if (color) this.mesh.setColorAt(this.count, color);
    this.count++;
  }

  finish(): void {
    const m = this.mesh;
    m.count = this.count;
    m.visible = this.count > 0;
    if (!this.count) return;
    m.instanceMatrix.clearUpdateRanges();
    m.instanceMatrix.addUpdateRange(0, this.count * 16);
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) {
      m.instanceColor.clearUpdateRanges();
      m.instanceColor.addUpdateRange(0, this.count * 3);
      m.instanceColor.needsUpdate = true;
    }
  }
}

export class Batches {
  readonly group = new THREE.Group();
  private owners = new Map<THREE.Object3D, Owner>();
  private batches = new Map<string, Batch>();
  /** The one material of all flat-coloured parts: white, coloured per part. */
  private readonly tintMaterial = new THREE.MeshLambertMaterial({ color: 0xffffff });
  private readonly frustum = new THREE.Frustum();
  private readonly m4 = new THREE.Matrix4();
  private readonly sphere = new THREE.Sphere();
  stats = { parts: 0, calls: 0 };

  /** From now on the model's batchable parts are drawn here, not by the model. */
  adopt(root: THREE.Object3D, radius: number): void {
    const parts: THREE.Mesh[] = [];
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.userData.batch) parts.push(m);
    });
    for (const p of parts) p.visible = false;
    this.owners.set(root, { root, parts, radius });
  }

  /** The model is gone. */
  release(root: THREE.Object3D): void {
    this.owners.delete(root);
  }

  /** After the models are posed and the scene's matrices updated: their parts, in this frame's batches. */
  draw(camera: THREE.Camera): void {
    for (const b of this.batches.values()) b.count = 0;
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let parts = 0;
    for (const o of this.owners.values()) {
      if (!shown(o.root)) continue;
      this.sphere.center.setFromMatrixPosition(o.root.matrixWorld);
      this.sphere.radius = o.radius;
      if (!this.frustum.intersectsSphere(this.sphere)) continue;
      for (const p of o.parts) {
        // gone with the part of the car it was on (`DentedBody`)
        if (p.userData.off || !shownUpTo(p.parent, o.root)) continue;
        const mat = p.material as THREE.Material;
        const tint = p.userData.batch === 'tint';
        // the key is made again only when the part's material has been swapped
        const u = p.userData as { key?: string; keyMat?: THREE.Material };
        if (u.keyMat !== mat) {
          u.key = `${p.geometry.uuid}|${tint ? 'tint' : mat.uuid}`;
          u.keyMat = mat;
        }
        const key = u.key!;
        let b = this.batches.get(key);
        if (!b) this.batches.set(key, (b = new Batch(p.geometry, tint ? this.tintMaterial : mat, tint, this.group, p.renderOrder)));
        b.push(p.matrixWorld, tint ? (mat as THREE.MeshLambertMaterial).color : null);
        parts++;
      }
    }
    let calls = 0;
    for (const b of this.batches.values()) {
      b.finish();
      if (b.count) calls++;
    }
    this.stats.parts = parts;
    this.stats.calls = calls;
  }
}

/** The object and everything above it are visible. */
function shown(o: THREE.Object3D | null): boolean {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}

/** Everything from `o` up to `root` is visible (the part itself is hidden on purpose). */
function shownUpTo(o: THREE.Object3D | null, root: THREE.Object3D): boolean {
  for (; o && o !== root; o = o.parent) if (!o.visible) return false;
  return true;
}
