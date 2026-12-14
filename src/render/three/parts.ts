import * as THREE from 'three';
import { parseColor } from './util';

/** Shared unit geometry and a cache of flat-colour materials for the procedural models. */
export const BOX = new THREE.BoxGeometry(1, 1, 1);
export const WHEEL = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 12).rotateX(Math.PI / 2);

export const mats = new Map<string, THREE.MeshLambertMaterial>();
/** Shared flat-colour material (optionally self-lit). */
export function mat(color: string, glow = 0): THREE.MeshLambertMaterial {
  const key = `${color}|${glow}`;
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color: parseColor(color) });
    if (glow > 0) {
      m.emissive = parseColor(color).clone();
      m.emissiveIntensity = glow;
    }
    mats.set(key, m);
  }
  return m;
}

export function box(parent: THREE.Object3D, m: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number, shadow = false): THREE.Mesh {
  const mesh = new THREE.Mesh(BOX, m);
  mesh.scale.set(sx, sy, sz);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  parent.add(mesh);
  return mesh;
}
