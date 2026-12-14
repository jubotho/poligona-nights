import * as THREE from 'three';
import { M } from '../../core/math';
import type { Vec2 } from '../../core/math';

/** World pixels → scene metres. The 3D scene is in metres: X east, Y up, Z south. */
export const S = 1 / M;

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

const colorCache = new Map<string, THREE.Color>();
/** Parses '#rrggbb', 'r,g,b' and 'rgb(r,g,b)' (the three spellings the game data uses). */
export function parseColor(s: string): THREE.Color {
  let c = colorCache.get(s);
  if (c) return c;
  if (s.startsWith('#') || !s.includes(',')) c = new THREE.Color(s);
  else {
    const m = s.match(/[\d.]+/g) ?? ['255', '255', '255'];
    c = new THREE.Color().setRGB(Number(m[0]) / 255, Number(m[1]) / 255, Number(m[2]) / 255, THREE.SRGBColorSpace);
  }
  colorCache.set(s, c);
  return c;
}

/** Growable triangle soup for flat things lying on the ground (always facing up). */
export class FlatMesh {
  pos: number[] = [];
  uv: number[] = [];

  private v(x: number, y: number, z: number, u: number, v: number): void {
    this.pos.push(x, y, z);
    this.uv.push(u, v);
  }

  /** Quad from four world-pixel corners (any order around the outline). */
  quad(a: Vec2, b: Vec2, c: Vec2, d: Vec2, y: number, uvScale = 0): void {
    const p = [a, b, c, a, c, d];
    for (const q of p) this.v(q.x * S, y, q.y * S, q.x * S * uvScale, q.y * S * uvScale);
  }

  /** Disc (fan) centred on a world-pixel point; radius in world pixels. */
  disc(cx: number, cy: number, r: number, y: number, uvScale = 0, segments = 12): void {
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2,
        a1 = ((i + 1) / segments) * Math.PI * 2;
      const p0 = { x: cx + Math.cos(a0) * r, y: cy + Math.sin(a0) * r },
        p1 = { x: cx + Math.cos(a1) * r, y: cy + Math.sin(a1) * r };
      for (const q of [{ x: cx, y: cy }, p0, p1]) this.v(q.x * S, y, q.y * S, q.x * S * uvScale, q.y * S * uvScale);
    }
  }

  /**
   * Constant-width band along a polyline with mitred corners. `pts` and `halfW`
   * are in world pixels; `caps` rounds both ends so bands meet cleanly at junctions.
   */
  ribbon(pts: readonly Vec2[], halfW: number, y: number, uvScale = 0, caps = false): void {
    const n = pts.length;
    if (n < 2) return;
    const left: Vec2[] = [],
      right: Vec2[] = [];
    for (let i = 0; i < n; i++) {
      const p = pts[i]!;
      const a = pts[Math.max(0, i - 1)]!,
        b = pts[Math.min(n - 1, i + 1)]!;
      let d0x = p.x - a.x,
        d0y = p.y - a.y,
        d1x = b.x - p.x,
        d1y = b.y - p.y;
      const l0 = Math.hypot(d0x, d0y),
        l1 = Math.hypot(d1x, d1y);
      if (l0 > 1e-6) {
        d0x /= l0;
        d0y /= l0;
      } else {
        d0x = d1x / (l1 || 1);
        d0y = d1y / (l1 || 1);
      }
      if (l1 > 1e-6) {
        d1x /= l1;
        d1y /= l1;
      } else {
        d1x = d0x;
        d1y = d0y;
      }
      // mitre: average of the two segment normals, stretched to keep the width
      let nx = -(d0y + d1y),
        ny = d0x + d1x;
      const nl = Math.hypot(nx, ny) || 1;
      nx /= nl;
      ny /= nl;
      const k = halfW / Math.max(0.5, nx * -d0y + ny * d0x);
      left.push({ x: p.x + nx * k, y: p.y + ny * k });
      right.push({ x: p.x - nx * k, y: p.y - ny * k });
    }
    for (let i = 0; i + 1 < n; i++) this.quad(left[i]!, left[i + 1]!, right[i + 1]!, right[i]!, y, uvScale);
    if (caps) {
      this.disc(pts[0]!.x, pts[0]!.y, halfW, y, uvScale);
      this.disc(pts[n - 1]!.x, pts[n - 1]!.y, halfW, y, uvScale);
    }
  }

  /** Dashes of `dash` length every `period` along a polyline (all in world pixels). */
  dashes(pts: readonly Vec2[], halfW: number, dash: number, period: number, y: number): void {
    let carry = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!,
        b = pts[i + 1]!;
      const l = Math.hypot(b.x - a.x, b.y - a.y);
      if (l < 1e-6) continue;
      const ux = (b.x - a.x) / l,
        uy = (b.y - a.y) / l;
      const nx = -uy * halfW,
        ny = ux * halfW;
      let d = carry;
      for (; d < l; d += period) {
        const e = Math.min(l, d + dash);
        if (e - d < dash * 0.3) continue;
        const p0 = { x: a.x + ux * d, y: a.y + uy * d },
          p1 = { x: a.x + ux * e, y: a.y + uy * e };
        this.quad({ x: p0.x + nx, y: p0.y + ny }, { x: p1.x + nx, y: p1.y + ny }, { x: p1.x - nx, y: p1.y - ny }, { x: p0.x - nx, y: p0.y - ny }, y);
      }
      carry = d - l;
    }
  }

  get empty(): boolean {
    return this.pos.length === 0;
  }

  geometry(): THREE.BufferGeometry {
    this.faceUp();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    const normals = new Float32Array(this.pos.length);
    for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
    g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    g.computeBoundingSphere();
    return g;
  }

  /**
   * Winds every triangle so its front faces the sky. Builders add triangles in
   * whatever order is convenient (caps, quads "in any order", triangulated areas);
   * a triangle seen from behind gets its normal flipped by a double-sided material
   * and renders dark, which showed as dark discs wherever two road pieces met.
   */
  private faceUp(): void {
    const p = this.pos,
      uv = this.uv;
    for (let t = 0; t + 8 < p.length; t += 9) {
      const ux = p[t + 3]! - p[t]!,
        uz = p[t + 5]! - p[t + 2]!,
        vx = p[t + 6]! - p[t]!,
        vz = p[t + 8]! - p[t + 2]!;
      if (uz * vx - ux * vz >= 0) continue;
      // swap the 2nd and 3rd vertex (position and uv)
      for (let k = 0; k < 3; k++) [p[t + 3 + k], p[t + 6 + k]] = [p[t + 6 + k]!, p[t + 3 + k]!];
      const u = (t / 3) * 2;
      for (let k = 0; k < 2; k++) [uv[u + 2 + k], uv[u + 4 + k]] = [uv[u + 4 + k]!, uv[u + 2 + k]!];
    }
  }
}

/** A flat overlay never fights the ground for depth and never hides what stands on it. */
export function flatMaterial(opts: THREE.MeshLambertMaterialParameters, layer: number): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 - layer, polygonOffsetUnits: -2 - layer * 2, ...opts,
  });
}
