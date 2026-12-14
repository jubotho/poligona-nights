import { Rng, TAU } from '../core/math';

export type TextureName =
  | 'asphalt' | 'asphaltDark' | 'asphaltLight' | 'sidewalk' | 'paving' | 'grass' | 'park' | 'scrub'
  | 'ground' | 'concrete' | 'yard' | 'dirt' | 'lot' | 'rubber' | 'roofNoise' | 'roofMetal' | 'roofTile' | 'water' | 'grain';

const SIZE = 256;

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

type Painter = (c: CanvasRenderingContext2D, rng: Rng) => void;

/** Draw something at (x, y) and at every wrapped copy so the tile is seamless. */
function wrapped(x: number, y: number, r: number, draw: (x: number, y: number) => void): void {
  for (let ox = -SIZE; ox <= SIZE; ox += SIZE) {
    for (let oy = -SIZE; oy <= SIZE; oy += SIZE) {
      const px = x + ox,
        py = y + oy;
      if (px + r < 0 || px - r > SIZE || py + r < 0 || py - r > SIZE) continue;
      draw(px, py);
    }
  }
}

function speckle(c: CanvasRenderingContext2D, rng: Rng, n: number, light: string, dark: string, maxA: number, size = 1.6): void {
  for (let i = 0; i < n; i++) {
    c.fillStyle = rng.chance(0.5) ? light : dark;
    c.globalAlpha = rng.range(0.15, 1) * maxA;
    const s = rng.range(0.6, size);
    c.fillRect(rng.range(0, SIZE), rng.range(0, SIZE), s, s);
  }
  c.globalAlpha = 1;
}

function blotches(c: CanvasRenderingContext2D, rng: Rng, n: number, color: string, alpha: number, rMin: number, rMax: number): void {
  for (let i = 0; i < n; i++) {
    const r = rng.range(rMin, rMax);
    const a = rng.range(0.3, 1) * alpha;
    wrapped(rng.range(0, SIZE), rng.range(0, SIZE), r, (x, y) => {
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, color.replace('A', String(a)));
      g.addColorStop(1, color.replace('A', '0'));
      c.fillStyle = g;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    });
  }
}

function cracks(c: CanvasRenderingContext2D, rng: Rng, n: number, color: string): void {
  c.strokeStyle = color;
  c.lineWidth = 0.8;
  for (let i = 0; i < n; i++) {
    let x = rng.range(0, SIZE),
      y = rng.range(0, SIZE),
      a = rng.range(0, TAU);
    c.beginPath();
    c.moveTo(x, y);
    for (let s = 0; s < rng.int(4, 9); s++) {
      a += rng.range(-0.7, 0.7);
      x += Math.cos(a) * rng.range(5, 14);
      y += Math.sin(a) * rng.range(5, 14);
      c.lineTo(x, y);
    }
    c.stroke();
  }
}

const asphalt = (base: string, light: string, dark: string): Painter => (c, rng) => {
  c.fillStyle = base;
  c.fillRect(0, 0, SIZE, SIZE);
  blotches(c, rng, 26, 'rgba(0,0,0,A)', 0.14, 14, 46);
  blotches(c, rng, 18, 'rgba(255,255,255,A)', 0.05, 12, 40);
  speckle(c, rng, 2600, light, dark, 0.2);
  cracks(c, rng, 5, 'rgba(0,0,0,0.22)');
  // tar patches
  for (let i = 0; i < 3; i++) {
    c.fillStyle = 'rgba(0,0,0,0.1)';
    const x = rng.range(0, SIZE - 50),
      y = rng.range(0, SIZE - 30);
    c.fillRect(x, y, rng.range(18, 50), rng.range(10, 26));
  }
};

const slabs = (base: string, seam: string, cell: number, jitter: number): Painter => (c, rng) => {
  c.fillStyle = base;
  c.fillRect(0, 0, SIZE, SIZE);
  for (let y = 0; y < SIZE; y += cell) {
    for (let x = 0; x < SIZE; x += cell) {
      c.fillStyle = rng.chance(0.5) ? `rgba(255,255,255,${rng.range(0, jitter)})` : `rgba(0,0,0,${rng.range(0, jitter)})`;
      c.fillRect(x, y, cell, cell);
    }
  }
  blotches(c, rng, 14, 'rgba(0,0,0,A)', 0.07, 16, 44);
  speckle(c, rng, 1400, '#ffffff', '#000000', 0.09);
  c.strokeStyle = seam;
  c.lineWidth = 1;
  c.beginPath();
  for (let i = 0; i <= SIZE; i += cell) {
    c.moveTo(i + 0.5, 0);
    c.lineTo(i + 0.5, SIZE);
    c.moveTo(0, i + 0.5);
    c.lineTo(SIZE, i + 0.5);
  }
  c.stroke();
};

const grass = (base: string, light: string, dark: string, flowers: boolean): Painter => (c, rng) => {
  c.fillStyle = base;
  c.fillRect(0, 0, SIZE, SIZE);
  blotches(c, rng, 30, 'rgba(20,40,10,A)', 0.2, 12, 42);
  blotches(c, rng, 24, 'rgba(190,210,110,A)', 0.1, 10, 36);
  c.lineWidth = 1;
  for (let i = 0; i < 1500; i++) {
    const x = rng.range(0, SIZE),
      y = rng.range(0, SIZE),
      a = rng.range(-2.2, -0.9);
    c.strokeStyle = rng.chance(0.5) ? light : dark;
    c.globalAlpha = rng.range(0.15, 0.5);
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + Math.cos(a) * 3, y + Math.sin(a) * 3);
    c.stroke();
  }
  c.globalAlpha = 1;
  if (flowers) {
    for (let i = 0; i < 26; i++) {
      c.fillStyle = rng.pick(['#f4e9a1', '#ffffff', '#e9a7c0']);
      c.globalAlpha = 0.7;
      c.fillRect(rng.range(0, SIZE), rng.range(0, SIZE), 1.6, 1.6);
    }
    c.globalAlpha = 1;
  }
};

const earth = (base: string, pebbles: number, tufts = 0): Painter => (c, rng) => {
  c.fillStyle = base;
  c.fillRect(0, 0, SIZE, SIZE);
  blotches(c, rng, 34, 'rgba(0,0,0,A)', 0.13, 8, 34);
  blotches(c, rng, 26, 'rgba(255,240,200,A)', 0.1, 8, 30);
  speckle(c, rng, 4200, '#fff4d8', '#1a1408', 0.24, 2);
  cracks(c, rng, 7, 'rgba(30,22,10,0.2)');
  for (let i = 0; i < pebbles; i++) {
    const x = rng.range(0, SIZE),
      y = rng.range(0, SIZE),
      r = rng.range(0.7, 2.2);
    c.fillStyle = 'rgba(0,0,0,0.28)';
    c.beginPath();
    c.arc(x + 0.8, y + 0.8, r, 0, TAU);
    c.fill();
    c.fillStyle = rng.chance(0.5) ? 'rgba(214,206,190,0.55)' : 'rgba(120,112,98,0.6)';
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fill();
  }
  // dry weeds pushing through
  c.lineWidth = 1;
  for (let i = 0; i < tufts; i++) {
    const x = rng.range(0, SIZE),
      y = rng.range(0, SIZE);
    c.strokeStyle = rng.chance(0.5) ? 'rgba(96,120,60,0.55)' : 'rgba(140,140,80,0.5)';
    c.beginPath();
    for (let k = 0; k < 4; k++) {
      const a = rng.range(0, TAU);
      c.moveTo(x, y);
      c.lineTo(x + Math.cos(a) * rng.range(2, 4.5), y + Math.sin(a) * rng.range(2, 4.5));
    }
    c.stroke();
  }
};

const PAINTERS: Record<TextureName, Painter> = {
  asphalt: asphalt('#3b3e47', '#8a8f9c', '#14151a'),
  asphaltDark: asphalt('#33363f', '#7c8190', '#0e0f13'),
  asphaltLight: asphalt('#484b53', '#9da2ad', '#1b1c21'),
  lot: asphalt('#44474f', '#9a9faa', '#17181c'),
  sidewalk: slabs('#a19c92', 'rgba(60,56,48,0.4)', 32, 0.07),
  paving: slabs('#aaa497', 'rgba(70,64,54,0.34)', 16, 0.08),
  concrete: slabs('#817d75', 'rgba(40,38,34,0.3)', 128, 0.035),
  grass: grass('#56803f', '#8fb45a', '#2c4d22', false),
  park: grass('#4f8a45', '#93c268', '#285026', true),
  scrub: (c, rng) => {
    grass('#4c6638', '#7f9a4f', '#26381c', false)(c, rng);
    for (let i = 0; i < 34; i++) {
      const r = rng.range(5, 12);
      wrapped(rng.range(0, SIZE), rng.range(0, SIZE), r, (x, y) => {
        c.fillStyle = 'rgba(28,48,22,0.5)';
        c.beginPath();
        c.arc(x, y, r, 0, TAU);
        c.fill();
        c.fillStyle = 'rgba(110,140,70,0.35)';
        c.beginPath();
        c.arc(x - r * 0.25, y - r * 0.25, r * 0.55, 0, TAU);
        c.fill();
      });
    }
  },
  ground: earth('#716c5f', 110, 70),
  yard: (c, rng) => {
    earth('#6d7658', 60, 90)(c, rng);
    blotches(c, rng, 26, 'rgba(70,110,50,A)', 0.3, 12, 40);
  },
  dirt: earth('#96825f', 200, 40),
  rubber: (c, rng) => {
    c.fillStyle = '#c0703a';
    c.fillRect(0, 0, SIZE, SIZE);
    speckle(c, rng, 2400, '#ffd0a0', '#5a2a10', 0.25);
  },
  roofNoise: (c, rng) => {
    // neutral grit, laid over a flat roof colour
    c.clearRect(0, 0, SIZE, SIZE);
    blotches(c, rng, 26, 'rgba(0,0,0,A)', 0.15, 8, 30);
    blotches(c, rng, 20, 'rgba(255,255,255,A)', 0.09, 8, 26);
    speckle(c, rng, 5200, '#ffffff', '#000000', 0.3);
    // overlapping strips of roofing felt
    for (let y = 0; y < SIZE; y += 32) {
      c.fillStyle = 'rgba(0,0,0,0.16)';
      c.fillRect(0, y, SIZE, 1.5);
      c.fillStyle = 'rgba(255,255,255,0.07)';
      c.fillRect(0, y + 1.5, SIZE, 1);
    }
    for (let i = 0; i < 6; i++) {
      // rain streaks and tar repairs
      c.fillStyle = 'rgba(0,0,0,0.08)';
      c.fillRect(rng.range(0, SIZE), rng.range(0, SIZE), rng.range(20, 70), rng.range(3, 8));
    }
  },
  roofMetal: (c, rng) => {
    c.clearRect(0, 0, SIZE, SIZE);
    for (let x = 0; x < SIZE; x += 16) {
      c.fillStyle = 'rgba(255,255,255,0.12)';
      c.fillRect(x, 0, 3, SIZE);
      c.fillStyle = 'rgba(0,0,0,0.16)';
      c.fillRect(x + 3, 0, 2, SIZE);
    }
    blotches(c, rng, 16, 'rgba(90,50,20,A)', 0.14, 14, 40);
    speckle(c, rng, 900, '#ffffff', '#000000', 0.1);
  },
  roofTile: (c, rng) => {
    c.clearRect(0, 0, SIZE, SIZE);
    for (let y = 0; y < SIZE; y += 8) {
      c.fillStyle = 'rgba(0,0,0,0.2)';
      c.fillRect(0, y, SIZE, 1.5);
      for (let x = (y / 8) % 2 === 0 ? 0 : 6; x < SIZE; x += 12) {
        c.fillStyle = `rgba(0,0,0,${rng.range(0.03, 0.14)})`;
        c.fillRect(x, y, 1.2, 8);
      }
    }
    blotches(c, rng, 18, 'rgba(255,220,180,A)', 0.1, 10, 34);
  },
  water: (c, rng) => {
    c.fillStyle = '#2f6f8f';
    c.fillRect(0, 0, SIZE, SIZE);
    blotches(c, rng, 30, 'rgba(160,220,255,A)', 0.12, 10, 40);
  },
  grain: (c, rng) => {
    // neutral grit laid over aerial photos with `overlay` blending: adds the fine
    // detail a 30 cm photo cannot have when you stand right on top of it
    c.fillStyle = '#808080';
    c.fillRect(0, 0, SIZE, SIZE);
    speckle(c, rng, 9000, '#ffffff', '#000000', 0.5, 1.4);
    blotches(c, rng, 18, 'rgba(0,0,0,A)', 0.12, 6, 22);
    blotches(c, rng, 14, 'rgba(255,255,255,A)', 0.1, 6, 20);
  },
};

const canvases = new Map<TextureName, HTMLCanvasElement>();
/** World px one texture tile covers (2 texture px per world px). */
export const TEXTURE_TILE_PX = SIZE / 2;

/**
 * The tileable canvas behind a ground or roof texture, painted once and shared by
 * both views: the 2D view makes a pattern of it, the 3D view a texture.
 */
export function textureCanvas(name: TextureName): HTMLCanvasElement {
  let cv = canvases.get(name);
  if (!cv) {
    cv = makeCanvas(SIZE, SIZE);
    PAINTERS[name](cv.getContext('2d')!, new Rng(name.length * 7919 + name.charCodeAt(0) * 131 + name.charCodeAt(name.length - 1)));
    canvases.set(name, cv);
  }
  return cv;
}

/**
 * Procedural texture + sprite factory. Everything is drawn once into offscreen
 * canvases; there are no image files anywhere in the game.
 */
export class TextureCache {
  private patterns = new Map<TextureName, CanvasPattern>();
  private glows = new Map<string, HTMLCanvasElement>();
  private trees: HTMLCanvasElement[] = [];
  private blob: HTMLCanvasElement | null = null;
  private coneCv: HTMLCanvasElement | null = null;

  constructor(private readonly ctx: CanvasRenderingContext2D) {}

  /** Tileable pattern in world space (2 texture px per world px, so it stays crisp when zoomed in). */
  pattern(name: TextureName, rotation?: number): CanvasPattern {
    let p = this.patterns.get(name);
    if (!p) {
      p = this.ctx.createPattern(textureCanvas(name), 'repeat')!;
      p.setTransform(new DOMMatrix().scale(0.5));
      this.patterns.set(name, p);
    }
    // rotated use (e.g. roof ribs along a building's axis) re-aims the shared pattern each time
    if (rotation !== undefined) p.setTransform(new DOMMatrix().rotate((rotation * 180) / Math.PI).scale(0.5));
    return p;
  }

  /** Soft radial glow sprite, tinted 'r,g,b'. */
  glow(rgb: string): HTMLCanvasElement {
    let cv = this.glows.get(rgb);
    if (!cv) {
      cv = makeCanvas(128, 128);
      const c = cv.getContext('2d')!;
      const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, `rgba(${rgb},1)`);
      g.addColorStop(0.18, `rgba(${rgb},0.6)`);
      g.addColorStop(0.5, `rgba(${rgb},0.16)`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
      this.glows.set(rgb, cv);
    }
    return cv;
  }

  /** Headlight beam: apex at the left-middle, fading forward and to the sides. */
  cone(): HTMLCanvasElement {
    if (!this.coneCv) {
      const W = 256,
        H = 192;
      const cv = (this.coneCv = makeCanvas(W, H));
      const c = cv.getContext('2d')!;
      const g = c.createRadialGradient(0, H / 2, 2, 0, H / 2, W);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.25, 'rgba(255,255,255,0.62)');
      g.addColorStop(0.65, 'rgba(255,255,255,0.2)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(0, H / 2 - 5);
      c.lineTo(W, 6);
      c.lineTo(W, H - 6);
      c.lineTo(0, H / 2 + 5);
      c.closePath();
      c.fill();
      // feather the edges of the wedge
      c.globalCompositeOperation = 'destination-in';
      const e = c.createLinearGradient(0, 0, 0, H);
      e.addColorStop(0, 'rgba(0,0,0,0)');
      e.addColorStop(0.3, 'rgba(0,0,0,1)');
      e.addColorStop(0.7, 'rgba(0,0,0,1)');
      e.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = e;
      c.fillRect(0, 0, W, H);
    }
    return this.coneCv;
  }

  /** Soft dark blob used for tree / small object shadows. */
  shadowBlob(): HTMLCanvasElement {
    if (!this.blob) {
      this.blob = makeCanvas(96, 96);
      const c = this.blob.getContext('2d')!;
      const g = c.createRadialGradient(48, 48, 6, 48, 48, 48);
      g.addColorStop(0, 'rgba(14,10,30,0.85)');
      g.addColorStop(0.6, 'rgba(14,10,30,0.55)');
      g.addColorStop(1, 'rgba(14,10,30,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 96, 96);
    }
    return this.blob;
  }

  /** Leafy canopy sprite seen from above, lit from the upper left. */
  tree(variant: number): HTMLCanvasElement {
    const i = ((variant % 4) + 4) % 4;
    let cv = this.trees[i];
    if (!cv) {
      const S = 128;
      cv = makeCanvas(S, S);
      const c = cv.getContext('2d')!;
      const rng = new Rng(9001 + i * 77);
      const palettes = [
        ['#1f4a22', '#2f6b2c', '#4c9440', '#7dbb57'],
        ['#23502a', '#37772f', '#5aa244', '#93c860'],
        ['#2a4a1e', '#456f28', '#6c9a36', '#a3c552'],
        ['#1d4428', '#2b6337', '#44894a', '#73b46a'],
      ];
      const pal = palettes[i]!;
      const leaf = (n: number, color: string, spread: number, rMin: number, rMax: number, ox: number, oy: number): void => {
        c.fillStyle = color;
        for (let k = 0; k < n; k++) {
          const a = rng.range(0, TAU),
            d = Math.sqrt(rng.next()) * spread;
          c.beginPath();
          c.arc(S / 2 + Math.cos(a) * d + ox, S / 2 + Math.sin(a) * d + oy, rng.range(rMin, rMax), 0, TAU);
          c.fill();
        }
      };
      leaf(30, pal[0]!, 44, 10, 17, 0, 0);
      leaf(34, pal[1]!, 40, 8, 14, -3, -3);
      leaf(30, pal[2]!, 32, 6, 11, -8, -8);
      leaf(18, pal[3]!, 22, 3, 7, -14, -14);
      // dappled shade on the lower right
      c.globalCompositeOperation = 'source-atop';
      const g = c.createRadialGradient(S * 0.36, S * 0.36, S * 0.1, S / 2, S / 2, S * 0.62);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(6,18,12,0.5)');
      c.fillStyle = g;
      c.fillRect(0, 0, S, S);
      this.trees[i] = cv;
    }
    return cv;
  }
}

export { makeCanvas };
