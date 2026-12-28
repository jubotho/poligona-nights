import { TAU } from '../../core/math';
import type { ItemIcon, ItemShape } from '../../data/items';

/** Pictures of food (`src/data/food.ts`), drawn in code like every item's (`itemIcons.ts`), each in a square `s` across. */
type Ctx = CanvasRenderingContext2D;
type Draw = (c: Ctx, icon: ItemIcon, x: number, y: number, s: number) => void;
type FoodShape = Extract<ItemShape, 'crescent' | 'fruit' | 'bunch' | 'slice' | 'pot' | 'jar' | 'bulb' | 'bag' | 'bubble' | 'can' | 'bottle' | 'loaf' | 'wedge' | 'pastry' | 'flaps' | 'cone'>;

const LINE = 'rgba(10,9,22,0.5)';
const LEAF = '#4fae4a';
const STEM = '#6b4a2b';

/** Draws in a square of 0..1: a path is written once and scaled. */
function unit(c: Ctx, x: number, y: number, s: number, draw: () => void): void {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  c.lineWidth = 0.03;
  c.lineCap = c.lineJoin = 'round';
  draw();
  c.restore();
}

function fill(c: Ctx, color: string, path: () => void, line = true): void {
  c.beginPath();
  path();
  c.fillStyle = color;
  c.fill();
  if (!line) return;
  c.strokeStyle = LINE;
  c.stroke();
}
const dot = (c: Ctx, x: number, y: number, r: number): void => {
  c.moveTo(x + r, y);
  c.arc(x, y, r, 0, TAU);
};
const poly = (c: Ctx, pts: readonly (readonly [number, number])[]): void => {
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
};

export const FOOD_SHAPES: Record<FoodShape, Draw> = {
  crescent: (c, icon, x, y, s) => unit(c, x, y, s, () => {
    fill(c, icon.color, () => {
      c.moveTo(0.2, 0.3);
      c.quadraticCurveTo(0.3, 0.72, 0.8, 0.66);
      c.lineTo(0.84, 0.74);
      c.quadraticCurveTo(0.24, 1, 0.12, 0.34);
      c.closePath();
    });
    fill(c, STEM, () => c.rect(0.12, 0.22, 0.08, 0.12));
  }),
  fruit: (c, icon, x, y, s) => unit(c, x, y, s, () => {
    fill(c, icon.color, () => dot(c, 0.5, 0.57, 0.3));
    fill(c, 'rgba(255,255,255,0.45)', () => c.ellipse(0.39, 0.45, 0.06, 0.1, 0.6, 0, TAU), false);
    c.strokeStyle = STEM;
    c.lineWidth = 0.05;
    c.beginPath();
    c.moveTo(0.5, 0.3);
    c.lineTo(0.53, 0.16);
    c.stroke();
    fill(c, LEAF, () => c.ellipse(0.65, 0.2, 0.12, 0.055, -0.35, 0, TAU), false);
  }),
  bunch: (c, icon, x, y, s) => unit(c, x, y, s, () => {
    for (let row = 0; row < 4; row++)
      for (let i = 0; i < 4 - row; i++) fill(c, icon.color, () => dot(c, 0.5 + (i - (3 - row) / 2) * 0.18, 0.34 + row * 0.155, 0.1));
    fill(c, LEAF, () => c.ellipse(0.56, 0.18, 0.15, 0.08, -0.3, 0, TAU));
  }),
  slice: (c, icon, x, y, s) => unit(c, x, y, s, () => {
    fill(c, '#3d9142', () => c.arc(0.5, 0.36, 0.4, 0, Math.PI));
    fill(c, '#e9f5d2', () => c.arc(0.5, 0.36, 0.35, 0, Math.PI), false);
    fill(c, icon.color, () => c.arc(0.5, 0.36, 0.31, 0, Math.PI), false);
    fill(c, '#2a1a1a', () => [[0.36, 0.44], [0.5, 0.42], [0.64, 0.44], [0.43, 0.55], [0.57, 0.55]].forEach(([px, py]) => dot(c, px!, py!, 0.02)), false);
  }),
  pot: (c, icon, x, y, s) => unit(c, x, y, s, () => {
    fill(c, '#f8fafc', () => poly(c, [[0.24, 0.3], [0.76, 0.3], [0.68, 0.84], [0.32, 0.84]]));
    fill(c, icon.color, () => poly(c, [[0.27, 0.46], [0.73, 0.46], [0.7, 0.68], [0.3, 0.68]]), false);
    fill(c, icon.color, () => c.rect(0.2, 0.22, 0.6, 0.1));
  }),
  jar: (c, icon, x, y, s) => unit(c, x, y, s, () => {
    fill(c, icon.color, () => c.roundRect(0.26, 0.3, 0.48, 0.56, 0.09));
    fill(c, '#fff3d6', () => c.rect(0.26, 0.46, 0.48, 0.22), false);
    fill(c, '#e33b3b', () => c.ellipse(0.5, 0.57, 0.1, 0.06, 0.4, 0, TAU), false);
    fill(c, '#d8b13a', () => c.roundRect(0.28, 0.16, 0.44, 0.14, 0.03));
  }),
  bulb: (c, icon, x, y, s) => unit(c, x, y, s, () => {
    fill(c, icon.color, () => {
      c.moveTo(0.48, 0.14);
      c.quadraticCurveTo(0.46, 0.34, 0.26, 0.48);
      c.quadraticCurveTo(0.1, 0.84, 0.5, 0.84);
      c.quadraticCurveTo(0.9, 0.84, 0.74, 0.48);
      c.quadraticCurveTo(0.54, 0.34, 0.54, 0.14);
      c.closePath();
    });
    c.strokeStyle = 'rgba(150,110,150,0.6)';
    c.beginPath();
    for (const dx of [-0.12, 0.12]) {
      c.moveTo(0.5, 0.38);
      c.quadraticCurveTo(0.5 + dx * 1.6, 0.6, 0.5 + dx * 0.6, 0.82);
    }
    c.stroke();
  }),
  bag: (c, icon, x, y, s) => unit(c, x, y, s, () => {
    fill(c, '#f3c531', () => poly(c, [[0.24, 0.16], [0.76, 0.16], [0.72, 0.5], [0.78, 0.86], [0.22, 0.86], [0.28, 0.5]]));
    fill(c, icon.color, () => {
      for (const [px, py, a] of [[0.4, 0.5, 0.5], [0.58, 0.46, -0.4], [0.5, 0.66, 0]] as const) {
        c.moveTo(px, py);
        c.ellipse(px, py, 0.05, 0.1, a, 0, TAU);
      }
    }, false);
  }),
  bubble: (c, icon, x, y, s) => unit(c, x, y, s, () => {
    fill(c, icon.color, () => dot(c, 0.56, 0.42, 0.28));
    fill(c, 'rgba(255,255,255,0.6)', () => c.ellipse(0.46, 0.3, 0.05, 0.09, 0.7, 0, TAU), false);
    fill(c, '#ffffff', () => c.roundRect(0.14, 0.7, 0.5, 0.16, 0.03));
    fill(c, icon.color, () => c.rect(0.26, 0.7, 0.26, 0.16), false);
  }),
  cone: (c, icon, x, y, s) => unit(c, x, y, s, () => {
    fill(c, '#d99a4a', () => {
      c.moveTo(0.32, 0.46);
      c.lineTo(0.68, 0.46);
      c.lineTo(0.5, 0.92);
      c.closePath();
    });
    fill(c, '#fbf6e4', () => dot(c, 0.4, 0.36, 0.17));
    fill(c, icon.color, () => dot(c, 0.58, 0.28, 0.18));
  }),
  can: (c, icon, x, y, s) => unit(c, x, y, s, () => {
    fill(c, icon.color, () => c.roundRect(0.31, 0.16, 0.38, 0.7, 0.07));
    fill(c, '#d5dbe0', () => c.rect(0.33, 0.16, 0.34, 0.07), false);
    fill(c, '#ffe14a', () => poly(c, [[0.55, 0.32], [0.4, 0.54], [0.49, 0.54], [0.45, 0.74], [0.61, 0.48], [0.51, 0.48]]));
  }),
  bottle: (c, icon, x, y, s) => unit(c, x, y, s, () => {
    fill(c, icon.color, () => poly(c, [[0.44, 0.2], [0.56, 0.2], [0.56, 0.32], [0.65, 0.42], [0.65, 0.88], [0.35, 0.88], [0.35, 0.42], [0.44, 0.32]]));
    fill(c, '#ffffff', () => c.rect(0.35, 0.52, 0.3, 0.18), false);
    fill(c, '#2f6fd6', () => c.rect(0.43, 0.12, 0.14, 0.08));
  }),
  loaf: (c, icon, x, y, s) => unit(c, x, y, s, () => {
    fill(c, icon.color, () => c.ellipse(0.5, 0.54, 0.39, 0.23, -0.25, 0, TAU));
    c.strokeStyle = 'rgba(255,240,205,0.85)';
    c.lineWidth = 0.045;
    c.beginPath();
    for (const dx of [-0.18, 0, 0.18]) {
      c.moveTo(0.44 + dx, 0.44 - dx * 0.25);
      c.lineTo(0.56 + dx, 0.62 - dx * 0.25);
    }
    c.stroke();
  }),
  wedge: (c, icon, x, y, s) => unit(c, x, y, s, () => {
    fill(c, icon.color, () => poly(c, [[0.14, 0.44], [0.66, 0.26], [0.86, 0.42], [0.86, 0.72], [0.14, 0.76]]));
    fill(c, 'rgba(190,175,130,0.55)', () => [[0.34, 0.6, 0.04], [0.55, 0.54, 0.05], [0.72, 0.62, 0.035]].forEach(([px, py, r]) => dot(c, px!, py!, r!)), false);
  }),
  pastry: (c, icon, x, y, s) => unit(c, x, y, s, () => {
    fill(c, icon.color, () => c.roundRect(0.16, 0.32, 0.68, 0.4, 0.06));
    c.strokeStyle = 'rgba(90,50,20,0.45)';
    c.beginPath();
    for (const py of [0.42, 0.52, 0.62]) {
      c.moveTo(0.2, py);
      c.lineTo(0.8, py);
    }
    c.stroke();
  }),
  flaps: (c, icon, x, y, s) => unit(c, x, y, s, () => {
    for (const [ex, ey] of [[0.12, 0.76], [0.4, 0.88], [0.66, 0.86], [0.9, 0.72]] as const)
      fill(c, icon.color, () => {
        c.moveTo(0.44, 0.3);
        c.quadraticCurveTo(ex, 0.4, ex, ey);
        c.quadraticCurveTo((ex + 0.5) / 2, 0.56, 0.56, 0.3);
        c.closePath();
      });
    fill(c, STEM, () => c.rect(0.45, 0.16, 0.1, 0.16));
  }),
};
