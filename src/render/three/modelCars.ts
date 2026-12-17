import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CAR_MODELS } from '../../data/carModels';
import type { CarModel } from '../../data/carModels';
import type { Vehicle } from '../../entities/Vehicle';
import { batchable } from './Batches';
import { contactShadow, paintMaterial } from './carLook';
import type { LampMaterials, VehicleView } from './vehicleModel';

/**
 * Ready-made glTF car bodies (`CAR_MODELS`), drawn for cars near the camera
 * (Actors3D; further away the car is drawn in code). A model is loaded once from our
 * own site, the first time a car of its id comes near; until it has come the car stays
 * drawn in code.
 *
 * Each model is flattened once into one mesh per material: its painted parts into one
 * mesh that is each car's own (its colour, burnt when wrecked); its lamps into meshes
 * whose material is switched when they light; everything else drawn with the same part
 * of every other car of that model (Batches.ts). A model costs one draw call per car
 * plus one per material, however many cars of it are in sight.
 *
 * `?models=off`: every car drawn in code. `?models=raw`: models drawn as they come, every
 * part its own draw call on every car (to measure what flattening saves).
 * `?variant=hi`: the heavier model of a car where there is one (`id@hi`).
 */
export type ModelMode = 'off' | 'flat' | 'raw';

let mode: ModelMode | null = null;
export function modelMode(): ModelMode {
  if (mode) return mode;
  const q = typeof location === 'undefined' ? 'off' : new URLSearchParams(location.search).get('models');
  return (mode = q === 'off' ? 'off' : q === 'raw' ? 'raw' : 'flat');
}

interface Template {
  root: THREE.Group;
  lamps: LampMaterials | null;
}

const templates = new Map<string, Template | 'loading' | 'failed'>();
/** What has been loaded, for measuring: triangles and textures. */
export const modelStats = { triangles: 0, textures: 0, loaded: 0 };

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

function specFor(id: string): CarModel | undefined {
  const variant = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('variant');
  return (variant ? CAR_MODELS[`${id}@${variant}`] : undefined) ?? CAR_MODELS[id];
}

/** This vehicle id has a ready-made model to draw near the camera. */
export function hasModel(id: string): boolean {
  return modelMode() !== 'off' && !!specFor(id);
}

/**
 * The car drawn from its model, or null while the model loads (asked for here the
 * first time) or if it failed: draw the car in code meanwhile.
 */
export function buildModelVehicle(v: Vehicle): VehicleView | null {
  const spec = specFor(v.def.id);
  if (!spec || modelMode() === 'off') return null;
  const t = templates.get(v.def.id);
  if (t === undefined) load(v.def.id, v.def.length, spec);
  if (typeof t !== 'object') return null;
  const group = new THREE.Group();
  const bodyMat = paintMaterial(v.color);
  const view: VehicleView = { group, bodyMat, steer: [], heads: [], tails: [], barRed: null, barBlue: null, wreck: false, color: v.color, lamps: t.lamps ?? undefined };
  const body = t.root.clone(); // geometry, materials and textures stay shared
  body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if (m.userData.paint) m.material = bodyMat;
    if (m.userData.lamp === 'head') view.heads.push(m);
    if (m.userData.lamp === 'tail') view.tails.push(m);
  });
  group.add(batchable(contactShadow(v.def.length, v.def.width), 'same'), body);
  return view;
}

function load(id: string, length: number, spec: CarModel): void {
  templates.set(id, 'loading');
  gltfLoader().load(
    spec.url,
    (gltf) => {
      const root = normalise(gltf.scene, length, spec);
      cheapGlass(root);
      const seen = new Set<THREE.Texture>();
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const g = m.geometry;
        modelStats.triangles += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
        for (const mat of Array.isArray(m.material) ? m.material : [m.material])
          for (const val of Object.values(mat)) if (val instanceof THREE.Texture) seen.add(val);
      });
      modelStats.textures += seen.size;
      modelStats.loaded++;
      templates.set(id, modelMode() === 'flat' ? flatten(root, spec) : markParts(root, spec));
    },
    undefined,
    (err) => {
      templates.set(id, 'failed');
      console.warn(`car model ${spec.url}:`, err);
    },
  );
}

/** Turned so its long side is x (nose at +x), scaled to the car's length, centred, wheels on y = 0. */
function normalise(scene: THREE.Object3D, length: number, spec: CarModel): THREE.Group {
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
  pivot.scale.setScalar(length / (box.max.x - box.min.x));
  pivot.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(pivot);
  const c = box.getCenter(new THREE.Vector3());
  pivot.position.set(-c.x, -box.min.y, -c.z);
  const root = new THREE.Group();
  root.add(pivot);
  root.updateMatrixWorld(true);
  return root;
}

type Part = 'paint' | 'head' | 'tail' | null;
function partOf(mat: THREE.Material, spec: CarModel): Part {
  const is = (re?: string): boolean => !!re && new RegExp(re, 'i').test(mat.name);
  return is(spec.paint) ? 'paint' : is(spec.tails) ? 'tail' : is(spec.heads) ? 'head' : null;
}

/** As it comes, its painted parts and lamps marked. */
function markParts(root: THREE.Group, spec: CarModel): Template {
  const found: { head?: THREE.Material; tail?: THREE.Material } = {};
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material)) return;
    const part = partOf(m.material, spec);
    if (part === 'paint') m.userData.paint = true;
    else if (part) {
      m.userData.lamp = part;
      found[part] ??= m.material;
    }
  });
  return { root, lamps: lampMaterials(found.head, found.tail) };
}

/** One mesh per material (all painted parts as one), in the model's own space. */
function flatten(root: THREE.Group, spec: CarModel): Template {
  const buckets = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[]; part: Part }>();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material)) return;
    const part = partOf(m.material, spec);
    const key = part ?? m.material.uuid;
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = { mat: m.material, geos: [], part }));
    const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
    g.morphAttributes = {};
    if (m.matrixWorld.determinant() < 0) flipWinding(g); // a mirrored part would face inward
    b.geos.push(g);
  });
  const out = new THREE.Group();
  const found: { head?: THREE.Material; tail?: THREE.Material } = {};
  for (const b of buckets.values()) {
    let geos = b.geos;
    if (geos.some((g) => !g.index) && geos.some((g) => g.index)) geos = geos.map((g) => (g.index ? g.toNonIndexed() : g));
    const names = Object.keys(geos[0]!.attributes).filter((n) => geos.every((g) => g.getAttribute(n)));
    for (const g of geos) for (const n of Object.keys(g.attributes)) if (!names.includes(n)) g.deleteAttribute(n);
    const merged = geos.length === 1 ? geos[0]! : mergeGeometries(geos, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, b.mat);
    if (b.part === 'paint') mesh.userData.paint = true;
    else {
      // lamps too: batched by the material they wear (lit or not), switched per car
      batchable(mesh, 'same');
      if (b.part) {
        mesh.userData.lamp = b.part;
        found[b.part] = b.mat;
      }
    }
    out.add(mesh);
  }
  return { root: out, lamps: lampMaterials(found.head, found.tail) };
}

/** The model's own lamp glass, unlit and lit: lit, it glows in its own colours (or warm white / red). */
function lampMaterials(head: THREE.Material | undefined, tail: THREE.Material | undefined): LampMaterials | null {
  if (!head && !tail) return null;
  const glow = (m: THREE.Material, color: string, strength: number): THREE.Material => {
    const c = m.clone() as THREE.MeshStandardMaterial;
    if (c.map) {
      c.emissive = new THREE.Color(1, 1, 1);
      c.emissiveMap = c.map;
    } else c.emissive = new THREE.Color(color);
    c.emissiveIntensity = strength;
    return c;
  };
  const h = head ?? tail!,
    t = tail ?? head!;
  return { headOff: h, headOn: glow(h, '#fff1c4', 2.4), tailOff: t, tailOn: glow(t, '#ff2a20', 1.1), tailBrake: glow(t, '#ff2a20', 3.2) };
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
