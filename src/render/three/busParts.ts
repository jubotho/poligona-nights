import * as THREE from 'three';
import { BUS_SIGNS } from '../../data/buses';
import { batchable } from './Batches';
import { glassMaterial, trimMaterial } from './carLook';
import { BOX, box } from './parts';
import { makeCanvas } from './util';
import type { FeatureCtx } from './vehicleModel';

/**
 * A BUS'S PARTS, named in its `features` like any other part (VEHICLE_FEATURES_3D): the
 * folding doors on its right side, the black surround of the windscreen, the lit boards with
 * the line, the back wall, and the bellows between the halves of an articulated one, which
 * fold as it bends (`poseBellows`, each frame). All but the bellows and the boards merge
 * into the body.
 */

const DARK = '#17181b';
const FRAME = '#2b2d31';

/** The folds of the bellows, each turned a little further than the one before. */
export interface BellowsView {
  folds: THREE.Mesh[];
  /** From the end of each half to the middle of the joint, and half the width (m). */
  reach: number;
  half: number;
  x: number;
  /** The bend they are drawn at (rad); NaN before the first time. */
  bend: number;
}
const FOLDS = 10;

/** Folds the bellows for the rear half turned `bend` from the front one; false when they are so already. */
export function poseBellows(b: BellowsView, bend: number): boolean {
  bend = Math.atan2(Math.sin(bend), Math.cos(bend));
  if (Math.abs(bend - b.bend) < 0.002) return false;
  b.bend = bend;
  const c = Math.cos(bend),
    s = Math.sin(bend);
  // the folds on the outside of the bend are pulled apart: each is thick enough to meet the next there
  const thick = ((2 * b.reach + b.half * Math.abs(bend)) / FOLDS) * 1.08;
  b.folds.forEach((m, i) => {
    const t = (i + 0.5) / FOLDS;
    // from the front half's end, round the joint, to the rear half's (a curve that leaves each squarely)
    const p = (1 - t) * (1 - t) * b.reach,
      q = t * t * b.reach;
    m.position.x = b.x + p - q * c;
    m.position.z = -q * s;
    m.rotation.y = -bend * t;
    m.scale.x = thick;
  });
  return true;
}

const boards = new Map<number, THREE.MeshBasicMaterial>();
/** The board of a line, drawn once: amber dots of light on black. */
function boardMaterial(i: number): THREE.MeshBasicMaterial {
  let m = boards.get(i);
  if (m) return m;
  const { line, to } = BUS_SIGNS[i]!;
  const c = makeCanvas(512, 96);
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = '#0b0c0d';
    g.fillRect(0, 0, 512, 96);
    g.fillStyle = '#ffc52e';
    g.textBaseline = 'middle';
    g.font = 'bold 76px Arial, sans-serif';
    g.fillText(line, 16, 51);
    const from = 40 + line.length * 43;
    g.font = 'bold 48px Arial, sans-serif';
    g.fillText(to, from, 51, 498 - from);
    // the gaps between the lamps of the board
    g.fillStyle = 'rgba(11,12,13,0.55)';
    for (let x = 0; x < 512; x += 6) g.fillRect(x, 0, 1.5, 96);
    for (let y = 0; y < 96; y += 6) g.fillRect(0, y, 512, 1.5);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  boards.set(i, (m = new THREE.MeshBasicMaterial({ map })));
  return m;
}
const BOARD = new THREE.PlaneGeometry(1, 1);

/** The top of the windows. */
const paneTop = (c: FeatureCtx): number => (c.def.style.height ?? 3) - 0.29;

export const BUS_PARTS: Record<string, (c: FeatureCtx) => void> = {
  /** Two glazed leaves a door, from the step to the top of the windows. */
  busDoors: (c) => {
    const y0 = c.floor + 0.04,
      y1 = paneTop(c) - 0.02;
    const h = y1 - y0,
      y = (y0 + y1) / 2;
    const z = c.W / 2;
    const frame = trimMaterial(FRAME);
    const pane = glassMaterial('#26323d');
    for (const x of c.def.style.shape?.bus?.doors ?? []) {
      box(c.group, frame, 1.3, h, 0.05, x, y, z);
      for (const leaf of [-1, 1]) box(c.group, pane, 0.5, h - 0.24, 0.05, x + leaf * 0.31, y + 0.03, z + 0.012);
      box(c.group, trimMaterial('#c9ccd0'), 1.3, 0.05, 0.07, x, y0, z);
    }
  },
  /** The black band under the windscreen and its wipers. */
  busFront: (c) => {
    const x = c.L / 2 + 0.055;
    const black = trimMaterial(DARK);
    box(c.group, black, 0.03, 0.22, c.W * 0.86, x, c.beltY - 0.1, 0);
    for (const side of [-1, 1]) {
      const wiper = box(c.group, black, 0.03, 0.03, 0.85, x + 0.02, c.beltY + 0.1, side * 0.55);
      wiper.rotation.x = side * 0.22;
    }
  },
  /** The boards with the line and where it goes: over the windscreen and in the window by the second door. */
  busSigns: (c) => {
    const m = boardMaterial(c.id % BUS_SIGNS.length);
    const s = c.def.style.shape!;
    const top = paneTop(c);
    const board = (w: number, h: number, x: number, y: number, z: number, turn: number): void => {
      const p = batchable(new THREE.Mesh(BOARD, m), 'same');
      p.scale.set(w, h, 1);
      p.position.set(x, y, z);
      p.rotation.y = turn;
      c.group.add(p);
    };
    const y = top - 0.2;
    // the windscreen leans back: the board hangs just ahead of the glass at its own lower edge
    const lean = (s.windscreen * (y - 0.17 - s.belt)) / (top - s.belt);
    board(1.75, 0.34, c.L / 2 + 0.01 - lean, y, 0, Math.PI / 2);
    board(1.0, 0.24, (s.bus?.doors[1] ?? 0) + 1.35, top - 0.2, c.W / 2 + 0.03, 0);
  },
  /** The back wall's window, over the engine's grille. */
  busBack: (c) => {
    const x = -c.L / 2 - 0.05;
    box(c.group, glassMaterial(c.def.style.glass), 0.04, 0.78, c.W * 0.72, x - 0.02, 2.12, 0);
    const slat = trimMaterial('#7a4a12');
    for (let k = 0; k < 5; k++) box(c.group, slat, 0.03, 0.03, c.W * 0.5, x - 0.01, 0.92 + k * 0.08, 0);
  },
  /** The grey bellows behind the front half of an articulated bus. */
  bellows: (c) => {
    const reach = c.def.style.shape?.bus?.bellows ?? 0.5;
    const H = c.def.style.height ?? 3;
    const at = c.def.tows?.at ?? c.L / 2 + reach;
    const group = new THREE.Group();
    const folds: THREE.Mesh[] = [];
    for (let i = 0; i < FOLDS; i++) {
      // a fold out, a fold in
      const out = i % 2 === 0;
      const m = batchable(new THREE.Mesh(BOX, trimMaterial(out ? '#77736c' : '#4b4843')), 'same');
      m.scale.set(0.1, H - (out ? 0.42 : 0.5), c.W * (out ? 0.97 : 0.92));
      m.position.y = 0.34 + (H - 0.42) / 2;
      group.add(m);
      folds.push(m);
    }
    c.group.add(group);
    c.view.bellows = { folds, reach, half: c.W / 2, x: -at, bend: NaN };
    poseBellows(c.view.bellows, 0);
  },
};
