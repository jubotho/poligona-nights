import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Merges the static meshes directly under `group` into one mesh per material (and
 * draw order / shadow casting), so a model built from dozens of parts costs a
 * handful of draw calls. Meshes in `keep` (anything animated or whose material is
 * swapped later: lamps, wheels, beacons) and non-mesh children stay as they are.
 * The merged geometry belongs to this model alone: free it with `disposeMerged`.
 */
export function mergeStatic(group: THREE.Object3D, keep: ReadonlySet<THREE.Object3D>): void {
  const buckets = new Map<string, THREE.Mesh[]>();
  for (const child of group.children) {
    const m = child as THREE.Mesh;
    if (!m.isMesh || keep.has(m) || Array.isArray(m.material) || m.children.length > 0) continue;
    const k = `${m.material.uuid}|${m.renderOrder}|${m.castShadow}|${m.receiveShadow}`;
    let list = buckets.get(k);
    if (!list) buckets.set(k, (list = []));
    list.push(m);
  }
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    const geos: THREE.BufferGeometry[] = [];
    for (const m of list) {
      m.updateMatrix();
      const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix);
      geos.push(g);
    }
    // only the attributes every part has can be merged
    const names = Object.keys(geos[0]!.attributes).filter((n) => geos.every((g) => g.getAttribute(n)));
    for (const g of geos) for (const n of Object.keys(g.attributes)) if (!names.includes(n)) g.deleteAttribute(n);
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    const first = list[0]!;
    merged.userData.merged = true;
    const mesh = new THREE.Mesh(merged, first.material);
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
