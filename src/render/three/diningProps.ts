import * as THREE from 'three';
import { SHOP_BY_ID } from '../../data/shops';
import type { FoodIcon } from '../../data/shops';
import { TEXT } from '../../data/text';
import { box, mat } from './parts';
import { GOODS, picture, texture } from './propKit';
import type { PropBuilder } from './propKit';

/**
 * The furniture of a restaurant (data/interiors.ts): tables, chairs, booths, the
 * order kiosks, the lit menu boards (drawn from the shop's own items, so the board
 * and the till never disagree), the kitchen line, the drinks fountain. Same frame as
 * roomProps.ts: the front looks along +Z, the footprint is centred, y = 0 is the floor.
 */

const steel = (): THREE.Material => mat('#b9bec4');
const dark = (): THREE.Material => mat('#2b2d31');
const ROUND = new THREE.CylinderGeometry(0.5, 0.5, 1, 28).translate(0, 0.5, 0);
const CONE = new THREE.ConeGeometry(0.5, 1, 20, 1, true).translate(0, 0.5, 0);
const BALL = new THREE.SphereGeometry(0.5, 12, 8);

function cylinder(o: THREE.Object3D, m: THREE.Material, r: number, h: number, x: number, y: number, z: number): THREE.Mesh {
  const c = new THREE.Mesh(ROUND, m);
  c.scale.set(r * 2, h, r * 2);
  c.position.set(x, y, z);
  o.add(c);
  return c;
}

/** Food drawn on a menu or a screen: a burger, fries, a cup, a cone. */
function drawFood(c: CanvasRenderingContext2D, kind: FoodIcon | undefined, x: number, y: number, s: number): void {
  const blob = (cx: number, cy: number, rx: number, ry: number, col: string): void => {
    c.fillStyle = col;
    c.beginPath();
    c.ellipse(x + cx * s, y + cy * s, rx * s, ry * s, 0, 0, 7);
    c.fill();
  };
  if (kind === 'drink') {
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.moveTo(x - 26 * s, y - 40 * s);
    c.lineTo(x + 26 * s, y - 40 * s);
    c.lineTo(x + 19 * s, y + 40 * s);
    c.lineTo(x - 19 * s, y + 40 * s);
    c.fill();
    c.fillStyle = '#ff8a1f';
    c.fillRect(x - 24 * s, y - 8 * s, 48 * s, 18 * s);
    c.fillStyle = '#d9d9d9';
    c.fillRect(x - 30 * s, y - 50 * s, 60 * s, 10 * s);
    c.fillStyle = '#e63946';
    c.fillRect(x + 4 * s, y - 78 * s, 6 * s, 30 * s);
  } else if (kind === 'fries') {
    c.fillStyle = '#f2c230';
    for (let i = -3; i <= 3; i++) c.fillRect(x + i * 8 * s - 3 * s, y - (44 + (i % 2) * 8) * s, 7 * s, 50 * s);
    c.fillStyle = '#e8572a';
    c.beginPath();
    c.moveTo(x - 32 * s, y - 6 * s);
    c.lineTo(x + 32 * s, y - 6 * s);
    c.lineTo(x + 24 * s, y + 40 * s);
    c.lineTo(x - 24 * s, y + 40 * s);
    c.fill();
  } else if (kind === 'dessert') {
    c.fillStyle = '#d9a35b';
    c.beginPath();
    c.moveTo(x - 22 * s, y - 6 * s);
    c.lineTo(x + 22 * s, y - 6 * s);
    c.lineTo(x, y + 46 * s);
    c.fill();
    blob(0, -22, 26, 22, '#fff3df');
    blob(-8, -40, 14, 12, '#f7d1dc');
  } else {
    // a burger: bun, cheese, patty, salad, bun
    blob(0, 24, 44, 12, '#d9913d');
    blob(0, 12, 46, 10, '#5a2f1c');
    c.fillStyle = '#f2c230';
    c.fillRect(x - 44 * s, y + 1 * s, 88 * s, 7 * s);
    blob(0, -2, 47, 6, '#6cbf4a');
    c.fillStyle = '#e39a45';
    c.beginPath();
    c.ellipse(x, y - 8 * s, 46 * s, 30 * s, 0, Math.PI, 0);
    c.fill();
    c.fillStyle = '#fff3df';
    for (const [sx, sy] of [[-20, -22], [2, -28], [22, -20], [-6, -16]]) c.fillRect(x + sx! * s, y + sy! * s, 5 * s, 3 * s);
  }
}

/** The brand: a round mark (an orange disc, a road running into it) and the name. */
function drawMark(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, 7);
  c.fill();
  c.fillStyle = '#fff3df';
  c.beginPath();
  c.moveTo(x - r * 0.62, y + r * 0.62);
  c.lineTo(x - r * 0.12, y - r * 0.55);
  c.lineTo(x + r * 0.12, y - r * 0.55);
  c.lineTo(x + r * 0.62, y + r * 0.62);
  c.fill();
  c.fillStyle = color;
  for (let i = 0; i < 3; i++) c.fillRect(x - r * 0.05, y - r * 0.38 + i * r * 0.36, r * 0.1, r * 0.2);
}

export const DINING_PROPS = {
  table(p, rnd) {
    const o = new THREE.Group();
    const top = mat(p.color ?? '#c79a6a');
    if (Math.abs(p.w - p.d) < 0.05) cylinder(o, top, p.w / 2, 0.04, 0, p.h - 0.04, 0);
    else box(o, top, p.w, 0.04, p.d, 0, p.h - 0.02, 0);
    cylinder(o, dark(), 0.04, p.h - 0.04, 0, 0, 0);
    cylinder(o, dark(), Math.min(p.w, p.d) * 0.3, 0.03, 0, 0, 0);
    // someone's tray left on some of them
    if (rnd() < 0.55) {
      const tray = new THREE.Group();
      tray.position.set((rnd() - 0.5) * p.w * 0.3, p.h, (rnd() - 0.5) * p.d * 0.2);
      tray.rotation.y = rnd() * Math.PI;
      box(tray, mat('#2f6b5f'), 0.42, 0.015, 0.3, 0, 0.008, 0);
      box(tray, mat('#e39a45'), 0.11, 0.07, 0.11, -0.08, 0.05, 0);
      box(tray, mat('#e8572a'), 0.07, 0.1, 0.05, 0.08, 0.065, -0.05);
      cylinder(tray, mat('#ffffff'), 0.04, 0.15, 0.1, 0.015, 0.07);
      o.add(tray);
    }
    return o;
  },

  chair(p) {
    const o = new THREE.Group();
    const seat = mat(p.color ?? '#ff8a1f');
    const tall = p.h > 0.6;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(o, dark(), 0.025, p.h, 0.025, sx * (p.w / 2 - 0.04), p.h / 2, sz * (p.d / 2 - 0.04));
    box(o, seat, p.w, 0.05, p.d, 0, p.h, 0);
    if (tall) box(o, dark(), p.w - 0.06, 0.02, 0.02, 0, p.h * 0.35, p.d / 2 - 0.04);
    else box(o, seat, p.w, 0.42, 0.04, 0, p.h + 0.24, -p.d / 2 + 0.02);
    return o;
  },

  booth(p) {
    const o = new THREE.Group();
    const cloth = mat(p.color ?? '#0f5f5c'),
      wood = mat('#8a6040');
    box(o, wood, p.w, 0.38, p.d, 0, 0.19, 0);
    box(o, cloth, p.w, 0.1, p.d - 0.06, 0, 0.43, 0.03);
    box(o, cloth, p.w, p.h - 0.45, 0.14, 0, 0.45 + (p.h - 0.45) / 2, -p.d / 2 + 0.07);
    for (let x = -p.w / 2 + 0.5; x < p.w / 2 - 0.1; x += 0.5) box(o, mat('#0b4846'), 0.02, p.h - 0.55, 0.01, x, 0.5 + (p.h - 0.55) / 2, -p.d / 2 + 0.145);
    return o;
  },

  kiosk(p) {
    const o = new THREE.Group();
    const [title = '', line = ''] = p.lines ?? [];
    box(o, mat('#f4f1ea'), p.w, p.h, p.d, 0, p.h / 2, 0);
    box(o, mat(p.color ?? '#0f5f5c'), p.w, 0.12, p.d + 0.01, 0, p.h - 0.06, 0);
    box(o, dark(), p.w * 0.5, 0.06, 0.12, 0, 0.95, p.d / 2 + 0.05);
    const t = texture(256, 448, (c) => {
      c.fillStyle = '#fffaf2';
      c.fillRect(0, 0, 256, 448);
      c.fillStyle = p.color ?? '#0f5f5c';
      c.fillRect(0, 0, 256, 74);
      drawMark(c, 40, 37, 24, '#ff8a1f');
      c.fillStyle = '#fff3df';
      c.font = 'bold 26px sans-serif';
      c.fillText(title, 74, 46);
      const tiles: FoodIcon[] = ['burger', 'fries', 'drink', 'dessert'];
      tiles.forEach((k, i) => {
        const x = 18 + (i % 2) * 118,
          y = 96 + Math.floor(i / 2) * 140;
        c.fillStyle = '#f1e7d8';
        c.fillRect(x, y, 104, 124);
        drawFood(c, k, x + 52, y + 64, 0.8);
      });
      c.fillStyle = '#ff8a1f';
      c.fillRect(18, 390, 220, 44);
      c.fillStyle = '#ffffff';
      c.font = 'bold 22px sans-serif';
      c.textAlign = 'center';
      c.fillText(line, 128, 420);
    });
    const screen = picture(t, p.w * 0.84, p.w * 0.84 * (448 / 256), true);
    screen.position.set(0, 1.05, p.d / 2 + 0.004);
    o.add(screen);
    return o;
  },

  menuboard(p) {
    const shop = SHOP_BY_ID[p.menu ?? ''];
    const groups = shop?.groups ?? [];
    const panels = Math.max(1, groups.length);
    const o = new THREE.Group();
    const pw = p.w / panels;
    groups.forEach((gr, i) => {
      const items = shop!.items.filter((it) => it.group === gr.id);
      const t = texture(512, 360, (c) => {
        c.fillStyle = '#16191d';
        c.fillRect(0, 0, 512, 360);
        c.fillStyle = p.color ?? '#0f5f5c';
        c.fillRect(0, 0, 512, 58);
        c.fillStyle = '#fff3df';
        c.font = 'bold 34px sans-serif';
        c.textAlign = 'left';
        c.fillText(gr.label.toUpperCase(), 22, 42);
        drawFood(c, gr.icon, 420, 150, 1.25);
        items.slice(0, 7).forEach((it, k) => {
          const y = 96 + k * 37;
          c.fillStyle = '#f4f1ea';
          c.font = '24px sans-serif';
          c.textAlign = 'left';
          c.fillText(it.label, 22, y);
          c.fillStyle = '#ffb14a';
          c.font = 'bold 24px sans-serif';
          c.textAlign = 'right';
          c.fillText(TEXT.hud.price(it.price), 340, y);
        });
      });
      const panel = picture(t, pw - 0.06, p.h - 0.06, true);
      panel.position.set(-p.w / 2 + pw * (i + 0.5), 0.03 + (p.h - 0.06) / 2, p.d / 2 + 0.003);
      o.add(panel);
    });
    box(o, dark(), p.w, p.h, p.d, 0, p.h / 2, 0);
    return o;
  },

  kitchen(p, rnd) {
    const o = new THREE.Group();
    const h = Math.min(p.h, 0.92);
    // the steel line: grill, fryers, the pass with its heat lamps
    box(o, steel(), p.w, h, p.d, 0, h / 2, 0);
    const n = Math.max(2, Math.floor(p.w / 0.9));
    for (let i = 0; i < n; i++) {
      const x = -p.w / 2 + (i + 0.5) * (p.w / n);
      if (i % 3 === 0) {
        box(o, mat('#1a1a1c'), p.w / n - 0.08, 0.02, p.d - 0.12, x, h + 0.01, 0);
        for (let k = 0; k < 4; k++) cylinder(o, mat('#5a2f1c'), 0.05, 0.02, x - 0.2 + k * 0.13, h + 0.02, (rnd() - 0.5) * 0.2);
      } else if (i % 3 === 1) {
        box(o, mat('#3b3b3d'), p.w / n - 0.1, 0.03, p.d - 0.2, x, h + 0.005, 0);
        box(o, mat('#d9a330', 0.15), p.w / n - 0.2, 0.01, p.d - 0.3, x, h + 0.02, 0);
        box(o, steel(), 0.25, 0.12, 0.2, x - 0.12, h + 0.12, p.d / 2 - 0.12);
      } else {
        for (let k = 0; k < 5; k++) box(o, mat(k % 2 ? '#e8572a' : '#e39a45'), 0.1, 0.07, 0.1, x - 0.24 + k * 0.12, h + 0.035, 0.05);
      }
    }
    // the shelf over the pass and its heat lamps
    if (p.h > 1.4) {
      box(o, steel(), p.w, 0.04, p.d * 0.6, 0, p.h - 0.02, 0);
      for (let x = -p.w / 2 + 0.3; x < p.w / 2; x += 0.6) box(o, mat('#ff9a3c', 1.4), 0.4, 0.02, 0.08, x, p.h - 0.05, 0);
      for (const sx of [-1, 1]) box(o, steel(), 0.04, p.h - h, 0.04, sx * (p.w / 2 - 0.03), h + (p.h - h) / 2, 0);
    }
    return o;
  },

  soda(p) {
    const o = new THREE.Group();
    box(o, mat('#7a5a40'), p.w, 0.9, p.d, 0, 0.45, 0);
    box(o, mat('#dde1e5'), p.w * 0.8, p.h - 0.9, p.d * 0.7, 0, 0.9 + (p.h - 0.9) / 2, -p.d * 0.1);
    const n = 6;
    for (let i = 0; i < n; i++) {
      const x = -p.w * 0.35 + (i * p.w * 0.7) / (n - 1);
      box(o, mat(GOODS[i * 2]!, 0.5), 0.09, 0.14, 0.02, x, p.h - 0.2, p.d * 0.26);
      box(o, dark(), 0.03, 0.06, 0.05, x, 1.12, p.d * 0.24);
    }
    box(o, mat('#9aa0a6'), p.w * 0.8, 0.02, p.d * 0.4, 0, 0.94, p.d * 0.15);
    for (let i = 0; i < 3; i++) cylinder(o, mat('#ffffff'), 0.045, 0.3, p.w / 2 - 0.08, 0.9, -p.d / 2 + 0.1 + i * 0.1);
    return o;
  },

  bin(p) {
    const o = new THREE.Group();
    box(o, mat(p.color ?? '#0f5f5c'), p.w, p.h, p.d, 0, p.h / 2, 0);
    box(o, mat('#1a1a1c'), p.w * 0.6, 0.12, 0.02, 0, p.h * 0.62, p.d / 2 + 0.002);
    box(o, mat('#7a5a40'), p.w + 0.04, 0.03, p.d + 0.04, 0, p.h + 0.015, 0);
    for (let i = 0; i < 4; i++) box(o, mat('#2f6b5f'), 0.42, 0.015, 0.3, 0, p.h + 0.04 + i * 0.02, 0);
    const t = texture(256, 64, (c) => {
      c.fillStyle = p.color ?? '#0f5f5c';
      c.fillRect(0, 0, 256, 64);
      c.fillStyle = '#fff3df';
      c.font = 'bold 30px sans-serif';
      c.textAlign = 'center';
      c.fillText((p.lines ?? [''])[0]!, 128, 42);
    });
    const label = picture(t, p.w * 0.8, p.w * 0.2);
    label.position.set(0, p.h * 0.3, p.d / 2 + 0.003);
    o.add(label);
    return o;
  },

  plant(p, rnd) {
    const o = new THREE.Group();
    cylinder(o, mat('#e6e1d6'), p.w / 2, 0.45, 0, 0, 0);
    for (let i = 0; i < 7; i++) {
      const leaf = new THREE.Mesh(BALL, mat(rnd() < 0.5 ? '#3e7d3a' : '#4f9446'));
      const s = p.w * (0.5 + rnd() * 0.4);
      leaf.scale.set(s, s * 1.3, s);
      leaf.position.set((rnd() - 0.5) * p.w * 0.6, 0.6 + ((p.h - 0.7) * i) / 7, (rnd() - 0.5) * p.w * 0.6);
      o.add(leaf);
    }
    return o;
  },

  logo(p) {
    const [name = '', line = ''] = p.lines ?? [];
    const W = 1024,
      H = Math.round((W * p.h) / p.w);
    const t = texture(W, H, (c) => {
      c.fillStyle = p.color ?? '#0f5f5c';
      c.fillRect(0, 0, W, H);
      drawMark(c, H * 0.55, H / 2, H * 0.38, '#ff8a1f');
      c.fillStyle = '#fff3df';
      c.textBaseline = 'middle';
      c.font = `bold ${H * 0.42}px sans-serif`;
      c.fillText(name, H * 1.1, line ? H * 0.4 : H * 0.52);
      if (line) {
        c.fillStyle = '#ffb14a';
        c.font = `${H * 0.2}px sans-serif`;
        c.fillText(line, H * 1.12, H * 0.76);
      }
    });
    return picture(t, p.w, p.h, true);
  },

  panel(p) {
    const o = new THREE.Group();
    if (p.color) {
      box(o, mat(p.color), p.w, p.h, p.d, 0, p.h / 2, 0);
      return o;
    }
    box(o, mat('#5e4330'), p.w, p.h, 0.02, 0, p.h / 2, -p.d / 2 + 0.01);
    for (let x = -p.w / 2 + 0.04; x < p.w / 2; x += 0.09) box(o, mat('#b07a4e'), 0.05, p.h, p.d, x, p.h / 2, 0);
    return o;
  },

  lamp(p) {
    const o = new THREE.Group();
    const shade = new THREE.Mesh(CONE, mat(p.color ?? '#ff8a1f'));
    shade.scale.set(p.w, p.w * 0.6, p.w);
    o.add(shade);
    const bulb = new THREE.Mesh(BALL, mat('#fff6d8', 2));
    bulb.scale.setScalar(p.w * 0.35);
    bulb.position.y = p.w * 0.1;
    o.add(bulb);
    box(o, dark(), 0.01, p.h, 0.01, 0, p.h / 2, 0);
    return o;
  },
} satisfies Record<string, PropBuilder>;
