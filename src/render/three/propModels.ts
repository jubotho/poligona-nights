import * as THREE from 'three';
import type { PickupDef } from '../../data/world';
import { box, mat } from './parts';
import { glowTexture } from './textures';
import { parseColor } from './util';

/** Pickups and payphones. */
export function buildPickup(def: PickupDef): THREE.Group {
  const g = new THREE.Group();
  const spin = new THREE.Group();
  spin.name = 'spin';
  g.add(spin);
  const m = mat(def.color, 0.7);
  switch (def.glyph) {
    case 'cross':
      box(spin, mat('#f4f1ea', 0.25), 0.62, 0.62, 0.16, 0, 0, 0);
      box(spin, m, 0.46, 0.15, 0.2, 0, 0, 0);
      box(spin, m, 0.15, 0.46, 0.2, 0, 0, 0);
      break;
    case 'shield':
      box(spin, m, 0.56, 0.62, 0.14, 0, 0.04, 0);
      box(spin, mat('#dfe8ff', 0.3), 0.3, 0.34, 0.17, 0, 0.06, 0);
      break;
    case 'cash':
      box(spin, m, 0.6, 0.32, 0.08, 0, 0, 0);
      box(spin, mat('#eaffea', 0.3), 0.2, 0.2, 0.1, 0, 0, 0);
      break;
    case 'gun':
      box(spin, mat('#2a2c31'), 0.7, 0.13, 0.09, 0.05, 0.08, 0);
      box(spin, mat('#2a2c31'), 0.15, 0.3, 0.09, -0.18, -0.1, 0);
      box(spin, m, 0.12, 0.05, 0.1, 0.3, 0.17, 0);
      break;
    default:
      box(spin, m, 0.5, 0.42, 0.34, 0, 0, 0);
      box(spin, mat('#2a1420'), 0.3, 0.1, 0.2, 0, 0.26, 0);
  }
  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: glowTexture(), color: parseColor(def.color), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  halo.position.y = 0.12;
  halo.renderOrder = 10;
  g.add(halo);
  return g;
}

export function buildPayphone(): { group: THREE.Group; lampMat: THREE.MeshLambertMaterial; halo: THREE.Mesh } {
  const group = new THREE.Group();
  box(group, mat('#3c4654'), 0.12, 2.0, 0.12, 0, 1.0, 0, true);
  box(group, mat('#2f6fbd'), 0.5, 0.78, 0.62, 0.06, 1.55, 0, true);
  box(group, mat('#16181c'), 0.1, 0.4, 0.34, 0.32, 1.5, 0);
  const lampMat = new THREE.MeshLambertMaterial({ color: '#8fb8ff', emissive: '#6fa8ff', emissiveIntensity: 0.4 });
  box(group, lampMat, 0.56, 0.1, 0.68, 0.06, 1.99, 0);
  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: glowTexture(), color: '#ff2e88', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  halo.position.y = 0.13;
  halo.renderOrder = 10;
  group.add(halo);
  return { group, lampMat, halo };
}
