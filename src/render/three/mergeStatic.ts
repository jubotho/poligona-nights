import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Materials that differ only in colour, marked with `userData.family` (chrome, satin
 * trim, glass: carLook.ts), merge as one: each part's colour goes into the merged
 * geometry and the family's one material (white, vertex colours) draws them all.
 */
const families = new Map<string, THREE.Material>();
function familyMaterial(name: string, like: THREE.Material): THREE.Material {
  let m = families.get(name);
  if (!m) {
    m = like.clone();
    (m as THREE.MeshStandardMaterial).color?.setRGB(1, 1, 1);
    m.vertexColors = true;
    families.set(name, m);
  }
  return m;
}

/** The triangles of a merged geometry that were one named part: its name, the first triangle, how many. */
export interface Tagged {
  part: string;
  start: number;
  count: number;
}

/**
 * Merges the static meshes directly under `group` into one mesh per material, or per
 * family of materials (and draw order / shadow casting), so a model built from dozens
 * of parts costs a handful of draw calls. Meshes in `keep` (anything animated or whose material is
 * swapped later: lamps, wheels, beacons), parts drawn in batches (Batches.ts) and
 * non-mesh children stay as they are. A mesh named as a part (`userData.part`) is merged
 * like any other, and the merged geometry remembers which of its triangles it was
 * (`userData.tagged`), so the part can be taken out again.
 * The merged geometry belongs to this model alone: free it with `disposeMerged`.
 */
export function mergeStatic(group: THREE.Object3D, keep: ReadonlySet<THREE.Object3D>): void {
  const buckets = new Map<string, THREE.Mesh[]>();
  for (const child of group.children) {
    const m = child as THREE.Mesh;
    if (!m.isMesh || keep.has(m) || m.userData.batch || Array.isArray(m.material) || m.children.length > 0) continue;
    const family = m.material.userData.family as string | undefined;
    const k = `${family ? `family:${family}` : m.material.uuid}|${m.renderOrder}|${m.castShadow}|${m.receiveShadow}`;
    let list = buckets.get(k);
    if (!list) buckets.set(k, (list = []));
    list.push(m);
  }
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    const first = list[0]!;
    const family = (first.material as THREE.Material).userData.family as string | undefined;
    const geos: THREE.BufferGeometry[] = [];
    const tagged: Tagged[] = [];
    let at = 0;
    for (const m of list) {
      m.updateMatrix();
      const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix);
      if (family) {
        // the part's colour (linear, as vertex colours are read), on every vertex
        const c = (m.material as THREE.MeshStandardMaterial).color;
        const n = g.getAttribute('position').count;
        const rgb = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) rgb.set([c.r, c.g, c.b], i * 3);
        g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
      }
      const count = g.getAttribute('position').count / 3;
      if (typeof m.userData.part === 'string') tagged.push({ part: m.userData.part, start: at, count });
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
    const mesh = new THREE.Mesh(merged, family ? familyMaterial(family, first.material as THREE.Material) : first.material);
    mesh.castShadow = first.castShadow;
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
