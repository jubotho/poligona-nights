import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PARACHUTE } from '../../data/onFoot';

/**
 * A parachute's canopy over someone coming down from a plane (`entities/parachute.ts`): a
 * striped dome and its lines to the shoulders, one mesh and one material, so one draw call.
 * It stands at the feet of whoever hangs under it. A few at most are ever in the air, each
 * made when first needed.
 */
const GORES = 10;
const STRIPES = ['#ff7a1a', '#f4f1e8'];
const SHOULDERS = 1.5;

let shared: { geo: THREE.BufferGeometry; mat: THREE.Material } | null = null;

function parts(): { geo: THREE.BufferGeometry; mat: THREE.Material } {
  if (shared) return shared;
  const { radius, over } = PARACHUTE.canopy;
  const all: THREE.BufferGeometry[] = [];
  const paint = (g: THREE.BufferGeometry, colour: (x: number, z: number) => THREE.Color): THREE.BufferGeometry => {
    const flat = g.index ? g.toNonIndexed() : g;
    const pos = flat.getAttribute('position');
    const rgb = new Float32Array(pos.count * 3);
    // a triangle takes the colour of its middle, so a gore is one colour to its seams
    for (let i = 0; i < pos.count; i += 3) {
      const c = colour((pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3, (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3);
      for (let k = 0; k < 3; k++) c.toArray(rgb, (i + k) * 3);
    }
    flat.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    flat.deleteAttribute('uv');
    return flat;
  };
  const stripes = STRIPES.map((c) => new THREE.Color(c));
  const dome = new THREE.SphereGeometry(radius, GORES, 5, 0, Math.PI * 2, 0, Math.PI * 0.45).scale(1, 0.62, 1).translate(0, over - radius * 0.62 * Math.cos(Math.PI * 0.45), 0);
  all.push(paint(dome, (x, z) => stripes[Math.floor(((Math.atan2(z, x) + Math.PI) / (Math.PI * 2)) * GORES) % stripes.length]!));
  // the lines: from the rim down to the shoulders
  const rim = radius * Math.sin(Math.PI * 0.45);
  const dark = new THREE.Color('#3a3a40');
  for (let i = 0; i < GORES; i += 2) {
    const a = (i / GORES) * Math.PI * 2;
    const top = new THREE.Vector3(Math.cos(a) * rim, over, Math.sin(a) * rim);
    const foot = new THREE.Vector3(Math.cos(a) * 0.22, SHOULDERS, Math.sin(a) * 0.22);
    const len = top.distanceTo(foot);
    const line = new THREE.BoxGeometry(0.025, len, 0.025);
    line.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(foot).normalize()));
    line.translate((top.x + foot.x) / 2, (top.y + foot.y) / 2, (top.z + foot.z) / 2);
    all.push(paint(line, () => dark));
  }
  shared = { geo: mergeGeometries(all, false)!, mat: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }) };
  return shared;
}

export function buildCanopy(): THREE.Mesh {
  const { geo, mat } = parts();
  return new THREE.Mesh(geo, mat);
}
