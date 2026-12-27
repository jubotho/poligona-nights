// A body's light mesh (scripts/people/light.mjs): the same body with half its triangles,
// worn by a phone's crowd. Held here: what the script makes, and that the files the game
// loads are what it makes now.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PEOPLE_MODELS } from '../src/data/people';
import type { BodyId } from '../src/data/people';
// @ts-expect-error a plain script of the people's build
import { lighten } from '../scripts/people/light.mjs';

const conf = JSON.parse(readFileSync(new URL('../scripts/people/people.json', import.meta.url), 'utf8')).light as { ratio: number; error: number };
const served = (name: string): Buffer => readFileSync(new URL(`../public/people/${name}`, import.meta.url));

interface Accessor {
  bufferView: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: 'SCALAR' | 'VEC2' | 'VEC3' | 'VEC4' | 'MAT4';
  min?: number[];
  max?: number[];
}
interface Gltf {
  accessors: Accessor[];
  bufferViews: { byteOffset?: number; byteLength: number }[];
  meshes: { primitives: { attributes: Record<string, number>; indices: number }[] }[];
  skins: { joints: number[]; inverseBindMatrices: number }[];
  nodes: unknown[];
  materials: unknown[];
}
const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

/** A body's glb read: its JSON, and each array of its mesh as plain numbers. */
function read(glb: Buffer): { json: Gltf; of: (accessor: number) => number[]; index: number[]; points: number; at: (i: number) => string } {
  const length = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + length).toString('utf8')) as Gltf;
  const bin = glb.subarray(28 + length);
  expect(glb.readUInt32LE(8), 'the length the file says').toBe(glb.length);
  const of = (accessor: number): number[] => {
    const a = json.accessors[accessor]!,
      view = json.bufferViews[a.bufferView]!;
    const from = (view.byteOffset ?? 0) + (a.byteOffset ?? 0),
      n = a.count * SIZES[a.type];
    const out: number[] = [];
    for (let i = 0; i < n; i++) {
      if (a.componentType === 5126) out.push(bin.readFloatLE(from + i * 4));
      else if (a.componentType === 5123) out.push(bin.readUInt16LE(from + i * 2));
      else if (a.componentType === 5125) out.push(bin.readUInt32LE(from + i * 4));
      else throw new Error(`component type ${a.componentType}`);
    }
    return out;
  };
  const prim = json.meshes[0]!.primitives[0]!;
  const parts = ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'].map((name) => ({ size: SIZES[json.accessors[prim.attributes[name]!]!.type], array: of(prim.attributes[name]!) }));
  // a point with all that hangs on it, as one word
  const at = (i: number): string => parts.map((p) => p.array.slice(i * p.size, (i + 1) * p.size).join(',')).join('|');
  return { json, of, index: of(prim.indices), points: json.accessors[prim.attributes.POSITION!]!.count, at };
}

describe("a body's light mesh", () => {
  const ids: BodyId[] = ['male_adult_01', 'business_female_01'];

  it('is the same body with half its triangles: its skeleton as it was, every point one of the whole mesh with its bones, normal and place on the atlas', async () => {
    for (const id of ids) {
      const m = PEOPLE_MODELS.bodies[id];
      const whole = read(served(m.files.glb));
      const made = (await lighten(served(m.files.glb), conf)) as { glb: Buffer; triangles: number; vertices: number };
      const light = read(made.glb);
      expect(light.index.length / 3).toBe(made.triangles);
      expect(made.triangles).toBeLessThanOrEqual(Math.floor(m.triangles * conf.ratio));
      expect(made.triangles).toBeGreaterThan(m.triangles * conf.ratio * 0.95);
      expect(light.points).toBe(made.vertices);
      expect(light.points).toBeLessThan(whole.points * 0.7);
      // the skeleton, its bind pose and the material: untouched
      expect(light.json.nodes).toEqual(whole.json.nodes);
      expect(light.json.skins).toEqual(whole.json.skins);
      expect(light.json.materials).toEqual(whole.json.materials);
      expect(light.of(light.json.skins[0]!.inverseBindMatrices)).toEqual(whole.of(whole.json.skins[0]!.inverseBindMatrices));
      // every corner names a point there is, every point is used, and each is a point of the whole mesh as it was
      expect(Math.max(...light.index)).toBe(light.points - 1);
      expect(new Set(light.index).size).toBe(light.points);
      const known = new Set<string>();
      for (let i = 0; i < whole.points; i++) known.add(whole.at(i));
      for (let i = 0; i < light.points; i++) expect(known.has(light.at(i)), `point ${i} of ${id}`).toBe(true);
      // as tall and as wide as it was, to a centimetre and a half
      const box = (r: ReturnType<typeof read>): number[] => {
        const a = r.json.accessors[r.json.meshes[0]!.primitives[0]!.attributes.POSITION!]!;
        return [...a.min!, ...a.max!];
      };
      box(light).forEach((v, k) => expect(Math.abs(v - box(whole)[k]!)).toBeLessThan(1.5));
    }
  });

  it('is the file the game loads: the script makes it again byte for byte', async () => {
    for (const id of ids) {
      const m = PEOPLE_MODELS.bodies[id];
      const made = (await lighten(served(m.files.glb), conf)) as { glb: Buffer };
      expect(made.glb.equals(served(m.light.file)), `${m.light.file} is not what light.mjs makes of ${m.files.glb} now: node scripts/people/light.mjs`).toBe(true);
    }
  });

  it('is there for every body, with half its triangles and well under its bytes', () => {
    for (const [id, m] of Object.entries(PEOPLE_MODELS.bodies)) {
      expect(m.light.triangles / m.triangles, id).toBeGreaterThan(conf.ratio * 0.95);
      expect(m.light.triangles / m.triangles, id).toBeLessThanOrEqual(conf.ratio);
      expect(m.light.bytes, id).toBe(served(m.light.file).length);
      expect(m.light.bytes / m.bytes.glb, id).toBeLessThan(0.65);
    }
  });
});
