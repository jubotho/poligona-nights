/**
 * Real people: turns the rigged bodies and animations listed in
 * scripts/people/people.json into what the game loads from our own site:
 *   public/people/<body>.<hash>.glb          the skinned mesh and its skeleton, one material
 *   public/people/<body>.light.<hash>.glb    the same with half its triangles, for a phone's crowd (light.mjs)
 *   public/people/<body>.<size>.<hash>.webp  its textures packed into one atlas (computer, phone)
 *   public/people/<clip>.<hash>.glb          an animation, bones only
 *   src/data/peopleModels.json               what was measured: triangles, bones, sizes, speeds,
 *                                            and the name each file is served by
 *
 * A name carries the first 8 hex digits of its content's SHA-1, as the sounds' do: the name
 * changes with the file, so our server and the CDN tell a browser to keep it for good.
 *
 * Downloads a source only when it is not in scripts/.cache/people/raw yet (never in a
 * test, never at module load). `--offline` refuses to download at all; `--only a,b`
 * builds those bodies again and keeps the rest as they are.
 *
 *   node scripts/people/build.mjs [--offline] [--only <body>,<body>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lightBody } from './light.mjs';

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
/** `img` averaged into the square cell of `cell` pixels at (x0, y0) of an atlas `size` wide (any source size). */
function blit(atlas, size, img, x0, y0, cell) {
  const kx = img.w / cell,
    ky = img.h / cell;
  for (let y = 0; y < cell; y++) {
    const sy0 = Math.floor(y * ky),
      sy1 = Math.max(sy0 + 1, Math.floor((y + 1) * ky));
    for (let x = 0; x < cell; x++) {
      const sx0 = Math.floor(x * kx),
        sx1 = Math.max(sx0 + 1, Math.floor((x + 1) * kx));
      const s = [0, 0, 0, 0];
      for (let sy = sy0; sy < sy1; sy++)
        for (let sx = sx0; sx < sx1; sx++) {
          const i = (Math.min(sy, img.h - 1) * img.w + Math.min(sx, img.w - 1)) * 4;
          for (let c = 0; c < 4; c++) s[c] += img.px[i + c];
        }
      const n = (sy1 - sy0) * (sx1 - sx0);
      const o = ((y0 + y) * size + x0 + x) * 4;
      for (let c = 0; c < 4; c++) atlas[o + c] = Math.min(255, Math.round(s[c] / n));
    }
  }
}
/**
 * Where each texture of a body sits in its atlas, as { x, y, s } in fractions of the atlas
 * (from the top left): the body and the head a quarter each, the hair (the see-through
 * texture) a quarter, what it wears (a helmet, a mask, tools) a sixteenth each.
 */
function layout(names) {
  const rank = (n) => (/_body$/i.test(n) ? 0 : /_head$/i.test(n) ? 1 : SEE_THROUGH.test(n) ? 2 : 3);
  const order = [...names.keys()].sort((a, b) => rank(names[a]) - rank(names[b]));
  const big = [
    [0, 0],
    [0.5, 0],
    [0, 0.5],
  ];
  const small = [
    [0.5, 0.5],
    [0.75, 0.5],
    [0.5, 0.75],
    [0.75, 0.75],
  ];
  const cells = [];
  // the first three get a quarter; if one more is left over too, the last quarter as well
  const quarters = order.length <= 4 ? 4 : 3;
  order.forEach((i, k) => {
    if (k < quarters) cells[i] = k < 3 ? { x: big[k][0], y: big[k][1], s: 0.5 } : { x: 0.5, y: 0.5, s: 0.5 };
    else if (k - 3 < small.length) cells[i] = { x: small[k - 3][0], y: small[k - 3][1], s: 0.25 };
    else throw new Error(`more than ${3 + small.length} textures: ${names.join(', ')}`);
  });
  return cells;
}
/** A flat image of one colour, for a part that has no texture of its own. */
const flat = (color) => {
  const px = new Uint8Array(4 * 4 * 4);
  for (let i = 0; i < 16; i++) px.set([Math.round(color.r * 255), Math.round(color.g * 255), Math.round(color.b * 255), 255], i * 4);
  return { w: 4, h: 4, px };
};
/** What a body carries that is a weapon: left out (the game is peaceful). */
const WEAPON = /pistol|gun|rifle|knife|shotgun|weapon|baton/i;
/** Parts you see through in places (hair, lashes, glasses): they keep their alpha. */
const SEE_THROUGH = /opacity/i;
/** How many letters must change to turn `a` into `b`. */
function distance(a, b) {
  let row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
/** A texture whose name is the material's misspelt (m172_equpiment), told aloud so a wrong guess shows. */
function fuzzy(tex, n) {
  const rel = tex.find((r) => {
    const b = path.basename(r).toLowerCase();
    return b.endsWith('_color.tga') && b.length - 10 === n.length && distance(b.slice(0, -10), n) <= 2;
  });
  if (rel) console.warn(`${n}: taken to be ${path.basename(rel)}`);
  return rel;
}
/** The texture of a material: `<material>_color.tga` (or one of its colourings, `_color_blue.tga`) among the body's textures. */
const textureOf = (tex, name) => {
  const base = (rel) => path.basename(rel).toLowerCase();
  const n = name.toLowerCase();
  // a variant can be named in the material (f110_A_head) and in the file (f110_head_color_a)
  const v = /^(.+?)_([a-z])_(.+)$/.exec(n);
  return (
    tex.find((rel) => base(rel) === `${n}_color.tga`) ??
    tex.find((rel) => base(rel).startsWith(`${n}_color_`)) ??
    tex.find((rel) => base(rel) === `${n}_opacity_color.tga`) ??
    (v ? tex.find((rel) => base(rel) === `${v[1]}_${v[3]}_color_${v[2]}.tga`) : undefined) ??
    // a name misspelt in the model (m172_equpiment)
    fuzzy(tex, n)
  );
};

/** The geometry without the triangles of some of its groups. */
function dropGroups(g, drop) {
  const keep = g.groups.filter((grp) => !drop(grp));
  if (keep.length === g.groups.length) return g;
  const out = new THREE.BufferGeometry();
  const count = keep.reduce((n, grp) => n + grp.count, 0);
  for (const [k, attr] of Object.entries(g.attributes)) {
    const n = attr.itemSize,
      arr = new attr.array.constructor(count * n);
    let o = 0;
    for (const grp of keep) {
      arr.set(attr.array.subarray(grp.start * n, (grp.start + grp.count) * n), o * n);
      o += grp.count;
    }
    out.setAttribute(k, new THREE.BufferAttribute(arr, n, attr.normalized));
  }
  let o = 0;
  for (const grp of keep) {
    out.addGroup(o, grp.count, grp.materialIndex);
    o += grp.count;
  }
  return out;
}

/** Moves a file made in TMP into public/people as `<stem>.<hash>.<ext>`; its name there and its size. */
function serve(tmp, stem, ext) {
  const hash = createHash('sha1').update(fs.readFileSync(tmp)).digest('hex').slice(0, 8);
  const file = `${stem}.${hash}.${ext}`;
  const bytes = fs.statSync(tmp).size;
  fs.renameSync(tmp, path.join(OUT, file));
  return { file, bytes };
}

async function exportGlb(obj, animations, stem) {
  // the FBX's own bookkeeping (kept by the loader as userData) would become glTF extras
  obj.traverse((o) => (o.userData = {}));
  const glb = await new GLTFExporter().parseAsync(obj, { binary: true, animations, onlyVisible: false });
  const tmp = path.join(TMP, `${stem}.glb`);
  fs.writeFileSync(tmp, Buffer.from(glb));
  return serve(tmp, stem, 'glb');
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

  report.clips[id] = { duration: +clip.duration.toFixed(3), tracks: clip.tracks.length, rootY: +rootY.toFixed(3), speed: +speed.toFixed(2), bytes: 0, file: '' };
}

// ------------------------------------------------------------------ bodies
/** The nodes every body has: a clip animates only those (not the Biped's footsteps or helpers). */
let bodyNodes = null;
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1].split(',') : null;
for (const [id, def] of Object.entries(CONF.bodies)) {
  if (only && !only.includes(id)) continue;
  const root = parseFbx(await source(def.fbx));
  root.animations = [];
  // the children's skeleton is the same Biped under another name
  root.traverse((o) => (o.name = o.name.replace(/^Bip0\d/, 'Bip01')));
  const meshes = [];
  root.traverse((o) => {
    if (o.isSkinnedMesh) meshes.push(o);
  });
  if (meshes.length !== 1) console.warn(`${id}: ${meshes.length} skinned meshes, only the largest is kept`);
  const mesh = meshes.sort((a, b) => b.geometry.attributes.position.count - a.geometry.attributes.position.count)[0];
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  if (mesh.geometry.index) mesh.geometry = mesh.geometry.toNonIndexed();
  if (!mesh.geometry.groups.length) mesh.geometry.addGroup(0, mesh.geometry.attributes.position.count, 0);
  // what it carries that is a weapon goes
  const armed = mats.filter((m) => WEAPON.test(m.name)).map((m) => m.name);
  mesh.geometry = dropGroups(mesh.geometry, (grp) => WEAPON.test(mats[grp.materialIndex].name));
  let g = mesh.geometry;
  // one cell of the atlas for each material left, its UVs moved into it
  const used = [...new Set(g.groups.map((grp) => grp.materialIndex))];
  const cells = layout(used.map((mi) => mats[mi].name));
  const cellOf = new Map(used.map((mi, i) => [mi, cells[i]]));
  const uv = g.attributes.uv;
  const done = new Set();
  for (const grp of g.groups) {
    const { x, y, s } = cellOf.get(grp.materialIndex);
    let lo = Infinity,
      hi = -Infinity;
    for (let i = grp.start; i < grp.start + grp.count; i++) {
      if (done.has(i)) continue;
      done.add(i);
      const u = uv.getX(i),
        v = uv.getY(i);
      lo = Math.min(lo, u, v);
      hi = Math.max(hi, u, v);
      // v counts up from the bottom, the cells down from the top
      uv.setXY(i, x + u * s, 1 - y - s + v * s);
    }
    if (lo < -0.01 || hi > 1.01) console.warn(`${id}: ${mats[grp.materialIndex].name} UVs ${lo.toFixed(3)}..${hi.toFixed(3)} leave their cell`);
  }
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
  const imgs = [];
  for (const mi of used) {
    const m = mats[mi];
    const rel = textureOf(def.tex, m.name);
    if (!rel) console.warn(`${id}: ${m.name} has no texture, drawn in its flat colour`);
    const img = rel ? readTga(await source(rel)) : flat(m.color ?? new THREE.Color(0.5, 0.5, 0.5));
    // only the see-through parts keep their alpha
    if (!SEE_THROUGH.test(m.name) && !SEE_THROUGH.test(rel ?? '')) for (let i = 3; i < img.px.length; i += 4) img.px[i] = 255;
    imgs.push(img);
  }
  const sizes = {},
    atlases = {};
  for (const [kind, size] of Object.entries({ computer: CONF.atlas.computer, phone: CONF.atlas.phone })) {
    // the cells left empty are opaque, so far-away mipmaps of their neighbours keep their edges
    const atlas = new Uint8Array(size * size * 4).fill(255);
    imgs.forEach((img, i) => {
      const { x, y, s } = cellOf.get(used[i]);
      blit(atlas, size, img, Math.round(x * size), Math.round(y * size), Math.round(s * size));
    });
    const tga = path.join(TMP, `${id}.${size}.tga`),
      png = path.join(TMP, `${id}.${size}.png`),
      webp = path.join(TMP, `${id}.${size}.webp`);
    writeTga(tga, size, size, atlas);
    execFileSync('sips', ['-s', 'format', 'png', tga, '--out', png], { stdio: 'ignore' });
    execFileSync('cwebp', ['-quiet', '-q', String(CONF.atlas.quality), '-alpha_q', '90', '-exact', png, '-o', webp]);
    fs.rmSync(tga);
    fs.rmSync(png);
    const served = serve(webp, `${id}.${size}`, 'webp');
    sizes[kind] = served.bytes;
    atlases[kind] = served.file;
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
  const glb = await exportGlb(root, [], id);
  report.bodies[id] = {
    set: def.set,
    group: def.group,
    triangles: g.index ? g.index.count / 3 : g.attributes.position.count / 3,
    vertices: g.attributes.position.count,
    bones: bones.length,
    height: +box.max.y.toFixed(3),
    hips: +hips.toFixed(3),
    facing: +facing.toFixed(3),
    bytes: { glb: glb.bytes, atlas: sizes },
    files: { glb: glb.file, atlas: atlases },
    ...(armed.length ? { weaponsLeftOut: armed } : {}),
    light: await lightBody(id, glb.file, CONF.light),
  };
  console.log(id, report.bodies[id]);
}

if (only && !bodyNodes) throw new Error(`no body called ${only.join(', ')}`);
// a clip keeps only the bones every body has: with --only, the clips built from all of them stay
for (const [id, { root, clip }] of only ? [] : Object.entries(parsed)) {
  clip.tracks = clip.tracks.filter((t) => bodyNodes.has(t.name.split('.')[0]));
  report.clips[id].tracks = clip.tracks.length;
  const glb = await exportGlb(root, [clip], id);
  report.clips[id].bytes = glb.bytes;
  report.clips[id].file = glb.file;
  console.log(id, report.clips[id]);
}

const modelsFile = path.join(ROOT, 'src/data/peopleModels.json');
if (only) {
  // a few bodies built again: the others stay as they were
  const before = JSON.parse(fs.readFileSync(modelsFile, 'utf8'));
  report.bodies = { ...before.bodies, ...report.bodies };
  report.clips = before.clips;
}
// what an earlier build wrote that no body or clip names now goes (a body no longer listed, an old hash)
const named = new Set([
  ...Object.values(report.bodies).flatMap((b) => [b.files.glb, b.light.file, ...Object.values(b.files.atlas)]),
  ...Object.values(report.clips).map((c) => c.file),
]);
for (const f of fs.readdirSync(OUT)) if (!named.has(f)) fs.rmSync(path.join(OUT, f));
fs.writeFileSync(modelsFile, JSON.stringify(report, null, 1) + '\n');
console.log('wrote public/people/ and src/data/peopleModels.json');
