import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CAR_MODELS } from '../../data/carModels';
import type { CarModel } from '../../data/carModels';
import type { VehicleDef } from '../../data/vehicles';
import { batchable } from './Batches';

/**
 * PROTOTYPE — ready-made glTF car models in place of the code-drawn body (`CAR_MODELS`,
 * `?models=1`). A model is loaded once from our own site, the first time a car of its
 * id is drawn; until then the car is drawn in code, and is rebuilt once it has come.
 *
 * `?models=1`: every model is flattened once into one mesh per material, its painted
 * parts into one; the painted mesh is each car's own (its colour), every other part is
 * drawn with the same part of every other car of that model (Batches.ts), so a model
 * costs one draw call per car plus one per material however many are in sight.
 * `?models=raw`: the model as it comes, every part its own draw call on every car.
 */
export type ModelMode = 'off' | 'batched' | 'raw';

export function modelMode(): ModelMode {
  if (typeof location === 'undefined') return 'off';
  const q = new URLSearchParams(location.search).get('models');
  return q === '1' ? 'batched' : q === 'raw' ? 'raw' : 'off';
}

interface Template {
  root: THREE.Group;
}

const templates = new Map<string, Template | 'loading' | 'failed'>();
/** What has been loaded, for measuring: bytes over the wire, triangles, textures. */
export const modelStats = { bytes: 0, triangles: 0, textures: 0, loaded: 0, ms: 0 };

let loader: GLTFLoader | null = null;
function gltfLoader(): GLTFLoader {
  if (!loader) {
    loader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath('/draco/'); // our own copy of three's decoder (public/draco/)
    loader.setDRACOLoader(draco);
    loader.setMeshoptDecoder(MeshoptDecoder);
  }
  return loader;
}

/** `&variant=hi`: the heavier model of a car where there is one (`id@hi`). */
function specFor(id: string): CarModel | undefined {
  const variant = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('variant');
  return (variant ? CAR_MODELS[`${id}@${variant}`] : undefined) ?? CAR_MODELS[id];
}

/** This vehicle id has a ready-made model (it may still be loading). */
export function hasModel(id: string): boolean {
  return !!specFor(id);
}

/** A model is loaded for this vehicle id (and the view should be rebuilt with it). */
export function modelReady(id: string): boolean {
  return typeof templates.get(id) === 'object';
}

/**
 * The model body for a car of `def`, painted with `paint`; null while it loads (or if
 * there is none, or it failed): draw the car in code meanwhile.
 */
export function modelBody(def: VehicleDef, paint: THREE.Material, mode: ModelMode): THREE.Group | null {
  const spec = specFor(def.id);
  if (!spec || mode === 'off') return null;
  const t = templates.get(def.id);
  if (t === undefined) {
    load(def, spec, mode);
    return null;
  }
  if (t === 'loading' || t === 'failed') return null;
  const body = t.root.clone(); // geometry, materials and textures stay shared
  body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.userData.paint) m.material = paint;
  });
  return body;
}

function load(def: VehicleDef, spec: CarModel, mode: ModelMode): void {
  templates.set(def.id, 'loading');
  const t0 = performance.now();
  let bytes = 0;
  gltfLoader().load(
    spec.url,
    (gltf) => {
      const root = normalise(gltf.scene, def, spec);
      cheapGlass(root);
      templates.set(def.id, { root: mode === 'batched' ? flatten(root, spec) : markPaint(root, spec) });
      modelStats.bytes += bytes;
      modelStats.loaded++;
      modelStats.ms += performance.now() - t0;
      const seen = new Set<THREE.Texture>();
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const g = m.geometry;
        modelStats.triangles += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
        for (const mat of Array.isArray(m.material) ? m.material : [m.material])
          for (const v of Object.values(mat)) if (v instanceof THREE.Texture) seen.add(v);
      });
      modelStats.textures += seen.size;
    },
    (e) => (bytes = e.loaded),
    (err) => {
      templates.set(def.id, 'failed');
      console.warn(`car model ${spec.url}:`, err);
    },
  );
}

/** Turned so its long side is x (nose at +x), scaled to the car's length, centred, wheels on y = 0. */
function normalise(scene: THREE.Object3D, def: VehicleDef, spec: CarModel): THREE.Group {
  const skip = spec.skip ? new RegExp(spec.skip, 'i') : null;
  if (skip) {
    const gone: THREE.Object3D[] = [];
    scene.traverse((o) => {
      if (o !== scene && skip.test(o.name)) gone.push(o);
    });
    for (const o of gone) o.removeFromParent();
  }
  const pivot = new THREE.Group();
  pivot.add(scene);
  pivot.updateMatrixWorld(true);
  const size = new THREE.Box3().setFromObject(pivot).getSize(new THREE.Vector3());
  pivot.rotation.y = (size.z > size.x ? Math.PI / 2 : 0) + (spec.yaw ?? 0);
  pivot.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(pivot);
  const k = def.length / (box.max.x - box.min.x);
  pivot.scale.setScalar(k);
  pivot.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(pivot);
  const c = box.getCenter(new THREE.Vector3());
  pivot.position.set(-c.x, -box.min.y, -c.z);
  const root = new THREE.Group();
  root.add(pivot);
  root.updateMatrixWorld(true);
  return root;
}

function isPaint(mat: THREE.Material, spec: CarModel): boolean {
  return !!spec.paint && new RegExp(spec.paint, 'i').test(mat.name);
}

function markPaint(root: THREE.Group, spec: CarModel): THREE.Group {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && !Array.isArray(m.material) && isPaint(m.material, spec)) m.userData.paint = true;
  });
  return root;
}

/** One mesh per material (all painted parts as one), in the model's own space; all but the paint batchable. */
function flatten(root: THREE.Group, spec: CarModel): THREE.Group {
  const buckets = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[]; paint: boolean }>();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material)) return;
    const paint = isPaint(m.material, spec);
    const key = paint ? 'paint' : m.material.uuid;
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = { mat: m.material, geos: [], paint }));
    const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
    g.morphAttributes = {};
    if (m.matrixWorld.determinant() < 0) flipWinding(g); // a mirrored part would face inward
    b.geos.push(g);
  });
  const out = new THREE.Group();
  for (const b of buckets.values()) {
    let geos = b.geos;
    if (geos.some((g) => !g.index) && geos.some((g) => g.index)) geos = geos.map((g) => (g.index ? g.toNonIndexed() : g));
    const names = Object.keys(geos[0]!.attributes).filter((n) => geos.every((g) => g.getAttribute(n)));
    for (const g of geos) for (const n of Object.keys(g.attributes)) if (!names.includes(n)) g.deleteAttribute(n);
    const merged = geos.length === 1 ? geos[0]! : mergeGeometries(geos, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, b.mat);
    if (b.paint) mesh.userData.paint = true;
    else batchable(mesh, 'same');
    out.add(mesh);
  }
  return out;
}

function flipWinding(g: THREE.BufferGeometry): void {
  if (!g.index) {
    const n = g.getAttribute('position').count;
    const idx: number[] = [];
    for (let i = 0; i < n; i += 3) idx.push(i, i + 2, i + 1);
    g.setIndex(idx);
    return;
  }
  const a = g.index.array;
  for (let i = 0; i < a.length; i += 3) {
    const t = a[i + 1]!;
    a[i + 1] = a[i + 2]!;
    a[i + 2] = t;
  }
  g.index.needsUpdate = true;
}

/**
 * Glass that lets light through (KHR_materials_transmission) makes three.js draw the
 * whole scene a second time, into a texture, every frame: plain see-through glass instead.
 */
function cheapGlass(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      const p = mat as THREE.MeshPhysicalMaterial;
      if (p.transmission > 0) {
        p.transmission = 0;
        p.transparent = true;
        p.opacity = Math.min(p.opacity, 0.45);
        p.depthWrite = false;
      }
    }
  });
}
