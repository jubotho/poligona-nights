/**
 * Real people (the ?people=1 prototype): turns the rigged bodies and animations listed in
 * scripts/people/people.json into what the game loads from our own site:
 *   public/people/<body>.glb            the skinned mesh and its skeleton, one material
 *   public/people/<body>.<size>.webp    its textures packed into one atlas (computer, phone)
 *   public/people/<clip>.glb            an animation, bones only
 *   src/data/peopleModels.json          what was measured: triangles, bones, sizes, speeds
 *
 * Downloads a source only when it is not in scripts/.cache/people/raw yet (never in a
 * test, never at module load). `--offline` refuses to download at all.
 *
 *   node scripts/people/build.mjs [--offline]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const CONF = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/people/people.json'), 'utf8'));
const RAW = path.join(ROOT, 'scripts/.cache/people/raw');
const TMP = path.join(ROOT, 'scripts/.cache/people/tmp');
const OUT = path.join(ROOT, 'public/people');
const OFFLINE = process.argv.includes('--offline');
fs.mkdirSync(RAW, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

// ---- node has no DOM: textures are never decoded by three here, and the exporter reads blobs
THREE.TextureLoader.prototype.load = function (url) {
  const t = new THREE.Texture();
  t.name = url;
  return t;
};
globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((r) => {
      this.result = r;
      this.onloadend?.();
      this.onload?.({ target: this });
    });
  }
  readAsDataURL(blob) {
    blob.arrayBuffer().then((r) => {
      this.result = `data:${blob.type || 'application/octet-stream'};base64,${Buffer.from(r).toString('base64')}`;
      this.onloadend?.();
      this.onload?.({ target: this });
    });
  }
};
const quiet = console.warn;
console.warn = (...a) => {
  if (String(a[0]).includes('FBXLoader')) return;
  quiet(...a);
};

async function source(rel) {
  const file = path.join(RAW, path.basename(rel));
  if (fs.existsSync(file)) return file;
  if (OFFLINE) throw new Error(`missing ${file} (offline)`);
  const res = await fetch(CONF.base + rel);
  if (!res.ok) throw new Error(`${res.status} ${CONF.base + rel}`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  console.log('downloaded', path.basename(rel));
  return file;
}

function parseFbx(file) {
  const b = fs.readFileSync(file);
  return new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
}

// ---- TGA (uncompressed, 24 or 32 bit) in, RGBA top-down out
function readTga(file) {
  const b = fs.readFileSync(file);
  const idLen = b[0],
    type = b[2];
  if (type !== 2) throw new Error(`${file}: TGA type ${type} not supported`);
  const w = b.readUInt16LE(12),
    h = b.readUInt16LE(14),
    bpp = b[16] / 8,
    top = (b[17] & 0x20) !== 0;
  const px = new Uint8Array(w * h * 4);
  let o = 18 + idLen;
  for (let r = 0; r < h; r++) {
    const y = top ? r : h - 1 - r;
    for (let x = 0; x < w; x++, o += bpp) {
      const i = (y * w + x) * 4;
      px[i] = b[o + 2];
      px[i + 1] = b[o + 1];
      px[i + 2] = b[o];
      px[i + 3] = bpp === 4 ? b[o + 3] : 255;
    }
  }
  return { w, h, px };
}
function writeTga(file, w, h, px) {
  const b = Buffer.alloc(18 + w * h * 4);
  b[2] = 2;
  b.writeUInt16LE(w, 12);
  b.writeUInt16LE(h, 14);
  b[16] = 32;
  b[17] = 0x28; // top-down, 8 alpha bits
  for (let i = 0, o = 18; i < w * h; i++, o += 4) {
    b[o] = px[i * 4 + 2];
    b[o + 1] = px[i * 4 + 1];
    b[o + 2] = px[i * 4];
    b[o + 3] = px[i * 4 + 3];
  }
  fs.writeFileSync(file, b);
}
/** Box-filtered copy of `img` into the square tile at (tx, ty) of an atlas `size` wide. */
function blit(atlas, size, img, tx, ty) {
  const tile = size / 2,
    k = img.w / tile;
  if (img.w !== img.h || k < 1 || k !== Math.floor(k)) throw new Error(`a ${img.w}×${img.h} texture does not fit a ${tile} tile`);
  for (let y = 0; y < tile; y++)
    for (let x = 0; x < tile; x++) {
      const s = [0, 0, 0, 0];
      for (let dy = 0; dy < k; dy++)
        for (let dx = 0; dx < k; dx++) {
          const i = ((Math.floor(y * k) + dy) * img.w + Math.floor(x * k) + dx) * 4;
          for (let c = 0; c < 4; c++) s[c] += img.px[i + c];
        }
      const o = ((ty * tile + y) * size + tx * tile + x) * 4;
      for (let c = 0; c < 4; c++) atlas[o + c] = Math.min(255, Math.round(s[c] / (k * k)));
    }
}
/** Where each texture sits in the atlas (tile x, tile y from the top). */
const TILES = { body: [0, 0], head: [1, 0], opacity: [0, 1] };

async function exportGlb(obj, animations, file) {
  // the FBX's own bookkeeping (kept by the loader as userData) would become glTF extras
  obj.traverse((o) => (o.userData = {}));
  const glb = await new GLTFExporter().parseAsync(obj, { binary: true, animations, onlyVisible: false });
  fs.writeFileSync(file, Buffer.from(glb));
  return fs.statSync(file).size;
}

/** Finger and face bones: many, small, and too fine to see in the street. */
const FINE = /Finger|^Bip0\d_[LRM][A-Z]/;

/**
 * Bakes the fingers (in their relaxed pose from `pose`) and the face into the hand and
 * head: their vertices follow those bones from now on, and the skeleton keeps only the
 * ~23 bones a body moves with, so each person costs a third of the bone work.
 */
function bakeFine(mesh, pose) {
  const sk = mesh.skeleton,
    bones = sk.bones;
  const g = mesh.geometry,
    pos = g.attributes.position,
    nor = g.attributes.normal,
    si = g.attributes.skinIndex,
    sw = g.attributes.skinWeight;
  const fine = bones.map((b) => FINE.test(b.name));
  const touched = [];
  for (let i = 0; i < pos.count; i++) for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > 0 && fine[si.getComponent(i, k)]) touched.push(i), (k = 4);
  const at = (i, out, n) => {
    out.fromBufferAttribute(pos, i);
    if (n) out.addScaledVector(n.fromBufferAttribute(nor, i), 1);
    return mesh.applyBoneTransform(i, out);
  };
  // the bones hang beside the mesh, under the file's root: update from the top
  let top = mesh;
  while (top.parent) top = top.parent;
  top.updateMatrixWorld(true);
  sk.update();
  const before = touched.map((i) => [at(i, new THREE.Vector3()), at(i, new THREE.Vector3(), new THREE.Vector3())]);
  for (const { name, q } of pose) bones.find((b) => b.name === name)?.quaternion.fromArray(q);
  top.updateMatrixWorld(true);
  sk.update();
  const p = new THREE.Vector3(),
    n = new THREE.Vector3(),
    t = new THREE.Vector3();
  touched.forEach((i, j) => {
    const [p0, n0] = before[j];
    const p1 = at(i, new THREE.Vector3()),
      n1 = at(i, new THREE.Vector3(), t);
    p.fromBufferAttribute(pos, i).add(p1).sub(p0);
    pos.setXYZ(i, p.x, p.y, p.z);
    n.fromBufferAttribute(nor, i).add(n1.sub(p1)).sub(n0.sub(p0)).normalize();
    nor.setXYZ(i, n.x, n.y, n.z);
  });
  // the bones kept, and where each dropped one's weight goes (its nearest kept ancestor)
  const kept = [],
    index = new Map();
  bones.forEach((b, i) => {
    if (!fine[i]) index.set(b, kept.push(i) - 1);
  });
  const owner = bones.map((b) => {
    let o = b;
    while (o && !index.has(o)) o = o.parent;
    return index.get(o) ?? 0;
  });
  for (let i = 0; i < pos.count; i++) {
    const w = new Map();
    for (let k = 0; k < 4; k++) {
      const wt = sw.getComponent(i, k);
      if (wt > 0) w.set(owner[si.getComponent(i, k)], (w.get(owner[si.getComponent(i, k)]) ?? 0) + wt);
    }
    const e = [...w.entries()];
    for (let k = 0; k < 4; k++) {
      si.setComponent(i, k, e[k]?.[0] ?? 0);
      sw.setComponent(i, k, e[k]?.[1] ?? 0);
    }
  }
  mesh.bind(new THREE.Skeleton(kept.map((i) => bones[i]), kept.map((i) => sk.boneInverses[i])), mesh.bindMatrix);
  for (let i = 0; i < bones.length; i++) if (fine[i] && bones[i].parent && !fine[bones.indexOf(bones[i].parent)]) bones[i].parent.remove(bones[i]);
}

const roleOf = (name) => (/opacity/i.test(name) ? 'opacity' : /head/i.test(name) ? 'head' : 'body');

// ------------------------------------------------------------------ clips (parsed first: a body takes its fingers' pose from its idle)
const report = { bodies: {}, clips: {} };
const parsed = {};
const fingers = {};
for (const [id, rel] of Object.entries(CONF.clips)) {
  const root = parseFbx(await source(rel));
  root.traverse((o) => (o.name = o.name.replace(/^Bip0\d/, 'Bip01')));
  const extras = [];
  root.traverse((o) => {
    if (o.isLight || o.isCamera) extras.push(o);
  });
  root.traverse((o) => {
    if (FINE.test(o.name) && o.parent && !FINE.test(o.parent.name)) extras.push(o);
  });
  for (const o of extras) o.parent?.remove(o);
  const raw = root.animations[0];
  fingers[id] = raw.tracks.filter((t) => /Finger/.test(t.name) && t.name.endsWith('.quaternion')).map((t) => ({ name: t.name.split('.')[0].replace(/^Bip0\d/, 'Bip01'), q: Array.from(t.values.slice(0, 4)) }));
  const tracks = [];
  let rootY = 0,
    speed = 0;
  for (const t of raw.tracks) {
    const [node, prop] = t.name.split('.');
    t.name = `${node.replace(/^Bip0\d/, 'Bip01')}.${prop}`;
    if (prop === 'scale') continue;
    // fingers and the face are baked into the bodies (see bakeFine)
    if (FINE.test(node)) continue;
    // only the root moves; every other bone keeps its own length (so any body fits)
    if (prop === 'position' && !t.name.startsWith('Bip01.')) continue;
    if (prop === 'position') {
      const v = t.values,
        n = v.length / 3;
      let s = 0;
      for (let i = 1; i < v.length; i += 3) s += v[i];
      rootY = (s / n) * 0.01;
      // a walk or a run carries the body forward (+z): its speed, then the clip in place
      const dx = v[3 * n - 3] - v[0],
        dz = v[3 * n - 1] - v[2];
      speed = (Math.hypot(dx, dz) * 0.01) / raw.duration;
      for (let i = 0; i < n; i++) {
        const f = t.times[i] / raw.duration;
        v[i * 3] -= dx * f;
        v[i * 3 + 2] -= dz * f;
      }
    }
    tracks.push(t);
  }
  const clip = new THREE.AnimationClip(id, raw.duration, tracks).optimize();
  // a track that never changes is one key; a long clip (standing, talking) keeps every other key
  const thin = clip.duration > 3;
  for (const t of clip.tracks) {
    const n0 = t.getValueSize();
    if (thin && t.times.length > 4) {
      const keep = [...t.times.keys()].filter((i) => i % 2 === 0 || i === t.times.length - 1);
      t.times = Float32Array.from(keep, (i) => t.times[i]);
      const vals = new Float32Array(keep.length * n0);
      keep.forEach((i, j) => vals.set(t.values.subarray(i * n0, i * n0 + n0), j * n0));
      t.values = vals;
    }
    const n = t.getValueSize();
    let still = true;
    for (let i = n; i < t.values.length && still; i++) if (Math.abs(t.values[i] - t.values[i % n]) > 1e-5) still = false;
    if (still) {
      t.times = t.times.slice(0, 1);
      t.values = t.values.slice(0, n);
    }
  }
  root.animations = [];
  parsed[id] = { root, clip };

  report.clips[id] = { duration: +clip.duration.toFixed(3), tracks: clip.tracks.length, rootY: +rootY.toFixed(3), speed: +speed.toFixed(2), bytes: 0 };
}

// ------------------------------------------------------------------ bodies
/** The nodes every body has: a clip animates only those (not the Biped's footsteps or helpers). */
let bodyNodes = null;
for (const [id, def] of Object.entries(CONF.bodies)) {
  const root = parseFbx(await source(def.fbx));
  root.animations = [];
  // the children's skeleton is the same Biped under another name
  root.traverse((o) => (o.name = o.name.replace(/^Bip0\d/, 'Bip01')));
  let mesh = null;
  root.traverse((o) => {
    if (o.isSkinnedMesh) mesh = o;
  });
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  let g = mesh.geometry;
  // every part's UVs into its tile of the atlas
  const uv = g.attributes.uv;
  const range = {};
  for (const grp of g.groups) {
    const role = roleOf(mats[grp.materialIndex].name);
    const [tx, ty] = TILES[role];
    const r = (range[role] ??= [Infinity, -Infinity]);
    for (let i = grp.start; i < grp.start + grp.count; i++) {
      const u = uv.getX(i),
        v = uv.getY(i);
      r[0] = Math.min(r[0], u, v);
      r[1] = Math.max(r[1], u, v);
      uv.setXY(i, (u + tx) * 0.5, (v + 1 - ty) * 0.5);
    }
  }
  for (const [role, [lo, hi]] of Object.entries(range))
    if (lo < -0.001 || hi > 1.001) console.warn(`${id}: ${role} UVs ${lo.toFixed(3)}..${hi.toFixed(3)} leave their tile`);
  bakeFine(mesh, fingers[`${def.set}_idle`] ?? []);
  g = mesh.geometry;
  g.clearGroups();
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'skinIndex', 'skinWeight'].includes(k)) g.deleteAttribute(k);
  g = mergeVertices(g, 1e-4);
  mesh.geometry = g;
  mesh.material = new THREE.MeshStandardMaterial({ name: 'atlas', roughness: 0.85, metalness: 0 });
  // what is not the body or its skeleton stays behind
  const keep = new Set([mesh, ...mesh.skeleton.bones]);
  for (const b of mesh.skeleton.bones) for (let p = b.parent; p && p !== root; p = p.parent) keep.add(p);
  for (let p = mesh.parent; p && p !== root; p = p.parent) keep.add(p);
  const drop = [];
  root.traverse((o) => {
    if (o !== root && !keep.has(o) && !o.children.some((c) => keep.has(c))) drop.push(o);
  });
  for (const o of drop) o.parent?.remove(o);
  const names = new Set();
  root.traverse((o) => names.add(o.name));
  bodyNodes = bodyNodes ? new Set([...bodyNodes].filter((n) => names.has(n))) : names;

  // the atlas: computer and phone sizes
  const imgs = {};
  for (const [role, rel] of Object.entries(def.tex)) imgs[role] = readTga(await source(rel));
  const sizes = {};
  for (const [kind, size] of Object.entries({ computer: CONF.atlas.computer, phone: CONF.atlas.phone })) {
    // the unused tile is opaque, so far-away mipmaps of the head next to it keep their edges
    const atlas = new Uint8Array(size * size * 4).fill(255);
    for (const [role, img] of Object.entries(imgs)) {
      // only the see-through parts (hair, lashes) keep their alpha
      if (role !== 'opacity') for (let i = 3; i < img.px.length; i += 4) img.px[i] = 255;
      blit(atlas, size, img, ...TILES[role]);
    }
    const tga = path.join(TMP, `${id}.${size}.tga`),
      png = path.join(TMP, `${id}.${size}.png`),
      webp = path.join(OUT, `${id}.${size}.webp`);
    writeTga(tga, size, size, atlas);
    execFileSync('sips', ['-s', 'format', 'png', tga, '--out', png], { stdio: 'ignore' });
    execFileSync('cwebp', ['-quiet', '-q', String(CONF.atlas.quality), '-alpha_q', '90', '-exact', png, '-o', webp]);
    sizes[kind] = fs.statSync(webp).size;
  }

  root.scale.setScalar(0.01); // centimetres to metres
  root.updateMatrixWorld(true);
  const bones = mesh.skeleton.bones;
  const bone = (n) => bones.find((b) => b.name === n) ?? root.getObjectByName(n);
  const v = new THREE.Vector3(),
    w = new THREE.Vector3();
  const box = new THREE.Box3().setFromObject(mesh);
  // which way the body faces: from the heels to the toes of both feet, to the nearest quarter turn
  const toes = new THREE.Vector3();
  for (const side of ['L', 'R']) {
    bone(`Bip01_${side}_Foot`).getWorldPosition(v);
    bone(`Bip01_${side}_Toe0`).getWorldPosition(w);
    toes.add(w.sub(v));
  }
  const facing = Math.round(Math.atan2(toes.z, toes.x) / (Math.PI / 2)) * (Math.PI / 2);
  const hips = bone('Bip01').getWorldPosition(v).y;
  const glbSize = await exportGlb(root, [], path.join(OUT, `${id}.glb`));
  report.bodies[id] = {
    set: def.set,
    triangles: g.index ? g.index.count / 3 : g.attributes.position.count / 3,
    vertices: g.attributes.position.count,
    bones: bones.length,
    height: +box.max.y.toFixed(3),
    hips: +hips.toFixed(3),
    facing: +facing.toFixed(3),
    bytes: { glb: glbSize, atlas: sizes },
  };
  console.log(id, report.bodies[id]);
}

for (const [id, { root, clip }] of Object.entries(parsed)) {
  clip.tracks = clip.tracks.filter((t) => bodyNodes.has(t.name.split('.')[0]));
  report.clips[id].tracks = clip.tracks.length;
  report.clips[id].bytes = await exportGlb(root, [clip], path.join(OUT, `${id}.glb`));
  console.log(id, report.clips[id]);
}

fs.writeFileSync(path.join(ROOT, 'src/data/peopleModels.json'), JSON.stringify(report, null, 1) + '\n');
console.log('wrote public/people/ and src/data/peopleModels.json');
