import { shade } from '../../core/math';
import type { VehicleDef } from '../../data/vehicles';
import { sideProfile } from '../vehicleShape';

/** Measurements of a vehicle body on its sprite, in world px (local x forward). */
export interface Dims {
  L: number;
  W: number;
  hl: number;
  hw: number;
  /** Cabin extent along the body (local x). */
  c0: number;
  c1: number;
}

export function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const k = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + k, y);
  c.lineTo(x + w - k, y);
  c.quadraticCurveTo(x + w, y, x + w, y + k);
  c.lineTo(x + w, y + h - k);
  c.quadraticCurveTo(x + w, y + h, x + w - k, y + h);
  c.lineTo(x + k, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - k);
  c.lineTo(x, y + k);
  c.quadraticCurveTo(x, y, x + k, y);
  c.closePath();
}

export type FeaturePainter = (c: CanvasRenderingContext2D, def: VehicleDef, d: Dims, color: string) => void;

/**
 * VEHICLE FEATURE REGISTRY — optional sprite parts named in `VehicleDef.features`.
 * `under` parts are painted before the cabin, `over` parts after it.
 */
export const VEHICLE_FEATURES: Record<string, { layer: 'under' | 'over'; paint: FeaturePainter }> = {
  chromeBumpers: {
    layer: 'under',
    paint(c, _def, d) {
      c.fillStyle = '#c9ccd2';
      c.fillRect(d.hl - 2.2, -d.hw * 0.78, 1.6, d.W * 0.78);
      c.fillRect(-d.hl + 0.6, -d.hw * 0.78, 1.6, d.W * 0.78);
    },
  },
  bullbar: {
    layer: 'under',
    paint(c, _def, d) {
      c.fillStyle = '#23262b';
      rr(c, d.hl - 1, -d.hw * 0.86, 3.6, d.W * 0.86, 1.2);
      c.fill();
    },
  },
  stripe: {
    layer: 'under',
    paint(c, _def, d) {
      c.fillStyle = 'rgba(255,255,255,0.85)';
      c.fillRect(-d.hl + 1, -3.4, d.L - 2, 2.2);
      c.fillRect(-d.hl + 1, 1.2, d.L - 2, 2.2);
    },
  },
  /** Unpainted sills and bumpers of a crossover: a dark rim just inside the body outline. */
  cladding: {
    layer: 'under',
    paint(c, def, d) {
      c.fillStyle = def.style.trim;
      c.globalAlpha = 0.85;
      c.fillRect(-d.hl, -d.hw, d.L, 1.5);
      c.fillRect(-d.hl, d.hw - 1.5, d.L, 1.5);
      c.fillRect(-d.hl, -d.hw, 1.7, d.W);
      c.fillRect(d.hl - 1.5, -d.hw, 1.5, d.W);
      c.globalAlpha = 1;
    },
  },
  grille: {
    layer: 'under',
    paint(c, _def, d) {
      c.fillStyle = '#0e0f11';
      c.fillRect(d.hl - 2.6, -d.hw * 0.44, 2.6, d.W * 0.44);
      c.fillStyle = '#d3d6da';
      c.fillRect(d.hl - 3.1, -d.hw * 0.4, 0.7, d.W * 0.4);
    },
  },
  roofRails: {
    layer: 'over',
    paint(c, _def, d) {
      const cab = d.c1 - d.c0;
      c.fillStyle = '#c9ccd0';
      for (const side of [-1, 1]) c.fillRect(d.c0 + cab * 0.19, side * (d.hw - d.W * 0.1 - 2.3) - 0.45, cab * 0.52, 0.9);
    },
  },
  /** Tinted glass over most of the roof panel. */
  panoramicRoof: {
    layer: 'over',
    paint(c, def, d) {
      const m = sideProfile(def)?.marks;
      const r0 = m ? -d.hl + m.roofRear * d.L : d.c0 + (d.c1 - d.c0) * 0.17,
        r1 = m ? -d.hl + m.roofFront * d.L : d.c0 + (d.c1 - d.c0) * 0.73;
      const span = r1 - r0;
      c.fillStyle = '#15171a';
      rr(c, r0 + span * 0.18, -d.W * 0.31, span * 0.74, d.W * 0.62, 1.2);
      c.fill();
      const g = c.createLinearGradient(r0, 0, r1, 0);
      g.addColorStop(0, '#0b1016');
      g.addColorStop(0.6, '#1d2a37');
      g.addColorStop(1, '#0d131a');
      c.fillStyle = g;
      rr(c, r0 + span * 0.2, -d.W * 0.28, span * 0.7, d.W * 0.56, 1);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.12)';
      c.fillRect(r0 + span * 0.3, -d.W * 0.22, span * 0.4, d.W * 0.08);
    },
  },
  /** Silver skid plate peeking out under the front bumper. */
  skidPlate: {
    layer: 'over',
    paint(c, _def, d) {
      c.fillStyle = '#c3c7cc';
      c.fillRect(d.hl - 0.9, -d.W * 0.3, 0.9, d.W * 0.6);
    },
  },
  hoodVents: {
    layer: 'under',
    paint(c, _def, d) {
      c.fillStyle = 'rgba(0,0,0,0.55)';
      c.fillRect(d.c1 + (d.hl - d.c1) * 0.3, -d.hw * 0.5, 5, 1.6);
      c.fillRect(d.c1 + (d.hl - d.c1) * 0.3, d.hw * 0.5 - 1.6, 5, 1.6);
    },
  },
  spoiler: {
    layer: 'over',
    paint(c, _def, d) {
      c.fillStyle = 'rgba(0,0,0,0.35)';
      c.fillRect(-d.hl - 0.4, -d.hw + 0.6, 4.6, d.W - 1.2);
      c.fillStyle = '#17181c';
      rr(c, -d.hl - 1.4, -d.hw - 0.6, 3.6, d.W + 1.2, 1);
      c.fill();
    },
  },
  checker: {
    layer: 'under',
    paint(c, _def, d) {
      // black-and-yellow chequer band along both flanks
      const s = 2.3;
      for (let side = -1; side <= 1; side += 2) {
        for (let i = 0, x = d.c0 - 4; x < d.c1 + 4; x += s, i++) {
          c.fillStyle = i % 2 === 0 ? '#16171a' : '#f7d21a';
          c.fillRect(x, side * (d.hw - 1.1) - s / 2, s, s);
        }
      }
    },
  },
  taxiSign: {
    layer: 'over',
    paint(c, _def, d) {
      const x = (d.c0 + d.c1) / 2 - 2.6;
      c.fillStyle = 'rgba(0,0,0,0.35)';
      c.fillRect(x + 1, -6.2, 5.4, 13.6);
      c.fillStyle = '#fff1a8';
      rr(c, x, -6.8, 5.2, 13.6, 1.2);
      c.fill();
      // chequered edge on the roof sign
      for (let i = 0; i < 6; i++) {
        c.fillStyle = i % 2 === 0 ? '#16171a' : '#f7d21a';
        c.fillRect(x, -6.8 + i * (13.6 / 6), 1.5, 13.6 / 6);
      }
      c.fillStyle = '#16171a';
      c.font = '700 3.6px Arial, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.save();
      c.translate(x + 3.4, 0);
      c.rotate(Math.PI / 2);
      c.fillText('TAXI', 0, 0);
      c.restore();
    },
  },
  cargo: {
    layer: 'over',
    paint(c, _def, d, color) {
      // box body behind the cab
      c.fillStyle = shade(color, 0.08);
      rr(c, -d.hl + 1.2, -d.hw + 1.2, d.c0 + d.hl - 2.4, d.W - 2.4, 2);
      c.fill();
      c.strokeStyle = 'rgba(0,0,0,0.3)';
      c.lineWidth = 0.7;
      c.stroke();
    },
  },
  roofRibs: {
    layer: 'over',
    paint(c, _def, d) {
      c.strokeStyle = 'rgba(0,0,0,0.16)';
      c.lineWidth = 0.7;
      c.beginPath();
      for (let x = -d.hl + 6; x < d.c0 - 3; x += 6) {
        c.moveTo(x, -d.hw + 2.4);
        c.lineTo(x, d.hw - 2.4);
      }
      c.stroke();
    },
  },
  policeLivery: {
    layer: 'under',
    paint(c, def, d) {
      c.fillStyle = def.style.trim;
      c.fillRect(d.c0 - 5, -d.hw + 0.5, d.c1 - d.c0 + 10, 3);
      c.fillRect(d.c0 - 5, d.hw - 3.5, d.c1 - d.c0 + 10, 3);
      c.fillRect(d.c1 + 3, -d.hw * 0.55, (d.hl - d.c1) * 0.5, d.W * 0.55);
      c.fillStyle = '#e8d52a';
      for (let x = d.c0 - 5; x < d.c1 + 5; x += 4.4) {
        c.fillRect(x, -d.hw + 3.5, 2.2, 1);
        c.fillRect(x, d.hw - 4.5, 2.2, 1);
      }
    },
  },
  swatLivery: {
    layer: 'over',
    paint(c, _def, d) {
      c.fillStyle = 'rgba(230,232,236,0.9)';
      c.font = '800 7px Arial, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.save();
      c.translate((-d.hl + d.c0) / 2, 0);
      c.fillText('SWAT', 0, 0.4);
      c.restore();
      c.fillStyle = '#3a4250';
      rr(c, d.c0 - 15, -4, 8, 8, 1.5);
      c.fill();
    },
  },
  lightbar: {
    layer: 'over',
    paint(c, _def, d) {
      const x = (d.c0 + d.c1) / 2 - 1.8;
      c.fillStyle = '#15171b';
      rr(c, x, -d.hw * 0.72, 3.6, d.W * 0.72, 1);
      c.fill();
    },
  },
};
