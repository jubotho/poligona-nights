import * as THREE from 'three';
import { BOOTH } from '../../data/booths';
import type { PickupDef } from '../../data/world';
import { box, mat } from './parts';
import { lettering } from './workParts';
import { makeCanvas, parseColor } from './util';

/** Pickups and phone booths. */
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
    case 'cash':
      box(spin, m, 0.6, 0.32, 0.08, 0, 0, 0);
      box(spin, mat('#eaffea', 0.3), 0.2, 0.2, 0.1, 0, 0, 0);
      break;
    case 'envelope':
      // an envelope, its flap a darker strip
      box(spin, m, 0.62, 0.4, 0.05, 0, 0, 0);
      box(spin, mat('#c94f4f', 0.4), 0.14, 0.12, 0.06, 0.2, 0.1, 0);
      break;
    case 'box':
      // a parcel tied with string
      box(spin, m, 0.56, 0.44, 0.44, 0, 0, 0);
      box(spin, mat('#efe6d0', 0.3), 0.58, 0.06, 0.46, 0, 0, 0);
      box(spin, mat('#efe6d0', 0.3), 0.06, 0.46, 0.46, 0, 0, 0);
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

const GLASS = new THREE.MeshLambertMaterial({ color: '#a9d6e6', transparent: true, opacity: 0.2, depthWrite: false });
const SIGN = new THREE.PlaneGeometry(1, 1);

/** What `buildBooth` hands back: the lit band under its roof and the glow on the ground are coloured each frame by how it stands to the player. */
export interface BoothModel {
  group: THREE.Group;
  lampMat: THREE.MeshLambertMaterial;
  halo: THREE.Mesh;
  haloMat: THREE.MeshBasicMaterial;
}

/**
 * A phone booth, a metre square and open at the front (+x): glass on three sides over yellow
 * panels, the phone on its back wall, a lit band with its name under the roof. Metres.
 */
export function buildBooth(): BoothModel {
  const group = new THREE.Group();
  const frame = mat('#22282e');
  const panel = mat('#f2b61a');
  box(group, mat('#2e343b'), 1.04, 0.06, 1.04, 0, 0.03, 0);
  for (const x of [-0.47, 0.47]) for (const z of [-0.47, 0.47]) box(group, frame, 0.07, 2.2, 0.07, x, 1.1, z, true);
  // the back wall and the two sides: a panel to the knee, glass above it
  box(group, panel, 0.04, 0.7, 0.9, -0.47, 0.41, 0, true);
  box(group, GLASS, 0.03, 1.36, 0.9, -0.47, 1.44, 0);
  for (const z of [-0.47, 0.47]) {
    box(group, panel, 0.9, 0.7, 0.04, 0, 0.41, z, true);
    box(group, GLASS, 0.9, 1.36, 0.03, 0, 1.44, z);
  }
  box(group, frame, 1.12, 0.1, 1.12, 0, 2.3, 0, true);
  // the band under the roof: the booth's lamp, its name in dark letters on every side
  const lampMat = new THREE.MeshLambertMaterial({ color: '#8fb8ff', emissive: '#6fa8ff', emissiveIntensity: 0.4 });
  box(group, lampMat, 1.08, 0.2, 1.08, 0, 2.15, 0);
  const word = lettering(BOOTH.sign, '#0b0f12');
  for (const [x, z, turn] of [[0.545, 0, Math.PI / 2], [0, 0.545, 0], [0, -0.545, Math.PI], [-0.545, 0, -Math.PI / 2]] as const) {
    const sign = new THREE.Mesh(SIGN, word);
    sign.scale.set(0.96, 0.15, 1);
    sign.position.set(x, 2.15, z);
    sign.rotation.y = turn;
    group.add(sign);
  }
  // the phone on the back wall: its board, the set with a small green screen and keys, the receiver, a shelf
  box(group, mat('#15181c'), 0.05, 0.72, 0.52, -0.43, 1.4, 0);
  box(group, mat('#343b43'), 0.14, 0.46, 0.3, -0.36, 1.42, -0.06);
  box(group, mat(BOOTH.green, 1.6), 0.01, 0.07, 0.17, -0.285, 1.56, -0.06);
  box(group, mat('#aab3bd'), 0.01, 0.15, 0.15, -0.285, 1.38, -0.06);
  box(group, mat('#0c0d10'), 0.07, 0.3, 0.07, -0.34, 1.42, 0.17);
  box(group, frame, 0.24, 0.03, 0.62, -0.33, 1.08, 0);
  const haloMat = new THREE.MeshBasicMaterial({ map: glowTexture(), color: '#ff2e88', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), haloMat);
  halo.position.y = 0.13;
  halo.renderOrder = 10;
  group.add(halo);
  return { group, lampMat, halo, haloMat };
}

let glow: THREE.CanvasTexture | null = null;
/** A soft white dot, tinted per use: the halo around pickups and booths. */
export function glowTexture(): THREE.CanvasTexture {
  if (glow) return glow;
  const cv = makeCanvas(128, 128);
  const c = cv.getContext('2d')!;
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.2, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.14)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  glow = new THREE.CanvasTexture(cv);
  glow.colorSpace = THREE.SRGBColorSpace;
  return glow;
}
