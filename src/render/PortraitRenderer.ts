import { TAU, shade } from '../core/math';
import type { CharacterDef } from '../data/characters';
import { artImage } from './artImage';
import { BEARDS, HAIR } from './portraitParts';
import type { Face } from './portraitParts';

function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  c.beginPath();
  c.moveTo(x + r, y);
  c.lineTo(x + w - r, y);
  c.quadraticCurveTo(x + w, y, x + w, y + r);
  c.lineTo(x + w, y + h - r);
  c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  c.lineTo(x + r, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - r);
  c.lineTo(x, y + r);
  c.quadraticCurveTo(x, y, x + r, y);
  c.closePath();
}

/**
 * A contact's face: the painted one (`CharacterDef.art`) once it has come, else a crisp
 * vector bust generated entirely from `CharacterDef.portrait`.
 * Drawn in a 100×100 design space; `talk` (0..1) opens the mouth, `time` blinks.
 */
export function drawPortrait(c: CanvasRenderingContext2D, ch: CharacterDef, x: number, y: number, size: number, time: number, talk: number): void {
  const painted = ch.art && artImage(ch.art);
  if (painted) {
    // a painted face does not move its mouth: it leans in a little as they talk
    const zoom = 1 + 0.018 * talk,
      from = painted.naturalWidth * (1 - 1 / zoom) * 0.5;
    c.save();
    rr(c, x, y, size, size, size * 0.08);
    c.clip();
    c.drawImage(painted, from, from, painted.naturalWidth - 2 * from, painted.naturalHeight - 2 * from, x, y, size, size);
    c.restore();
    return;
  }
  const p = ch.portrait;
  c.save();
  c.translate(x, y);
  c.scale(size / 100, size / 100);
  rr(c, 0, 0, 100, 100, 8);
  c.save();
  c.clip();

  // backdrop
  const bg = c.createLinearGradient(0, 0, 0, 100);
  bg.addColorStop(0, p.bg[0]);
  bg.addColorStop(1, p.bg[1]);
  c.fillStyle = bg;
  c.fillRect(0, 0, 100, 100);
  c.fillStyle = 'rgba(255,255,255,0.05)';
  c.beginPath();
  c.arc(72, 22, 46, 0, TAU);
  c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.045)';
  c.lineWidth = 1;
  c.beginPath();
  for (let i = -100; i < 100; i += 9) {
    c.moveTo(i, 100);
    c.lineTo(i + 100, 0);
  }
  c.stroke();

  const cx = 50;
  const jw = 21 * p.jaw; // half face width
  const face: Face = { c, p, cx, jw };
  // shoulders + jacket
  c.fillStyle = p.jacket;
  c.beginPath();
  c.moveTo(4, 104);
  c.quadraticCurveTo(8, 76, 34, 72);
  c.lineTo(66, 72);
  c.quadraticCurveTo(92, 76, 96, 104);
  c.closePath();
  c.fill();
  c.fillStyle = 'rgba(0,0,0,0.22)';
  c.beginPath();
  c.moveTo(50, 104);
  c.lineTo(66, 72);
  c.quadraticCurveTo(92, 76, 96, 104);
  c.closePath();
  c.fill();
  if (p.top !== 'tee') {
    // shirt V and lapels
    c.fillStyle = p.shirt;
    c.beginPath();
    c.moveTo(38, 72);
    c.lineTo(50, 92);
    c.lineTo(62, 72);
    c.closePath();
    c.fill();
    c.strokeStyle = shade(p.jacket, -0.4);
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(36, 71);
    c.lineTo(48, 96);
    c.moveTo(64, 71);
    c.lineTo(52, 96);
    c.stroke();
  }
  if (p.extras.includes('chain')) {
    c.strokeStyle = '#e8c44a';
    c.lineWidth = 1.8;
    c.beginPath();
    c.arc(cx, 70, 11, 0.25, Math.PI - 0.25);
    c.stroke();
  }
  // neck
  c.fillStyle = shade(p.skin, -0.18);
  c.fillRect(cx - 8.5, 58, 17, 17);
  if (p.top === 'tee') {
    // a T-shirt's round neck over the base of the neck
    c.fillStyle = p.jacket;
    c.beginPath();
    c.moveTo(cx - 14, 71.5);
    c.quadraticCurveTo(cx, 82, cx + 14, 71.5);
    c.lineTo(cx + 16, 80);
    c.lineTo(cx - 16, 80);
    c.closePath();
    c.fill();
    c.strokeStyle = shade(p.jacket, 0.25);
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(cx - 13.5, 71.8);
    c.quadraticCurveTo(cx, 81.5, cx + 13.5, 71.8);
    c.stroke();
  }

  // long hair behind the head
  if (p.hairStyle === 'long') {
    c.fillStyle = p.hair;
    c.beginPath();
    c.moveTo(cx - jw - 5, 34);
    c.quadraticCurveTo(cx - jw - 9, 62, cx - jw - 2, 82);
    c.lineTo(cx + jw + 2, 82);
    c.quadraticCurveTo(cx + jw + 9, 62, cx + jw + 5, 34);
    c.closePath();
    c.fill();
  }
  // ears
  c.fillStyle = shade(p.skin, -0.1);
  c.beginPath();
  c.ellipse(cx - jw - 1, 44, 3.2, 5.2, 0, 0, TAU);
  c.ellipse(cx + jw + 1, 44, 3.2, 5.2, 0, 0, TAU);
  c.fill();
  if (p.extras.includes('earring')) {
    c.fillStyle = '#f2d060';
    c.beginPath();
    c.arc(cx + jw + 1.6, 50.5, 1.7, 0, TAU);
    c.fill();
  }
  // head: skull + jaw
  c.fillStyle = p.skin;
  c.beginPath();
  c.moveTo(cx - jw, 36);
  c.quadraticCurveTo(cx - jw, 14, cx, 14);
  c.quadraticCurveTo(cx + jw, 14, cx + jw, 36);
  c.lineTo(cx + jw - 1, 50);
  c.quadraticCurveTo(cx + jw * 0.72, 66, cx, 67);
  c.quadraticCurveTo(cx - jw * 0.72, 66, cx - jw + 1, 50);
  c.closePath();
  c.fill();
  // stylised hard shadow on one side of the face
  c.save();
  c.clip();
  c.fillStyle = 'rgba(40,10,30,0.2)';
  c.fillRect(cx + 5, 0, 60, 100);
  c.fillStyle = 'rgba(255,255,255,0.07)';
  c.fillRect(cx - jw, 14, 8, 60);
  c.restore();

  // beard
  BEARDS[p.beard](face, shade(p.hair, -0.05));

  if (p.blush) {
    // rosy cheeks
    for (const s of [-1, 1]) {
      const bx = cx + s * jw * 0.56;
      const g = c.createRadialGradient(bx, 49, 0, bx, 49, 6.5);
      g.addColorStop(0, `rgba(232,96,96,${0.42 * p.blush})`);
      g.addColorStop(1, 'rgba(232,96,96,0)');
      c.fillStyle = g;
      c.fillRect(bx - 7, 42, 14, 14);
    }
  }

  // mouth: opens while talking; at rest a smile (if any) keeps the lips closed
  const open = 0.6 + talk * 3.2;
  if (p.smile && talk < 0.05) {
    const up = 1.6 * p.smile;
    c.fillStyle = p.lips ?? shade(p.skin, -0.3);
    c.beginPath();
    c.moveTo(cx - 5.6, 56.6 - up);
    c.quadraticCurveTo(cx, 61.4 - up * 0.3, cx + 5.6, 56.6 - up);
    c.quadraticCurveTo(cx, 58.4, cx - 5.6, 56.6 - up);
    c.fill();
    c.strokeStyle = '#3a1218';
    c.lineWidth = 1.1;
    c.beginPath();
    c.moveTo(cx - 6, 56.4 - up);
    c.quadraticCurveTo(cx, 58.6, cx + 6, 56.4 - up);
    c.stroke();
  } else {
    c.fillStyle = '#3a1218';
    c.beginPath();
    c.ellipse(cx, 57.2, 5.2, open, 0, 0, TAU);
    c.fill();
  }
  if (talk > 0.35) {
    c.fillStyle = '#f2ece2';
    c.fillRect(cx - 3.4, 57.2 - open, 6.8, 1.1);
  }
  // nose
  c.strokeStyle = shade(p.skin, -0.32);
  c.lineWidth = 1.5;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(cx + 1, 39);
  c.lineTo(cx + 3.4, 48);
  c.lineTo(cx - 1.2, 49);
  c.stroke();

  // eyes (blink every few seconds)
  const blink = time % 3.7 < 0.11;
  const ey = 39;
  for (const s of [-1, 1]) {
    const ex = cx + s * jw * 0.46;
    if (blink) {
      c.strokeStyle = shade(p.skin, -0.45);
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(ex - 4, ey);
      c.lineTo(ex + 4, ey);
      c.stroke();
    } else {
      c.fillStyle = '#f4f1ea';
      c.beginPath();
      c.ellipse(ex, ey, 4.1, 2.5, 0, 0, TAU);
      c.fill();
      c.fillStyle = p.eyes ?? '#1b1410';
      c.beginPath();
      c.arc(ex + 0.6, ey, 1.9, 0, TAU);
      c.fill();
      if (p.eyes) {
        c.fillStyle = '#16100c';
        c.beginPath();
        c.arc(ex + 0.6, ey, 0.95, 0, TAU);
        c.fill();
      }
      c.fillStyle = 'rgba(255,255,255,0.8)';
      c.fillRect(ex + 0.9, ey - 1.3, 0.9, 0.9);
    }
    // brows: heavier and lower with age / attitude
    c.strokeStyle = shade(p.hair, -0.1);
    c.lineWidth = 2.1;
    const outer = ey - 6.2 + p.age * 1.6;
    const inner = outer + (ey - 5.2 + (s === 1 ? 0 : 0.6) - outer) * (p.browTilt ?? 1);
    c.beginPath();
    c.moveTo(ex - 5 * s - s * 0.5, inner);
    c.lineTo(ex + 4.5 * s, outer);
    c.stroke();
  }
  if (p.age > 0.6) {
    c.strokeStyle = shade(p.skin, -0.25);
    c.lineWidth = 0.8;
    c.beginPath();
    c.moveTo(cx - 12, 24);
    c.lineTo(cx + 12, 24);
    c.moveTo(cx - 10, 27.5);
    c.lineTo(cx + 10, 27.5);
    c.moveTo(cx - jw * 0.5, 52);
    c.quadraticCurveTo(cx - jw * 0.62, 56, cx - jw * 0.5, 60);
    c.moveTo(cx + jw * 0.5, 52);
    c.quadraticCurveTo(cx + jw * 0.62, 56, cx + jw * 0.5, 60);
    c.stroke();
  }
  if (p.extras.includes('scar')) {
    c.strokeStyle = shade(p.skin, 0.3);
    c.lineWidth = 1.3;
    c.beginPath();
    c.moveTo(cx - jw * 0.78, 30);
    c.lineTo(cx - jw * 0.42, 47);
    c.stroke();
  }
  if (p.extras.includes('mole')) {
    c.fillStyle = '#5a3a2a';
    c.beginPath();
    c.arc(cx + jw * 0.55, 52, 1.2, 0, TAU);
    c.fill();
  }

  // hair
  c.fillStyle = p.hair;
  HAIR[p.hairStyle](face);

  // glasses
  if (p.glasses !== 'none') {
    const dark = p.glasses === 'shades';
    c.lineWidth = 1.8;
    c.strokeStyle = dark ? '#0b0b0e' : '#2a2420';
    for (const s of [-1, 1]) {
      const ex = cx + s * jw * 0.46;
      c.fillStyle = dark ? 'rgba(8,8,12,0.94)' : 'rgba(180,220,255,0.18)';
      c.beginPath();
      if (p.glasses === 'round') c.arc(ex, ey, 6, 0, TAU);
      else rr(c, ex - 6.6, ey - 4.2, 13.2, 8.4, 2);
      c.fill();
      c.stroke();
      if (dark) {
        c.fillStyle = 'rgba(255,255,255,0.22)';
        c.fillRect(ex - 4.5, ey - 2.8, 4, 1.4);
      }
    }
    c.beginPath();
    c.moveTo(cx - jw * 0.46 + 6, ey);
    c.lineTo(cx + jw * 0.46 - 6, ey);
    c.moveTo(cx - jw * 0.46 - 6.5, ey);
    c.lineTo(cx - jw - 1, ey - 1.5);
    c.moveTo(cx + jw * 0.46 + 6.5, ey);
    c.lineTo(cx + jw + 1, ey - 1.5);
    c.stroke();
  }

  // headwear
  if (p.hat !== 'none') {
    c.fillStyle = p.hatColor;
    if (p.hat === 'cap') {
      c.beginPath();
      c.moveTo(cx - jw - 2.5, 26);
      c.quadraticCurveTo(cx - jw - 2, 7, cx, 7);
      c.quadraticCurveTo(cx + jw + 2, 7, cx + jw + 2.5, 26);
      c.closePath();
      c.fill();
      c.fillStyle = shade(p.hatColor, -0.3);
      c.beginPath();
      c.ellipse(cx - 5, 27, jw + 9, 4.2, -0.06, 0, TAU);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.3)';
      rr(c, cx - 5, 13, 10, 7, 2);
      c.fill();
    } else if (p.hat === 'beanie') {
      c.beginPath();
      c.moveTo(cx - jw - 2.5, 29);
      c.quadraticCurveTo(cx - jw - 3, 5, cx, 5);
      c.quadraticCurveTo(cx + jw + 3, 5, cx + jw + 2.5, 29);
      c.closePath();
      c.fill();
      c.fillStyle = shade(p.hatColor, 0.16);
      c.fillRect(cx - jw - 2.5, 23.5, jw * 2 + 5, 6.5);
    } else if (p.hat === 'flatcap') {
      c.beginPath();
      c.moveTo(cx - jw - 4, 24);
      c.quadraticCurveTo(cx - jw, 8, cx + 2, 9);
      c.quadraticCurveTo(cx + jw + 7, 11, cx + jw + 4, 24);
      c.quadraticCurveTo(cx, 20, cx - jw - 4, 24);
      c.closePath();
      c.fill();
      c.fillStyle = shade(p.hatColor, -0.3);
      c.beginPath();
      c.ellipse(cx - 8, 25, jw + 4, 3, 0.05, 0, TAU);
      c.fill();
    } else if (p.hat === 'headset') {
      c.strokeStyle = p.hatColor;
      c.lineWidth = 3;
      c.beginPath();
      c.arc(cx, 38, jw + 4, Math.PI * 1.08, Math.PI * 1.92);
      c.stroke();
      c.fillStyle = p.hatColor;
      rr(c, cx - jw - 6.5, 37, 6.5, 13, 2);
      c.fill();
      rr(c, cx + jw, 37, 6.5, 13, 2);
      c.fill();
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(cx - jw - 3, 50);
      c.quadraticCurveTo(cx - jw - 2, 60, cx - 8, 59);
      c.stroke();
      c.beginPath();
      c.arc(cx - 8, 59, 2, 0, TAU);
      c.fill();
    }
  }

  if (p.extras.includes('cigarette') || p.extras.includes('toothpick')) {
    const cig = p.extras.includes('cigarette');
    c.strokeStyle = cig ? '#f1ede4' : '#d9b77a';
    c.lineWidth = cig ? 2 : 1.1;
    c.beginPath();
    c.moveTo(cx + 4, 57.5);
    c.lineTo(cx + 17, 60.5);
    c.stroke();
    if (cig) {
      c.fillStyle = '#ff7a3d';
      c.beginPath();
      c.arc(cx + 17.5, 60.6, 1.4 + Math.sin(time * 3) * 0.3, 0, TAU);
      c.fill();
      c.strokeStyle = 'rgba(230,230,240,0.3)';
      c.lineWidth = 1.5;
      c.beginPath();
      for (let i = 0; i < 4; i++) {
        const yy = 58 - i * 9 - ((time * 9) % 9);
        c.moveTo(cx + 18 + Math.sin(time * 2 + i) * 2.5, yy);
        c.quadraticCurveTo(cx + 23 + Math.sin(time * 2 + i + 1) * 3, yy - 4.5, cx + 18 + Math.sin(time * 2 + i + 2) * 2.5, yy - 9);
      }
      c.stroke();
    }
  }

  // CRT scanlines + inner vignette
  c.fillStyle = 'rgba(0,0,0,0.1)';
  for (let yy = 0; yy < 100; yy += 3) c.fillRect(0, yy, 100, 1);
  const vg = c.createRadialGradient(50, 46, 30, 50, 50, 76);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.5)');
  c.fillStyle = vg;
  c.fillRect(0, 0, 100, 100);
  c.restore();

  rr(c, 0, 0, 100, 100, 8);
  c.strokeStyle = ch.color;
  c.lineWidth = 2.5;
  c.stroke();
  c.restore();
}
