import * as THREE from 'three';
import type { TilesRenderer } from '3d-tiles-renderer';
import { M } from '../../core/math';
import { GOOGLE_3D } from '../../data/google3d';
import type { Building } from '../../world/OsmParser';
import type { Crown, WorldMap } from '../../world/WorldMap';
import { bilinear, fillHoles, planeBumps } from './heightField';

/** Writes the height of every surface (red) and "something is here" (green). */
const HEIGHT_MATERIAL = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  vertexShader: 'varying float vY; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: 'varying float vY; void main() { gl_FragColor = vec4(vY, 1.0, 0.0, 1.0); }',
});

/** One height image: ground heights round (cx, cz), metres in the scene's frame. */
interface Snapshot {
  h: Float32Array;
  cx: number;
  cz: number;
}

/**
 * Where the photographed ground is, round the player. The game is flat, the real
 * district is not: everything we draw (people, cars, effects, the camera) stands on
 * this map instead of on y = 0.
 *
 * Every `every` seconds Google's city is drawn from straight above into a height image
 * (an extra camera also keeps the tiles all round the player loaded, not only those in
 * view). Roofs and tree crowns are not ground: buildings are cut out by their
 * OpenStreetMap footprints and crowns by the ones found in the aerial photos, narrow
 * bumps (the photographed parked cars) are planed off, and the holes are filled from the
 * ground round them. A new image is blended in, so the ground never jumps. Nothing of
 * it is kept: it lives in memory while the city is on screen.
 */
export class TerrainMap {
  private readonly cfg = GOOGLE_3D.terrain;
  private readonly cam: THREE.OrthographicCamera;
  private readonly scene = new THREE.Scene();
  private readonly target: THREE.WebGLRenderTarget | null = null;
  private readonly pixels: Float32Array;
  private readonly mask: CanvasRenderingContext2D;
  private prev: Snapshot | null = null;
  private cur: Snapshot | null = null;
  /** 0 → 1 while `cur` is blended in over `prev`. */
  private mix = 1;
  private busy = false;
  private last = -1e9;
  private lastNow = 0;
  private tmpB: Building[] = [];
  private tmpC: Crown[] = [];
  /** Told of every new ground map: heights (rows from the south edge) round (cx, cz). */
  onMap: ((h: Float32Array, cx: number, cz: number, world: WorldMap) => void) | null = null;

  constructor(
    tiles: TilesRenderer,
    /** The group holding Google's city in the main scene. */
    private readonly city: THREE.Object3D,
    renderer: THREE.WebGLRenderer,
  ) {
    const { size, texels: n, detail } = this.cfg;
    this.cam = new THREE.OrthographicCamera(-size / 2, size / 2, size / 2, -size / 2, 1, 4000);
    // looking straight down, north at the top of the image
    this.cam.up.set(0, 0, -1);
    tiles.setCamera(this.cam);
    tiles.setResolution(this.cam, detail, detail);
    this.pixels = new Float32Array(n * n * 4);
    const cv = document.createElement('canvas');
    cv.width = cv.height = n;
    this.mask = cv.getContext('2d', { willReadFrequently: true })!;
    this.scene.overrideMaterial = HEIGHT_MATERIAL;
    if (renderer.extensions.has('EXT_color_buffer_float')) {
      this.target = new THREE.WebGLRenderTarget(n, n, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    } else console.warn('[terrain] no float render targets: everything stands at the street level of the start');
  }

  /** Ground height (metres, scene frame) at a point; 0 until the first image is in. */
  heightAt(x: number, z: number): number {
    const cur = this.cur;
    if (!cur) return 0;
    const now = this.sample(cur, x, z);
    return this.mix >= 1 ? now : this.sample(this.prev, x, z) * (1 - this.mix) + now * this.mix;
  }

  /** Ground height in the newest map, without the blend from the one before. */
  latest(x: number, z: number): number {
    return this.sample(this.cur, x, z);
  }

  private sample(s: Snapshot | null, x: number, z: number): number {
    if (!s) return 0;
    const { size, texels: n } = this.cfg;
    const t = size / n;
    // texel centres: column i at x = cx - size/2 + (i + 0.5) t, row j at z = cz + size/2 - (j + 0.5) t
    return bilinear(s.h, n, (x - s.cx + size / 2) / t - 0.5, (s.cz + size / 2 - z) / t - 0.5);
  }

  /** Before the tiles update: keep the overhead camera above the player. */
  follow(x: number, z: number): void {
    this.cam.position.set(x, 2000, z);
    this.cam.lookAt(x, 0, z);
    this.cam.updateMatrixWorld();
  }

  /** After the tiles update: blend, and take a new height image when one is due. */
  update(renderer: THREE.WebGLRenderer, now: number, world: WorldMap): void {
    const dt = Math.min(0.1, (now - this.lastNow) / 1000);
    this.lastNow = now;
    if (this.mix < 1) this.mix = Math.min(1, this.mix + dt / this.cfg.blend);
    const target = this.target;
    if (!target || this.busy || now - this.last < this.cfg.every * 1000) return;
    this.last = now;
    this.busy = true;
    const cx = this.cam.position.x,
      cz = this.cam.position.z;
    // draw the city alone, in heights; then hand it back to the main scene
    const home = this.city.parent;
    this.scene.add(this.city);
    const before = renderer.getRenderTarget();
    const clear = renderer.getClearColor(new THREE.Color());
    const alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.render(this.scene, this.cam);
    renderer.setRenderTarget(before);
    renderer.setClearColor(clear, alpha);
    home?.add(this.city);
    const n = this.cfg.texels;
    renderer
      .readRenderTargetPixelsAsync(target, 0, 0, n, n, this.pixels)
      .then(() => this.build(cx, cz, world))
      .catch((err: unknown) => console.warn('[terrain] height read failed:', err))
      .finally(() => (this.busy = false));
  }

  /** Height image → ground heights: drop roofs and crowns, plane bumps, fill holes. */
  private build(cx: number, cz: number, world: WorldMap): void {
    const n = this.cfg.texels;
    const px = this.pixels;
    const off = this.offGround(cx, cz, world);
    const h = new Float32Array(n * n);
    const known = new Uint8Array(n * n);
    let count = 0;
    for (let k = 0; k < n * n; k++) {
      h[k] = px[k * 4]!;
      if (px[k * 4 + 1]! > 0.5 && off[k * 4 + 3] === 0) {
        known[k] = 1;
        count++;
      }
    }
    if (count < n * n * 0.05) return; // the tiles have not come in yet: keep the last map
    planeBumps(h, known, n, this.cfg.bump);
    fillHoles(h, known, n);
    // the blend so far becomes the starting point of the next one
    this.prev = this.cur && this.mix < 1 ? this.freeze() : this.cur;
    this.cur = { h, cx, cz };
    this.mix = this.prev ? 0 : 1;
    this.onMap?.(h, cx, cz, world);
  }

  /** The blended ground as it stands now, laid out on the current image's grid. */
  private freeze(): Snapshot {
    const cur = this.cur!;
    const { size, texels: n } = this.cfg;
    const t = size / n;
    const h = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) h[j * n + i] = this.heightAt(cur.cx - size / 2 + (i + 0.5) * t, cur.cz + size / 2 - (j + 0.5) * t);
    }
    return { h, cx: cur.cx, cz: cur.cz };
  }

  /** Texels that are not ground: building footprints and tree crowns, with a margin. */
  private offGround(cx: number, cz: number, world: WorldMap): Uint8ClampedArray {
    const c = this.mask;
    const { size, texels: n } = this.cfg;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, n, n);
    // world px → texel (column, row); rows run from the south edge like the height image
    const k = n / (size * M);
    c.setTransform(k, 0, 0, -k, -(cx - size / 2) * (n / size), (cz + size / 2) * (n / size));
    const minX = (cx - size / 2) * M,
      maxX = (cx + size / 2) * M,
      minY = (cz - size / 2) * M,
      maxY = (cz + size / 2) * M;
    c.fillStyle = c.strokeStyle = '#000';
    c.lineWidth = this.cfg.wallMargin * 2 * M;
    c.lineJoin = 'round';
    // one path per building: overlapping footprints drawn as one would cancel out
    for (const b of world.buildingGrid.query(minX, minY, maxX, maxY, (this.tmpB.length = 0, this.tmpB))) {
      c.beginPath();
      b.pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
      c.closePath();
      c.fill();
      c.stroke();
    }
    c.beginPath();
    for (const t of world.crownGrid.query(minX, minY, maxX, maxY, (this.tmpC.length = 0, this.tmpC))) {
      const r = (t.r + this.cfg.crownMargin) * M;
      c.moveTo(t.x + r, t.y);
      c.arc(t.x, t.y, r, 0, Math.PI * 2);
    }
    c.fill();
    return c.getImageData(0, 0, n, n).data;
  }
}
