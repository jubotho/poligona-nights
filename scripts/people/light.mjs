/**
 * Real people, the light mesh: a body's glb again with a part of its triangles, for a
 * phone's crowd (`REAL_PEOPLE.light`). Made from the body's own built glb, so it needs no
 * source: the same skeleton, the same atlas, the same points (none is moved, the ones no
 * triangle uses any more are left out).
 *
 * The triangles go where they are missed least: a collapse is weighed by how far the
 * surface moves, and by how much it would smear the normal, the place on the atlas and
 * which bones carry the point (so an elbow keeps its ring of points and bends as it did).
 *
 *   node scripts/people/light.mjs [--only <body>,<body>]
 *
 * makes the light file of every body `src/data/peopleModels.json` names (or of those
 * listed), from `public/people/<body>.<hash>.glb`, and writes what it made back there.
 * `npm run build-people` does the same for each body it builds. How much is kept:
 * `light` in scripts/people/people.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { MeshoptSimplifier } from 'meshoptimizer';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'public/people');
const MODELS = path.join(ROOT, 'src/data/peopleModels.json');

const ARRAYS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
/** What a collapse costs for smearing a unit of: the normal (3), the place on the atlas (2), a bone's share of the point. */
const WEIGH = { normal: 0.5, uv: 1, bone: 0.6 };
const UNUSED = 0xffffffff;

/** A glb file apart: its JSON and its one binary chunk. */
function open(glb) {
  if (glb.readUInt32LE(0) !== 0x46546c67) throw new Error('not a glb');
  const jsonLength = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + jsonLength).toString('utf8'));
  const at = 20 + jsonLength + 8;
  return { json, bin: glb.subarray(at, at + glb.readUInt32LE(at - 8)) };
}

/** A glb file of this JSON and these pieces of binary (each already at the place its view names). */
function close(json, parts, length) {
  let text = Buffer.from(JSON.stringify(json), 'utf8');
  if (text.length % 4) text = Buffer.concat([text, Buffer.alloc(4 - (text.length % 4), 0x20)]);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + text.length + length, 8);
  head.writeUInt32LE(text.length, 12);
  head.writeUInt32LE(0x4e4f534a, 16);
  const chunk = Buffer.alloc(8);
  chunk.writeUInt32LE(length, 0);
  chunk.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, text, chunk, ...parts]);
}

/**
 * The body in `glb` (one skinned mesh of one primitive, as build.mjs writes it) with about
 * `ratio` of its triangles, or as many as it takes to stay within `error` of its surface
 * (a part of its size). The same file for the same input, every time.
 */
export async function lighten(glb, { ratio, error }) {
  await MeshoptSimplifier.ready;
  const { json, bin } = open(glb);
  if (json.meshes?.length !== 1 || json.meshes[0].primitives.length !== 1 || json.skins?.length !== 1) throw new Error('a body is one skinned mesh of one primitive');
  const prim = json.meshes[0].primitives[0];
  const names = ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'];
  for (const n of names) if (prim.attributes[n] === undefined) throw new Error(`a body has ${n}`);
  if (Object.keys(prim.attributes).length !== names.length) throw new Error(`a body has only ${names.join(', ')}`);
  const read = (i) => {
    const a = json.accessors[i],
      view = json.bufferViews[a.bufferView],
      Arr = ARRAYS[a.componentType],
      n = a.count * SIZES[a.type];
    if (view.byteStride && view.byteStride !== SIZES[a.type] * Arr.BYTES_PER_ELEMENT) throw new Error('interleaved views are not read');
    const at = bin.byteOffset + (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
    return new Arr(bin.buffer.slice(at, at + n * Arr.BYTES_PER_ELEMENT));
  };
  const A = prim.attributes;
  const pos = read(A.POSITION),
    nor = read(A.NORMAL),
    uv = read(A.TEXCOORD_0),
    joints = read(A.JOINTS_0),
    weights = read(A.WEIGHTS_0);
  const index = Uint32Array.from(read(prim.indices));
  const count = pos.length / 3,
    bones = json.skins[0].joints.length;
  // what a collapse must not smear, a row a point
  const dims = 5 + bones;
  if (dims > 32) throw new Error(`${bones} bones: the simplifier weighs 32 numbers a point at most`);
  const kept = new Float32Array(count * dims);
  for (let i = 0; i < count; i++) {
    kept.set(nor.subarray(i * 3, i * 3 + 3), i * dims);
    kept.set(uv.subarray(i * 2, i * 2 + 2), i * dims + 3);
    for (let k = 0; k < 4; k++) kept[i * dims + 5 + joints[i * 4 + k]] += weights[i * 4 + k];
  }
  const weigh = [WEIGH.normal, WEIGH.normal, WEIGH.normal, WEIGH.uv, WEIGH.uv, ...Array(bones).fill(WEIGH.bone)];
  const target = Math.floor((index.length * ratio) / 3) * 3;
  const [fewer] = MeshoptSimplifier.simplifyWithAttributes(index, pos, 3, kept, dims, weigh, null, target, error, []);
  const [remap, points] = MeshoptSimplifier.compactMesh(fewer);
  const take = (a, size) => {
    const out = new a.constructor(points * size);
    for (let i = 0; i < count; i++) if (remap[i] !== UNUSED) for (let k = 0; k < size; k++) out[remap[i] * size + k] = a[i * size + k];
    return out;
  };
  const fresh = new Map([
    [A.POSITION, take(pos, 3)],
    [A.NORMAL, take(nor, 3)],
    [A.TEXCOORD_0, take(uv, 2)],
    [A.JOINTS_0, take(joints, 4)],
    [A.WEIGHTS_0, take(weights, 4)],
    [prim.indices, points <= 65535 ? Uint16Array.from(fewer) : fewer],
  ]);
  // the binary again: the mesh's views with what is left of them, every other view (the skeleton's) as it was
  const meshView = new Map([...fresh.keys()].map((accessor) => [json.accessors[accessor].bufferView, accessor]));
  if (meshView.size !== fresh.size) throw new Error("two of the mesh's accessors share a view");
  for (const [i, a] of json.accessors.entries()) if (!fresh.has(i) && meshView.has(a.bufferView)) throw new Error("something else reads the mesh's views");
  const parts = [];
  let length = 0;
  const pad = () => {
    const n = (4 - (length % 4)) % 4;
    if (n) parts.push(Buffer.alloc(n));
    length += n;
  };
  json.bufferViews.forEach((view, i) => {
    const accessor = meshView.get(i);
    const from = view.byteOffset ?? 0;
    const data = accessor === undefined ? bin.subarray(from, from + view.byteLength) : Buffer.from(fresh.get(accessor).buffer);
    pad();
    view.byteOffset = length;
    view.byteLength = data.length;
    parts.push(data);
    length += data.length;
    if (accessor === undefined) return;
    const a = json.accessors[accessor],
      array = fresh.get(accessor);
    delete a.byteOffset;
    a.count = array.length / SIZES[a.type];
    if (accessor === prim.indices) a.componentType = array instanceof Uint16Array ? 5123 : 5125;
    if (accessor !== A.POSITION) return;
    a.min = [Infinity, Infinity, Infinity];
    a.max = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < array.length; k++) {
      a.min[k % 3] = Math.min(a.min[k % 3], array[k]);
      a.max[k % 3] = Math.max(a.max[k % 3], array[k]);
    }
  });
  pad();
  json.buffers[0].byteLength = length;
  return { glb: close(json, parts, length), triangles: fewer.length / 3, vertices: points };
}

/**
 * The light file of body `id`, made from its glb `file` (a name in public/people) and
 * written beside it as `<id>.light.<hash>.glb`. What peopleModels.json says of it.
 */
export async function lightBody(id, file, conf) {
  const made = await lighten(fs.readFileSync(path.join(OUT, file)), conf);
  const name = `${id}.light.${createHash('sha1').update(made.glb).digest('hex').slice(0, 8)}.glb`;
  fs.writeFileSync(path.join(OUT, name), made.glb);
  return { triangles: made.triangles, vertices: made.vertices, bytes: made.glb.length, file: name };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const conf = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/people/people.json'), 'utf8')).light;
  const models = JSON.parse(fs.readFileSync(MODELS, 'utf8'));
  const at = process.argv.indexOf('--only');
  const only = at > 0 ? process.argv[at + 1].split(',') : null;
  for (const id of only ?? []) if (!models.bodies[id]) throw new Error(`no body called ${id}`);
  let whole = 0,
    light = 0;
  for (const [id, body] of Object.entries(models.bodies)) {
    if (only && !only.includes(id)) continue;
    const before = body.light?.file;
    body.light = await lightBody(id, body.files.glb, conf);
    if (before && before !== body.light.file) fs.rmSync(path.join(OUT, before), { force: true });
    whole += body.bytes.glb;
    light += body.light.bytes;
    console.log(id, `${body.triangles} -> ${body.light.triangles} triangles, ${body.bytes.glb} -> ${body.light.bytes} bytes`);
  }
  fs.writeFileSync(MODELS, JSON.stringify(models, null, 1) + '\n');
  console.log(`light meshes: ${(light / 1e6).toFixed(1)} MB where the whole ones are ${(whole / 1e6).toFixed(1)} MB; wrote public/people/ and src/data/peopleModels.json`);
}
