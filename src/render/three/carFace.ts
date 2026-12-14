import * as THREE from 'three';
import type { CarFace } from '../../data/vehicles';
import { trimMaterial } from './carLook';
import { box, mat } from './parts';
import type { FeatureCtx } from './vehicleModel';

/**
 * Builds a car's face from its `style.face` data: the grille (any width, height,
 * taper, frame, slats, twin), the lower intake and the daytime running lights.
 * Head and tail lamp sizes are read by buildVehicle, which owns their lit states.
 */

const DEPTH = 0.04;
const panels = new Map<string, THREE.BufferGeometry>();

/** A flat trapezoid facing forward (+x), `w` wide at the top and `w * taper` at the bottom. */
function panel(w: number, h: number, taper: number): THREE.BufferGeometry {
  const key = `${w.toFixed(3)}|${h.toFixed(3)}|${taper.toFixed(2)}`;
  let g = panels.get(key);
  if (g) return g;
  const b = (w * taper) / 2;
  const shape = new THREE.Shape([
    new THREE.Vector2(-w / 2, h / 2),
    new THREE.Vector2(w / 2, h / 2),
    new THREE.Vector2(b, -h / 2),
    new THREE.Vector2(-b, -h / 2),
  ]);
  g = new THREE.ExtrudeGeometry(shape, { depth: DEPTH, bevelEnabled: false });
  g.translate(0, 0, -DEPTH / 2);
  g.rotateY(Math.PI / 2); // extrusion now runs along +x, the shape lies across the nose
  panels.set(key, g);
  return g;
}

function addPanel(c: FeatureCtx, g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number): void {
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(x, y, z);
  c.group.add(mesh);
}

export function buildFace(c: FeatureCtx, face: CarFace): void {
  const gr = face.grille;
  const y = c.frontY - (gr.drop ?? 0.08);
  const x = c.noseX(y) - 0.01;
  const total = c.W * gr.width;
  const split = gr.split ?? 0;
  const taper = gr.taper ?? 1;
  const w = split > 0 ? (total * (1 - split)) / 2 : total;
  const centres = split > 0 ? [-(w + total * split) / 2, (w + total * split) / 2] : [0];
  const mesh = trimMaterial(gr.mesh);
  for (const z of centres) {
    if (gr.frame) addPanel(c, panel(w + 0.05, gr.height + 0.05, taper), trimMaterial(gr.frame), x, y, z);
    addPanel(c, panel(w, gr.height, taper), mesh, x + 0.012, y, z);
    const bars = gr.bars;
    if (!bars) continue;
    const bm = trimMaterial(bars.color);
    for (let i = 0; i < bars.count; i++) {
      const t = (i + 1) / (bars.count + 1);
      if (bars.dir === 'horizontal') {
        // slats follow the taper: narrower toward the bottom
        const k = 1 - (1 - taper) * t;
        box(c.group, bm, 0.02, 0.022, w * k * 0.96, x + 0.04, y + gr.height / 2 - gr.height * t, z);
      } else {
        box(c.group, bm, 0.02, gr.height * 0.88, 0.02, x + 0.04, y, z - w / 2 + w * t);
      }
    }
  }
  if (face.intake) {
    const iy = 0.42;
    box(c.group, trimMaterial(face.intake.color), 0.04, face.intake.height, c.W * face.intake.width, c.noseX(iy) + 0.01, iy, 0);
  }
  const drl = face.lamps.drl ?? 'none';
  if (drl !== 'none') {
    const m = mat('#f2f5ff', 1.4);
    const lw = c.W * face.lamps.width,
      lh = face.lamps.height;
    const lx = c.noseX(c.frontY) + 0.045;
    for (const side of [-1, 1]) {
      const zc = side * (c.W / 2 - lw / 2 - 0.05);
      const outer = zc + (side * lw) / 2;
      box(c.group, m, 0.02, 0.022, lw * 0.9, lx, c.frontY - lh / 2 + 0.012, zc);
      if (drl === 'c' || drl === 'l') box(c.group, m, 0.02, lh, 0.022, lx, c.frontY, outer - side * 0.012);
      if (drl === 'c') box(c.group, m, 0.02, 0.022, lw * 0.9, lx, c.frontY + lh / 2 - 0.012, zc);
    }
  }
}
