import * as THREE from 'three';
import type { InteriorProp, PropKind } from '../../data/interiors';
import { DINING_PROPS } from './diningProps';
import { HOME_PROPS } from './homeProps';
import { box, mat } from './parts';
import { BOTTLE, FRUIT, GOODS, glass, picture, texture } from './propKit';
import type { PropBuilder } from './propKit';

/**
 * How each kind of furniture in a room (data/interiors.ts) is drawn. A builder makes
 * the prop in its own frame: its front looks along +Z, its footprint (`w` × `d`) is
 * centred on the origin and it stands on y = 0. A new kind of prop is a new entry
 * here plus its name in `PropKind`.
 */
export type { PropBuilder };

const TYRE = new THREE.TorusGeometry(0.26, 0.1, 10, 24).rotateX(Math.PI / 2);

let medkitTex: THREE.CanvasTexture | null = null;
function medkit(): THREE.Material {
  medkitTex ??= texture(64, 64, (c) => {
    c.fillStyle = '#f7f7f4';
    c.fillRect(0, 0, 64, 64);
    c.fillStyle = '#e0263a';
    c.fillRect(26, 12, 12, 40);
    c.fillRect(12, 26, 40, 12);
  });
  return new THREE.MeshLambertMaterial({ map: medkitTex });
}

/** Fruit and vegetables in the crates: the colour, the size (m), how many times as long as wide. */
const PRODUCE: readonly (readonly [string, number, number])[] = [
  ['#ffd83d', 0.045, 2.6], ['#e33b3b', 0.055, 1], ['#ff9327', 0.055, 1], ['#7a3fb0', 0.035, 1], ['#4c9a3a', 0.05, 2.8], ['#d6402c', 0.05, 1], ['#a9793f', 0.05, 1.3], ['#8fbf4a', 0.07, 1], ['#f0662a', 0.035, 3.2],
];

/** Rows of goods on a board from x0 to x1 at height y, front edge at z. */
function stock(o: THREE.Object3D, goods: InteriorProp['goods'], x0: number, x1: number, y: number, z: number, maxH: number, rnd: () => number): void {
  let x = x0;
  while (x < x1 - 0.1) {
    let w: number;
    if (goods === 'medkits') {
      w = 0.22;
      box(o, medkit(), w, 0.15, 0.16, x + w / 2, y + 0.075, z);
    } else if (goods === 'loaves') {
      w = Math.min(0.16 + rnd() * 0.16, x1 - x);
      const b = new THREE.Mesh(FRUIT, mat(['#c98240', '#d99a52', '#a8652c', '#e2b06a'][Math.floor(rnd() * 4)]!));
      b.scale.set(w / 2, 0.07, 0.12);
      b.position.set(x + w / 2, y + 0.06, z);
      o.add(b);
    } else if (goods === 'drinks' || rnd() < 0.3) {
      w = 0.08;
      const b = new THREE.Mesh(BOTTLE, mat(GOODS[Math.floor(rnd() * GOODS.length)]!));
      b.scale.y = Math.min(maxH, 0.2 + rnd() * 0.12);
      b.position.set(x + w / 2, y, z);
      o.add(b);
    } else {
      w = Math.min(0.08 + rnd() * 0.12, x1 - x);
      const h = Math.min(maxH, 0.12 + rnd() * 0.22);
      box(o, mat(GOODS[Math.floor(rnd() * GOODS.length)]!), w, h, 0.14, x + w / 2, y + h / 2, z);
    }
    x += w + 0.02;
  }
}

/** A car on a screen: a body, the glasshouse, two wheels. */
function drawCar(c: CanvasRenderingContext2D, x: number, y: number, s: number, color: string): void {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(x + 70 * s, y);
  c.lineTo(x + 115 * s, y - 48 * s);
  c.lineTo(x + 235 * s, y - 48 * s);
  c.lineTo(x + 290 * s, y);
  c.fill();
  c.fillRect(x, y - 2, 350 * s, 52 * s);
  c.fillStyle = '#b9dcff';
  c.fillRect(x + 125 * s, y - 38 * s, 48 * s, 34 * s);
  c.fillRect(x + 182 * s, y - 38 * s, 48 * s, 34 * s);
  for (const cx of [70, 275]) {
    c.fillStyle = '#111';
    c.beginPath();
    c.arc(x + cx * s, y + 52 * s, 28 * s, 0, 7);
    c.fill();
    c.fillStyle = '#bbb';
    c.beginPath();
    c.arc(x + cx * s, y + 52 * s, 11 * s, 0, 7);
    c.fill();
  }
}

export const INTERIOR_PROPS: Record<PropKind, PropBuilder> = {
  ...DINING_PROPS,
  ...HOME_PROPS,
  shelf(p, rnd) {
    const o = new THREE.Group();
    const wood = mat(p.color ?? '#d9d3c5'),
      back = mat('#c7bfae');
    for (const x of [-p.w / 2, p.w / 2]) box(o, wood, 0.04, p.h, p.d, x, p.h / 2, 0);
    box(o, back, p.w, p.h, 0.02, 0, p.h / 2, -p.d / 2 + 0.01);
    const boards = Math.max(2, Math.round(p.h / 0.47));
    for (let i = 0; i < boards; i++) {
      const y = 0.08 + (i * (p.h - 0.3)) / (boards - 1);
      box(o, wood, p.w, 0.03, p.d, 0, y, 0);
      stock(o, p.goods, -p.w / 2 + 0.05, p.w / 2, y + 0.015, 0.03, 0.36, rnd);
    }
    return o;
  },

  counter(p, rnd) {
    const o = new THREE.Group();
    box(o, mat(p.color ?? '#8a5a3b'), p.w, p.h, p.d, 0, p.h / 2, 0);
    box(o, mat('#dcd5c6'), p.w + 0.06, 0.05, p.d + 0.1, 0, p.h + 0.025, 0);
    // a glass case of sweets on the left end
    if (p.w > 2) {
      const cw = Math.min(1.1, p.w * 0.35);
      const cx = -p.w / 2 + cw / 2 + 0.1;
      for (let i = 0; i < 9; i++) box(o, mat(GOODS[Math.floor(rnd() * GOODS.length)]!), 0.08, 0.05, 0.12, cx - cw / 2 + 0.08 + i * (cw / 9.5), p.h + 0.08, i % 2 ? 0.1 : -0.1);
      const caseMesh = new THREE.Mesh(new THREE.BoxGeometry(cw, 0.36, p.d * 0.85), glass);
      caseMesh.position.set(cx, p.h + 0.23, 0);
      caseMesh.renderOrder = 2;
      o.add(caseMesh);
    }
    return o;
  },

  register(p) {
    const o = new THREE.Group();
    box(o, mat('#2f3135'), p.w, p.h, p.d, 0, p.h / 2, 0);
    const screen = box(o, mat('#7dff9a', 1.2), p.w * 0.6, 0.12, 0.02, 0, p.h + 0.1, p.d * 0.2);
    screen.rotation.x = -0.4;
    return o;
  },

  produce(p, rnd) {
    const o = new THREE.Group();
    box(o, mat('#5d6b4a'), p.w, 0.42, p.d, 0, 0.21, 0);
    // two rows of crates, the back one higher, each heaped with one thing
    const n = Math.max(1, Math.round(p.w / 0.5)),
      cw = p.w / n;
    for (let row = 0; row < 2; row++)
      for (let i = 0; i < n; i++) {
        const x = -p.w / 2 + cw * (i + 0.5),
          z = p.d * (row ? -0.25 : 0.25),
          y = row ? p.h - 0.28 : 0.42;
        if (row) box(o, mat('#5d6b4a'), cw, y - 0.42, p.d / 2, x, (y + 0.42) / 2, z);
        box(o, mat('#b98a52'), cw - 0.03, 0.16, p.d / 2 - 0.03, x, y + 0.08, z);
        const [color, r, long] = PRODUCE[Math.floor(rnd() * PRODUCE.length)]!;
        const m = mat(color);
        for (let k = 0; k < 14; k++) {
          const f = new THREE.Mesh(FRUIT, m);
          f.scale.set(r, r, r * long);
          f.position.set(x + (rnd() - 0.5) * (cw - 0.12), y + 0.15 + rnd() * 0.05, z + (rnd() - 0.5) * (p.d / 2 - 0.12));
          f.rotation.y = rnd() * 3;
          o.add(f);
        }
      }
    return o;
  },

  fridge(p) {
    const o = new THREE.Group();
    box(o, mat('#f2f2f2'), p.w, p.h, p.d, 0, p.h / 2, 0);
    // the lit inside, rows of bottles, the glass door, the red header
    box(o, mat('#d8f0ff', 0.9), p.w - 0.12, p.h - 0.32, 0.02, 0, p.h / 2 - 0.05, p.d / 2 + 0.002);
    const rows = 4;
    for (let r = 0; r < rows; r++) {
      const y = 0.32 + r * 0.42;
      box(o, mat('#bfcbd3'), p.w - 0.12, 0.02, 0.06, 0, y - 0.01, p.d / 2 + 0.04);
      for (let i = 0; i < 6; i++) {
        const b = new THREE.Mesh(BOTTLE, mat(['#e63946', '#2a9d8f', '#f1c40f', '#7ac74f', '#3a86ff'][(i + r) % 5]!));
        b.scale.y = 0.27;
        b.position.set(-p.w / 2 + 0.13 + i * ((p.w - 0.26) / 5), y, p.d / 2 + 0.05);
        o.add(b);
      }
    }
    const door = new THREE.Mesh(new THREE.PlaneGeometry(p.w - 0.06, p.h - 0.26), glass);
    door.position.set(0, p.h / 2 - 0.08, p.d / 2 + 0.1);
    door.renderOrder = 2;
    o.add(door);
    box(o, mat(p.color ?? '#d01e2e', 0.4), p.w, 0.2, p.d + 0.02, 0, p.h - 0.1, 0);
    return o;
  },

  tyres(p) {
    const o = new THREE.Group();
    const rubber = mat('#1d1d1f');
    const n = Math.max(1, Math.round(p.h / 0.22));
    for (let i = 0; i < n; i++) {
      const t = new THREE.Mesh(TYRE, rubber);
      t.position.y = 0.1 + i * 0.22;
      t.scale.setScalar(p.w / 0.72);
      o.add(t);
    }
    return o;
  },

  cans(p) {
    const o = new THREE.Group();
    const can = new THREE.CylinderGeometry(0.075, 0.075, p.h, 14).translate(0, p.h / 2, 0);
    const n = Math.max(1, Math.floor(p.w / 0.19));
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(can, mat(i % 2 ? '#f2c230' : '#1f3b73'));
      m.position.x = -p.w / 2 + 0.095 + i * 0.19;
      o.add(m);
    }
    return o;
  },

  toolbox(p) {
    const o = new THREE.Group();
    box(o, mat(p.color ?? '#cc2b2b'), p.w, p.h, p.d, 0, p.h / 2, 0);
    box(o, mat('#9aa0a6'), p.w * 0.8, 0.04, 0.1, 0, p.h + 0.03, 0);
    return o;
  },

  screen(p) {
    const o = new THREE.Group();
    box(o, mat('#111111'), p.w, p.h, p.d, 0, p.h / 2, 0);
    const [title = '', line = ''] = p.lines ?? [];
    const t = texture(512, 300, (c) => {
      c.fillStyle = '#0f1724';
      c.fillRect(0, 0, 512, 300);
      c.fillStyle = '#ffc233';
      c.font = 'bold 46px sans-serif';
      c.fillText(title, 24, 56);
      drawCar(c, 82, 170, 1, '#2f6fd6');
      c.fillStyle = '#9fb3c8';
      c.font = '24px sans-serif';
      c.fillText(line, 24, 284);
    });
    const pic = picture(t, p.w - 0.08, p.h - 0.08, true);
    pic.position.set(0, p.h / 2, p.d / 2 + 0.003);
    o.add(pic);
    return o;
  },

  keys(p) {
    const tags = p.lines ?? [];
    const colors = ['#2f6fd6', '#e63946', '#2a9d8f', '#f1c40f', '#6a4c93', '#f08a24'];
    const t = texture(256, 256, (c) => {
      c.fillStyle = '#b3865a';
      c.fillRect(0, 0, 256, 256);
      tags.forEach((name, i) => {
        const cx = 50 + (i % 3) * 78,
          cy = 40 + Math.floor(i / 3) * 105;
        c.fillStyle = '#555';
        c.beginPath();
        c.arc(cx, cy, 5, 0, 7);
        c.fill();
        c.strokeStyle = '#d9d9d9';
        c.lineWidth = 5;
        c.beginPath();
        c.arc(cx, cy + 18, 12, 0, 7);
        c.stroke();
        c.fillStyle = '#ccc';
        c.fillRect(cx - 3, cy + 30, 6, 22);
        c.fillStyle = colors[i % colors.length]!;
        c.fillRect(cx - 34, cy + 52, 68, 26);
        c.fillStyle = '#fff';
        c.font = 'bold 16px sans-serif';
        c.textAlign = 'center';
        c.fillText(name, cx, cy + 71);
      });
    });
    return picture(t, p.w, p.h);
  },

  sign(p) {
    const lines = p.lines ?? [];
    const W = 512,
      H = Math.round((512 * p.h) / p.w);
    const t = texture(W, H, (c) => {
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      if (lines.length > 1) {
        // a paper plate: the old name struck out, the new one written over it
        c.fillStyle = '#fbf8ee';
        c.fillRect(0, 0, W, H);
        c.fillStyle = '#222';
        c.font = `bold ${H * 0.34}px "Comic Sans MS", "Marker Felt", cursive`;
        c.fillText(lines[0]!, W * 0.3, H * 0.32);
        const w0 = c.measureText(lines[0]!).width;
        c.strokeStyle = '#d01e2e';
        c.lineWidth = H * 0.05;
        c.beginPath();
        c.moveTo(W * 0.3 - w0 / 2 - 8, H * 0.36);
        c.lineTo(W * 0.3 + w0 / 2 + 8, H * 0.27);
        c.stroke();
        c.fillStyle = '#d01e2e';
        c.font = `bold ${H * 0.42}px "Comic Sans MS", "Marker Felt", cursive`;
        c.fillText(lines[1]!, W * 0.62, H * 0.7);
      } else {
        c.fillStyle = p.color ?? '#ffc233';
        c.fillRect(0, 0, W, H);
        c.fillStyle = '#ffffff';
        let size = H * 0.62;
        c.font = `bold ${size}px sans-serif`;
        while (c.measureText(lines[0] ?? '').width > W * 0.92 && size > 8) c.font = `bold ${(size *= 0.92)}px sans-serif`;
        c.fillText(lines[0] ?? '', W / 2, H / 2 + H * 0.04);
      }
    });
    return picture(t, p.w, p.h, true);
  },
};
