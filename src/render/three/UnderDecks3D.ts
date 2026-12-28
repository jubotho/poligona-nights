import * as THREE from 'three';
import { M } from '../../core/math';
import { GOOGLE_3D } from '../../data/google3d';
import type { WorldMap } from '../../world/WorldMap';
import { CITY_CUT } from './cityCut';
import { DECK } from './deckImage';
import type { TerrainMap } from './TerrainMap';
import { NO_DECK, UNDER_PART, spanShape, spansOf, underImage } from './underDeck';
import type { Span } from './underDeck';
import type { Ground } from './util';

const CFG = GOOGLE_3D.under;

/** What each part of a span is painted (sRGB), lit by the hour like everything of ours. */
const PAINT: Record<number, THREE.Color> = {
  [UNDER_PART.soffit]: new THREE.Color('#8d8b86'),
  [UNDER_PART.ground]: new THREE.Color('#4d4c4a'),
  [UNDER_PART.wall]: new THREE.Color('#a19e97'),
  [UNDER_PART.pier]: new THREE.Color('#aaa7a0'),
};

/** Metres one tile of the concrete's pattern covers. */
const TILE = 6;

/**
 * Under the bridges round the player (underDeck.ts): the image that takes the space under
 * a deck out of Google's city, and our own underside, ground, abutments and piers there.
 * Made again only when the player has moved on a step, the map's cells have changed or
 * the terrain has measured something new; nothing at all while no bridge is near.
 */
export class UnderDecks3D {
  readonly group = new THREE.Group();
  private readonly data = new Float32Array(CFG.texels * CFG.texels * 2);
  private readonly image: THREE.DataTexture;
  private readonly material: THREE.MeshLambertMaterial;
  /** The bridges of the map, and the map's `rev` they were read at. */
  private spans: Span[] = [];
  private spansOf = -1;
  /** What the image and the shapes were last made for: the image's corner, the terrain's `rev`. */
  private x0 = NaN;
  private z0 = NaN;
  private terrainOf = -1;
  /** The shape of each span drawn. */
  private readonly meshes = new Map<Span, THREE.Mesh>();

  constructor() {
    this.image = new THREE.DataTexture(this.data, CFG.texels, CFG.texels, THREE.RGFormat, THREE.FloatType);
    this.image.minFilter = this.image.magFilter = THREE.NearestFilter;
    this.data.fill(NO_DECK);
    this.image.needsUpdate = true;
    CITY_CUT.uniforms.uUnder.value = this.image;
    this.material = new THREE.MeshLambertMaterial({ vertexColors: true, map: concrete(), side: THREE.DoubleSide });
    this.group.matrixAutoUpdate = false;
  }

  /** Per frame; (x, z) is the player, scene metres. Does nothing unless something it was made from has changed. */
  update(x: number, z: number, terrain: TerrainMap, world: WorldMap): void {
    const at = CITY_CUT.uniforms.uUnderAt.value;
    if (this.spansOf !== world.rev) {
      this.spans = spansOf(world.roads, DECK.out);
      this.spansOf = world.rev;
      this.terrainOf = -1;
    }
    if (!this.spans.length) {
      if (at.w || this.meshes.size) this.clear();
      return;
    }
    const x0 = Math.round(x / CFG.step) * CFG.step - CFG.size / 2,
      z0 = Math.round(z / CFG.step) * CFG.step - CFG.size / 2;
    if (x0 === this.x0 && z0 === this.z0 && terrain.rev === this.terrainOf) return;
    this.x0 = x0;
    this.z0 = z0;
    this.terrainOf = terrain.rev;
    const cx = x0 + CFG.size / 2,
      cz = z0 + CFG.size / 2;
    const near = this.spans.filter((s) => within(s, cx, cz, CFG.reach));
    if (!near.length) {
      this.clear();
      return;
    }
    const ground = (px: number, pz: number): number => terrain.heightAt(px, pz);
    const deck = (px: number, pz: number): number => terrain.deckAt(px, pz);
    const open = underImage(this.data, x0, z0, CFG, near, ground, deck, (px, pz) => world.isInsideBuilding(px * M, pz * M));
    this.image.needsUpdate = true;
    at.set(x0, z0, 1 / CFG.size, open ? 1 : 0);
    // no pier where a street or a path passes, nor through the road of another bridge below
    const clearOf =
      (own: Span) =>
      (px: number, pz: number): boolean =>
        world.roadClearance(px * M, pz * M, 30 * M, (r) => !r.bridge) > CFG.pierClear * M && !near.some((s) => s !== own && within(s, px, pz, 0));
    const keep = new Set(near);
    for (const [span, mesh] of this.meshes) {
      if (keep.has(span)) continue;
      this.drop(mesh);
      this.meshes.delete(span);
    }
    const inReach = (px: number, pz: number): boolean => Math.hypot(px - cx, pz - cz) <= CFG.reach;
    for (const span of near) this.shape(span, ground, deck, clearOf(span), inReach);
  }

  /** No bridge near: the city's shader reads no image, nothing of ours is drawn. */
  private clear(): void {
    CITY_CUT.uniforms.uUnderAt.value.w = 0;
    for (const mesh of this.meshes.values()) this.drop(mesh);
    this.meshes.clear();
  }

  private drop(mesh: THREE.Mesh): void {
    this.group.remove(mesh);
    mesh.geometry.dispose();
  }

  /** Makes, or makes again, what is drawn under one span. */
  private shape(span: Span, ground: Ground, deck: Ground, clear: (x: number, z: number) => boolean, near: (x: number, z: number) => boolean): void {
    const s = spanShape(span, CFG, ground, deck, clear, near);
    const old = this.meshes.get(span);
    if (old) {
      this.drop(old);
      this.meshes.delete(span);
    }
    if (!s.indices.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(s.positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(s.normals, 3));
    // the ground's are a spot of the pattern already; the rest are metres
    g.setAttribute('uv', new THREE.Float32BufferAttribute(s.uvs.map((v, i) => (s.parts[i >> 1] === UNDER_PART.ground ? v : v / TILE)), 2));
    const colors = new Float32Array(s.parts.length * 3);
    s.parts.forEach((part, i) => {
      const c = PAINT[part]!;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    });
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.setIndex(s.indices);
    const mesh = new THREE.Mesh(g, this.material);
    mesh.matrixAutoUpdate = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    this.group.add(mesh);
    this.meshes.set(span, mesh);
  }
}

/** Does any point of a span lie within `reach` metres of (x, z)? */
function within(s: Span, x: number, z: number, reach: number): boolean {
  for (let k = 0; k + 3 < s.line.length; k += 2) {
    const ax = s.line[k]!,
      az = s.line[k + 1]!,
      bx = s.line[k + 2]!,
      bz = s.line[k + 3]!;
    const len2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / len2));
    if (Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z) <= reach + s.half) return true;
  }
  return false;
}

/**
 * Cast concrete: grey with the marks of its boards and a little grain, drawn once. The
 * same grain every time (a pattern of the texel's place, no chance in it).
 */
function concrete(): THREE.Texture {
  const n = 64;
  const px = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      let h = Math.imul(i * 374761393 + j * 668265263, 1274126177);
      h ^= h >>> 15;
      const grain = ((h >>> 0) % 1000) / 1000;
      // a board's joint every 16 texels up, a pour's every 32 along
      const joint = j % 16 === 0 || i % 32 === 0 ? 0.82 : 1;
      const v = Math.round(255 * joint * (0.86 + grain * 0.14));
      px.set([v, v, v, 255], (j * n + i) * 4);
    }
  }
  const t = new THREE.DataTexture(px, n, n, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
