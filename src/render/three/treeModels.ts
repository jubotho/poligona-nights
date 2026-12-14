import * as THREE from 'three';
import { OWN_TREES } from '../../data/trees';
import { makeCanvas } from './util';

/** Leaf cards in one crown (each drawn from both sides). */
const CARDS = 22;

/** Small seeded random numbers, so every crown has the same shape on every load. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A bunch of leaves and twigs on a transparent card. */
function leafTexture(): THREE.Texture {
  const N = 256;
  const c = makeCanvas(N, N);
  const g = c.getContext('2d')!;
  const r = rng(7);
  g.strokeStyle = 'rgba(70,55,40,0.9)';
  g.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    const a = r() * Math.PI * 2;
    g.beginPath();
    g.moveTo(N / 2, N / 2);
    g.lineTo(N / 2 + Math.cos(a) * N * 0.36, N / 2 + Math.sin(a) * N * 0.36);
    g.stroke();
  }
  for (let i = 0; i < 520; i++) {
    // denser towards the middle, none at the very edge
    const a = r() * Math.PI * 2,
      d = Math.sqrt(r()) * N * 0.42;
    const l = 20 + r() * 34;
    g.fillStyle = `hsl(${78 + r() * 30},${22 + r() * 20}%,${l}%)`;
    g.save();
    g.translate(N / 2 + Math.cos(a) * d, N / 2 + Math.sin(a) * d);
    g.rotate(r() * Math.PI);
    g.beginPath();
    g.ellipse(0, 0, 5 + r() * 5, 2.4 + r() * 2, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * One crown of radius 1 round the origin: leaf cards scattered through a ball, their
 * normals pointing out of the ball so the crown is lit like a round mass.
 */
function crownGeometry(): THREE.BufferGeometry {
  const r = rng(11);
  const pos: number[] = [],
    nor: number[] = [],
    uv: number[] = [];
  const corner = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
  const quad = [0, 1, 2, 0, 2, 3];
  const back = [0, 2, 1, 0, 3, 2];
  const v = new THREE.Vector3(),
    a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    n = new THREE.Vector3();
  for (let i = 0; i < CARDS; i++) {
    // centre inside the ball, size so that cards reach its surface
    const c = new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize().multiplyScalar(Math.cbrt(r()) * 0.55);
    const s = 0.5 + r() * 0.15;
    n.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize();
    a.set(n.y, -n.x, 0.3).cross(n).normalize();
    b.copy(n).cross(a).normalize();
    const pts = corner.map(([x, y]) => v.copy(c).addScaledVector(a, x * s).addScaledVector(b, y * s).clone());
    for (const order of [quad, back]) {
      for (const k of order) {
        const p = pts[k]!;
        pos.push(p.x, p.y, p.z);
        const o = p.clone().normalize();
        nor.push(o.x, o.y, o.z);
        uv.push((corner[k]![0] + 1) / 2, (corner[k]![1] + 1) / 2);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}

/** Instanced trunks and crowns for up to `max` trees. */
export function buildTreeMeshes(max: number): { trunks: THREE.InstancedMesh; crowns: THREE.InstancedMesh } {
  const trunkGeo = new THREE.CylinderGeometry(0.6, 1, 1, 7, 1, true).translate(0, 0.5, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshLambertMaterial({ color: OWN_TREES.bark }), max);
  const crowns = new THREE.InstancedMesh(
    crownGeometry(),
    new THREE.MeshLambertMaterial({ map: leafTexture(), alphaTest: 0.5 }),
    max,
  );
  for (const m of [trunks, crowns]) m.count = 0;
  return { trunks, crowns };
}
