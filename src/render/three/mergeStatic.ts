import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { carSurface, surfaceOf, surfaceRow } from './carLook';

/** The triangles of a merged geometry that were one named part: its name, the first triangle, how many. */
export interface Tagged {
  part: string;
  start: number;
  count: number;
}

/** A run of triangles of a merged geometry: the first, and how many. */
export interface Run {
  start: number;
  count: number;
}

/**
 * Merges the static meshes directly under `group`, so a model built from dozens of parts
 * costs one draw call:
 * - every part whose material the one body material can stand in for (paint, glass,
 *   chrome, plastic, any flat colour: `surfaceOf` in carLook.ts) becomes one mesh, the
 *   body, drawn with `carSurface`: each part's colour, how it shines and how it glows go
 *   into its corners (`color`, `surface`, `glow`);
 * - what is left (see-through, with a picture on it) one mesh per material and draw order.
 * Meshes in `keep` (anything animated or whose material is swapped later: lamps, wheels,
 * beacons), parts drawn in batches (Batches.ts) and non-mesh children stay as they are. A
 * mesh named as a part (`userData.part`) is merged like any other, and the merged geometry
 * remembers which of its triangles it was (`userData.tagged`), so the part can be taken
 * out again; it remembers too the triangles a crash never cuts (`userData.uncut`: glass).
 * The merged geometry belongs to this model alone: free it with `disposeMerged`.
 */
export function mergeStatic(group: THREE.Object3D, keep: ReadonlySet<THREE.Object3D>): void {
  const buckets = new Map<string, THREE.Mesh[]>();
  for (const child of group.children) {
    const m = child as THREE.Mesh;
    if (!m.isMesh || keep.has(m) || m.userData.batch || Array.isArray(m.material) || m.children.length > 0) continue;
    const k = surfaceOf(m.material) ? `body|${m.renderOrder}` : `${m.material.uuid}|${m.renderOrder}|${m.castShadow}|${m.receiveShadow}`;
    let list = buckets.get(k);
    if (!list) buckets.set(k, (list = []));
    list.push(m);
  }
  for (const list of buckets.values()) {
    const first = list[0]!;
    const body = surfaceOf(first.material as THREE.Material) !== null;
    // a body is made of one part too: every body is drawn with the one material
    if (list.length < 2 && !body) continue;
    const geos: THREE.BufferGeometry[] = [];
    const tagged: Tagged[] = [];
    const uncut: Run[] = [];
    let at = 0;
    for (const m of list) {
      m.updateMatrix();
      const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix);
      const mat = m.material as THREE.MeshStandardMaterial;
      const n = g.getAttribute('position').count;
      if (body) {
        // the part's colour (linear, as vertex colours are read) and how it shines, on every corner
        const c = mat.color;
        const surface = surfaceOf(mat)!;
        const row = surfaceRow(surface);
        const rgb = new Float32Array(n * 3);
        const shine = new Float32Array(n * 4);
        for (let i = 0; i < n; i++) {
          rgb.set([c.r, c.g, c.b], i * 3);
          shine.set(row, i * 4);
        }
        g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
        g.setAttribute('surface', new THREE.BufferAttribute(shine, 4));
        g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(n).fill(surface.glow), 1));
        // no picture is drawn on a body: its corners need no place on one
        g.deleteAttribute('uv');
      }
      const count = n / 3;
      if (typeof m.userData.part === 'string') tagged.push({ part: m.userData.part, start: at, count });
      if (mat.userData.uncut) uncut.push({ start: at, count });
      at += count;
      geos.push(g);
    }
    // only the attributes every part has can be merged
    const names = Object.keys(geos[0]!.attributes).filter((n) => geos.every((g) => g.getAttribute(n)));
    for (const g of geos) for (const n of Object.keys(g.attributes)) if (!names.includes(n)) g.deleteAttribute(n);
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    merged.userData.merged = true;
    merged.userData.tagged = tagged;
    merged.userData.uncut = uncut;
    const mesh = new THREE.Mesh(merged, body ? carSurface() : first.material);
    mesh.castShadow = list.some((m) => m.castShadow);
    mesh.receiveShadow = first.receiveShadow;
    mesh.renderOrder = first.renderOrder;
    for (const m of list) group.remove(m);
    group.add(mesh);
  }
}

/** Frees the geometry `mergeStatic` made for a model (the parts it came from are shared). */
export function disposeMerged(group: THREE.Object3D): void {
  group.traverse((o) => {
    const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (g?.userData.merged) g.dispose();
  });
}
