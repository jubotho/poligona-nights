import * as THREE from 'three';
import type { TilesRenderer } from '3d-tiles-renderer';
import { M } from '../../core/math';
import { GOOGLE_3D } from '../../data/google3d';
import type { Building } from '../../world/OsmParser';
import type { Crown, WorldMap } from '../../world/WorldMap';
import { GroundGrid } from './GroundGrid';
import { fillHoles, planeBumps, smooth } from './heightField';

/** Writes the height of every surface (red), "something is here" (green) and how coarse its tile is (blue). */
const HEIGHT_MATERIAL = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  uniforms: { uErr: { value: 0 } },
  vertexShader: 'varying float vY; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: 'uniform float uErr; varying float vY; void main() { gl_FragColor = vec4(vY, 1.0, uErr, 1.0); }',
});

/** One height image of the city round (cx, cz), as handed to `TerrainMap.onMap`. */
export interface HeightImage {
  /** Its centre (scene metres), texels across and their size (metres). */
  cx: number;
  cz: number;
  n: number;
  cell: number;
  /** The ground-grid cell of its north-west corner. */
  i0: number;
  j0: number;
  /** Rows from the south edge: the ground as just measured, not yet smoothed (closest to the photographed street). */
  ground: Float32Array;
  /** Rows from the south edge: the top of whatever stands there, NaN where nothing was seen. */
  top: Float32Array;
  /** How far off each texel may be (sharper tiles less), rows from north to south as GroundGrid takes them. */
  err: Float32Array;
}

/**
 * The real ground, which climbs and falls (the game itself is flat): what everything we
 * draw stands on. Measured from Google's city and then kept (GroundGrid), so the same
 * spot always has the same height; only sharper tiles coming in can still correct it.
 *
 * Every `every` seconds the city round the player is drawn from straight above into a
 * height image (an extra camera also keeps the tiles all round the player loaded). Roofs
 * and tree crowns are not ground: buildings are cut out by their OpenStreetMap
 * footprints and crowns by the ones found in the aerial photos, narrow bumps (the
 * photographed parked cars) are planed off, the holes are filled from the ground round
 * them and the photographed ripples smoothed away. The image moves in whole steps, so
 * every measurement lands on the same cells. Nothing of it is stored: it lives in memory
 * while the city is on screen.
 */
export class TerrainMap {
  private readonly cfg = GOOGLE_3D.terrain;
  private readonly grid: GroundGrid;
  private readonly cam: THREE.OrthographicCamera;
  private readonly scene = new THREE.Scene();
  private readonly target: THREE.WebGLRenderTarget | null = null;
  private readonly pixels: Float32Array;
  private readonly mask: CanvasRenderingContext2D;
  private busy = false;
  private last = -1e9;
  private tmpB: Building[] = [];
  private tmpC: Crown[] = [];
  /** Told of every new height image. */
  onMap: ((img: HeightImage, world: WorldMap) => void) | null = null;

  constructor(
    tiles: TilesRenderer,
    /** The group holding Google's city in the main scene. */
    private readonly city: THREE.Object3D,
    renderer: THREE.WebGLRenderer,
  ) {
    const { size, texels: n, detail } = this.cfg;
    this.grid = new GroundGrid(size / n);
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
    } else console.warn('[terrain] no float render targets: everything stands at street level of the map centre');
  }

  /** Ground height (metres) at a scene point. */
  heightAt(x: number, z: number): number {
    return this.grid.heightAt(x, z);
  }

  /** A tile mesh of Google's city, and how coarse its tile is (metres): sharper tiles win. */
  tag(mesh: THREE.Mesh, error: number): void {
    mesh.onBeforeRender = (_r, _s, _c, _g, material) => {
      if (material !== HEIGHT_MATERIAL) return;
      HEIGHT_MATERIAL.uniforms.uErr!.value = error;
      HEIGHT_MATERIAL.uniformsNeedUpdate = true;
    };
  }

  /** Before the tiles update: keep the overhead camera above the player, in whole steps. */
  follow(x: number, z: number): void {
    const t = this.cfg.step;
    x = Math.round(x / t) * t;
    z = Math.round(z / t) * t;
    this.cam.position.set(x, 2000, z);
    this.cam.lookAt(x, 0, z);
    this.cam.updateMatrixWorld();
  }

  /** After the tiles update: take a new height image when one is due. */
  update(renderer: THREE.WebGLRenderer, now: number, world: WorldMap): void {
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

  /** Height image → ground: drop roofs and crowns, plane bumps, fill holes, smooth; keep what is better. */
  private build(cx: number, cz: number, world: WorldMap): void {
    const { size, texels: n } = this.cfg;
    const px = this.pixels;
    const off = this.offGround(cx, cz, world);
    const h = new Float32Array(n * n);
    const e = new Float32Array(n * n);
    const top = new Float32Array(n * n);
    const known = new Uint8Array(n * n);
    let count = 0;
    for (let k = 0; k < n * n; k++) {
      h[k] = px[k * 4]!;
      e[k] = px[k * 4 + 2]!;
      const seen = px[k * 4 + 1]! > 0.5;
      top[k] = seen ? h[k]! : NaN;
      if (seen && off[k * 4 + 3] === 0) {
        known[k] = 1;
        count++;
      }
    }
    if (count < n * n * 0.05) return; // the tiles have not come in yet
    planeBumps(h, known, n, this.cfg.bump);
    fillHoles(h, known, n);
    fillHoles(e, known, n);
    const local = this.onMap ? h.slice() : null;
    smooth(h, n, this.cfg.smooth);
    // near the image's edge there is less round a cell to go by: worth less than the same cell seen further in
    const edge = this.cfg.edge;
    // rows of the image run from the south edge; the grid's from north to south
    const gh = new Float32Array(n * n),
      ge = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const d = Math.min(i, j, n - 1 - i, n - 1 - j);
        const k = (n - 1 - j) * n + i;
        gh[k] = h[j * n + i]!;
        ge[k] = e[j * n + i]! + (d < edge ? (edge - d) * 100 : 0);
      }
    }
    const cell = size / n;
    const i0 = Math.round((cx - size / 2) / cell),
      j0 = Math.round((cz - size / 2) / cell);
    this.grid.merge(i0, j0, n, gh, ge);
    if (this.grid.fallback === 0) this.grid.fallback = this.grid.heightAt(cx, cz);
    if (local) this.onMap!({ cx, cz, n, cell, i0, j0, ground: local, top, err: ge }, world);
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
