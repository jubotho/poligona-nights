import { TAU } from '../../core/math';
import type { ItemIcon, ItemShape } from '../../data/items';
import { FOOD_SHAPES } from './foodIcons';
import { rr } from './kit';

/**
 * The pictures on the inventory's cards (`render/hud/InventoryPage.ts`), drawn in code as
 * everything of the HUD is: an item's shape in its colours (`ItemIcon` in src/data/items.ts),
 * and a car from the side. Each fills a square `s` across from its top-left corner. A blaster
 * is a toy of ice and glass: round, with a glowing tank, nothing like a firearm.
 */
type Ctx = CanvasRenderingContext2D;
const DARK = 'rgba(10,9,22,0.55)';

/** A closed shape through points given as parts of the square. */
function shape(c: Ctx, x: number, y: number, s: number, pts: readonly (readonly [number, number])[]): void {
  c.beginPath();
  pts.forEach(([px, py], i) => (i ? c.lineTo(x + px * s, y + py * s) : c.moveTo(x + px * s, y + py * s)));
  c.closePath();
}

const SHAPES: Record<ItemShape, (c: Ctx, icon: ItemIcon, x: number, y: number, s: number) => void> = {
  ...FOOD_SHAPES,
  ball(c, icon, x, y, s) {
    const cx = x + s * 0.5,
      cy = y + s * 0.54,
      r = s * Math.min(0.36, 0.2 + (icon.size ?? 0.22) * 0.45);
    const g = c.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, icon.color);
    c.fillStyle = g;
    c.beginPath();
    c.arc(cx, cy, r, 0, TAU);
    c.fill();
    c.strokeStyle = 'rgba(120,170,205,0.7)';
    c.lineWidth = Math.max(1, s * 0.03);
    c.stroke();
    // flakes flying off it
    c.fillStyle = '#ffffff';
    for (const [fx, fy, fr] of [[0.2, 0.26, 0.035], [0.8, 0.3, 0.045], [0.72, 0.16, 0.025]] as const) {
      c.beginPath();
      c.arc(x + fx * s, y + fy * s, fr * s, 0, TAU);
      c.fill();
    }
  },
  blaster(c, icon, x, y, s) {
    const glow = icon.glow ?? '#7fe3ff';
    // a longer barrel for a longer blaster, within the square
    const len = s * Math.min(0.84, 0.5 + (icon.long ?? 0.4) * 0.46);
    const x0 = x + (s - len) / 2;
    // the grip, leaning back
    c.fillStyle = icon.color;
    shape(c, 0, 0, 1, [[x0 + len * 0.1, y + s * 0.56], [x0 + len * 0.3, y + s * 0.56], [x0 + len * 0.2, y + s * 0.84], [x0 + len * 0.02, y + s * 0.84]]);
    c.fill();
    c.fillStyle = DARK;
    c.globalAlpha *= 0.35;
    c.fill();
    c.globalAlpha /= 0.35;
    // the barrel and its glowing mouth
    rr(c, x0 + len * 0.5, y + s * 0.45, len * 0.47, s * 0.11, s * 0.05);
    c.fillStyle = icon.color;
    c.fill();
    c.beginPath();
    c.arc(x0 + len * 0.97, y + s * 0.505, s * 0.075, 0, TAU);
    c.fillStyle = glow;
    c.fill();
    // the body
    rr(c, x0, y + s * 0.4, len * 0.62, s * 0.21, s * 0.08);
    c.fillStyle = icon.color;
    c.fill();
    c.strokeStyle = 'rgba(90,150,190,0.8)';
    c.lineWidth = Math.max(1, s * 0.025);
    c.stroke();
    // the tank of ice on top: a glass ball
    const tx = x0 + len * 0.3,
      ty = y + s * 0.33,
      tr = s * 0.14;
    c.beginPath();
    c.arc(tx, ty, tr, 0, TAU);
    c.fillStyle = glow;
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.85)';
    c.stroke();
    c.beginPath();
    c.arc(tx - tr * 0.35, ty - tr * 0.35, tr * 0.28, 0, TAU);
    c.fillStyle = 'rgba(255,255,255,0.9)';
    c.fill();
  },
  jacket(c, icon, x, y, s) {
    c.fillStyle = icon.color;
    // the sleeves, then the body over them
    shape(c, x, y, s, [[0.31, 0.2], [0.1, 0.62], [0.24, 0.7], [0.38, 0.42]]);
    c.fill();
    shape(c, x, y, s, [[0.69, 0.2], [0.9, 0.62], [0.76, 0.7], [0.62, 0.42]]);
    c.fill();
    shape(c, x, y, s, [[0.31, 0.2], [0.44, 0.15], [0.56, 0.15], [0.69, 0.2], [0.72, 0.84], [0.28, 0.84]]);
    c.fill();
    c.strokeStyle = DARK;
    c.lineWidth = Math.max(1, s * 0.03);
    c.stroke();
    // the zip, the collar, the hem
    c.beginPath();
    c.moveTo(x + s * 0.5, y + s * 0.2);
    c.lineTo(x + s * 0.5, y + s * 0.84);
    c.moveTo(x + s * 0.3, y + s * 0.74);
    c.lineTo(x + s * 0.7, y + s * 0.74);
    c.stroke();
    shape(c, x, y, s, [[0.44, 0.15], [0.5, 0.26], [0.56, 0.15]]);
    c.fillStyle = DARK;
    c.fill();
  },
  vest(c, icon, x, y, s) {
    c.fillStyle = icon.color;
    shape(c, x, y, s, [[0.3, 0.18], [0.42, 0.18], [0.5, 0.3], [0.58, 0.18], [0.7, 0.18], [0.66, 0.4], [0.74, 0.5], [0.72, 0.84], [0.28, 0.84], [0.26, 0.5], [0.34, 0.4]]);
    c.fill();
    c.strokeStyle = DARK;
    c.lineWidth = Math.max(1, s * 0.03);
    c.stroke();
    // quilted: the seams across, the zip down
    c.beginPath();
    for (const qy of [0.5, 0.62, 0.74]) {
      c.moveTo(x + s * 0.28, y + s * qy);
      c.lineTo(x + s * 0.72, y + s * qy);
    }
    c.moveTo(x + s * 0.5, y + s * 0.3);
    c.lineTo(x + s * 0.5, y + s * 0.84);
    c.stroke();
  },
  gloves(c, icon, x, y, s) {
    // a pair of mittens, thumbs inwards
    for (const side of [-1, 1]) {
      const cx = x + s * (0.5 + side * 0.2);
      c.fillStyle = icon.color;
      rr(c, cx - s * 0.14, y + s * 0.2, s * 0.28, s * 0.46, s * 0.13);
      c.fill();
      c.beginPath();
      c.ellipse(cx - side * s * 0.15, y + s * 0.5, s * 0.07, s * 0.12, side * 0.5, 0, TAU);
      c.fill();
      // the cuff
      rr(c, cx - s * 0.15, y + s * 0.64, s * 0.3, s * 0.18, s * 0.04);
      c.fillStyle = '#ffffff';
      c.fill();
      c.fillStyle = DARK;
      c.globalAlpha *= 0.3;
      c.fill();
      c.globalAlpha /= 0.3;
    }
  },
  cup(c, icon, x, y, s) {
    // steam
    c.strokeStyle = 'rgba(255,255,255,0.65)';
    c.lineWidth = Math.max(1.2, s * 0.035);
    c.lineCap = 'round';
    for (const sx of [0.4, 0.54]) {
      c.beginPath();
      c.moveTo(x + s * sx, y + s * 0.36);
      c.bezierCurveTo(x + s * (sx - 0.07), y + s * 0.28, x + s * (sx + 0.07), y + s * 0.22, x + s * sx, y + s * 0.13);
      c.stroke();
    }
    // the handle, the cup, the cocoa in it
    c.strokeStyle = '#f4efe6';
    c.lineWidth = Math.max(2, s * 0.06);
    c.beginPath();
    c.arc(x + s * 0.7, y + s * 0.6, s * 0.11, -Math.PI / 2, Math.PI / 2);
    c.stroke();
    shape(c, x, y, s, [[0.24, 0.44], [0.7, 0.44], [0.64, 0.84], [0.3, 0.84]]);
    c.fillStyle = '#f4efe6';
    c.fill();
    c.beginPath();
    c.ellipse(x + s * 0.47, y + s * 0.45, s * 0.23, s * 0.055, 0, 0, TAU);
    c.fillStyle = icon.color;
    c.fill();
    c.fillRect(x + s * 0.28, y + s * 0.6, s * 0.38, s * 0.09);
  },
  paper(c, icon, x, y, s) {
    rr(c, x + s * 0.26, y + s * 0.14, s * 0.48, s * 0.72, s * 0.04);
    c.fillStyle = '#f4f4ee';
    c.fill();
    c.fillStyle = 'rgba(10,9,22,0.4)';
    for (const [ly, lw] of [[0.26, 0.3], [0.36, 0.34], [0.46, 0.24]] as const) c.fillRect(x + s * 0.33, y + s * ly, s * lw, s * 0.04);
    // its seal: paid
    const cx = x + s * 0.62,
      cy = y + s * 0.68,
      r = s * 0.13;
    c.beginPath();
    c.arc(cx, cy, r, 0, TAU);
    c.fillStyle = icon.color;
    c.fill();
    c.strokeStyle = '#0a0916';
    c.lineWidth = Math.max(1.5, s * 0.04);
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(cx - r * 0.45, cy);
    c.lineTo(cx - r * 0.1, cy + r * 0.38);
    c.lineTo(cx + r * 0.5, cy - r * 0.35);
    c.stroke();
  },
};

/** An item's picture, in the square `s` across at `x`, `y`. */
export function drawItemIcon(c: Ctx, icon: ItemIcon, x: number, y: number, s: number): void {
  c.save();
  c.lineJoin = 'round';
  SHAPES[icon.shape](c, icon, x, y, s);
  c.restore();
}

/** A car from the side, in its colour. */
export function drawCarIcon(c: Ctx, color: string, x: number, y: number, s: number): void {
  c.save();
  c.lineJoin = 'round';
  // the cabin and its windows
  shape(c, x, y, s, [[0.24, 0.52], [0.36, 0.33], [0.63, 0.33], [0.77, 0.52]]);
  c.fillStyle = color;
  c.fill();
  shape(c, x, y, s, [[0.31, 0.5], [0.39, 0.37], [0.49, 0.37], [0.49, 0.5]]);
  c.fillStyle = 'rgba(200,236,255,0.85)';
  c.fill();
  shape(c, x, y, s, [[0.53, 0.5], [0.53, 0.37], [0.61, 0.37], [0.7, 0.5]]);
  c.fill();
  // the body
  rr(c, x + s * 0.06, y + s * 0.49, s * 0.88, s * 0.21, s * 0.07);
  c.fillStyle = color;
  c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.35)';
  c.lineWidth = Math.max(1, s * 0.02);
  c.stroke();
  // the lights, the wheels
  c.fillStyle = '#fff3c4';
  c.fillRect(x + s * 0.88, y + s * 0.54, s * 0.05, s * 0.05);
  c.fillStyle = '#ff4d5e';
  c.fillRect(x + s * 0.07, y + s * 0.54, s * 0.04, s * 0.05);
  for (const wx of [0.27, 0.73]) {
    c.beginPath();
    c.arc(x + s * wx, y + s * 0.71, s * 0.095, 0, TAU);
    c.fillStyle = '#14131f';
    c.fill();
    c.beginPath();
    c.arc(x + s * wx, y + s * 0.71, s * 0.04, 0, TAU);
    c.fillStyle = '#c9ccd8';
    c.fill();
  }
  c.restore();
}
