import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CLOTHES } from '../src/data/clothes';
import { ITEM_BY_ID } from '../src/data/items';
import { PEOPLE_MODELS, REAL_PEOPLE } from '../src/data/people';
import { makeGarment, planOf, sewn, under } from '../src/render/three/clothes';

/** The hero's body as the game loads it: its mesh and bones, read from the file by hand (no browser here). */
function hero(): THREE.SkinnedMesh {
  const file = readFileSync(`public/people/${PEOPLE_MODELS.bodies[REAL_PEOPLE.hero].files.glb}`);
  const size = file.readUInt32LE(12);
  const g = JSON.parse(file.subarray(20, 20 + size).toString()) as {
    accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string }[];
    bufferViews: { byteOffset?: number; byteStride?: number }[];
    meshes: { primitives: { attributes: Record<string, number>; indices: number }[] }[];
    skins: { joints: number[]; inverseBindMatrices: number }[];
    nodes: { name: string }[];
  };
  const bin = file.subarray(28 + size);
  const read = (i: number): { data: number[]; each: number } => {
    const a = g.accessors[i]!,
      v = g.bufferViews[a.bufferView]!;
    const each = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type]!;
    const float = a.componentType === 5126,
      step = float ? 4 : 2;
    const data: number[] = [];
    for (let n = 0; n < a.count; n++)
      for (let k = 0; k < each; k++) {
        const at = (v.byteOffset ?? 0) + (a.byteOffset ?? 0) + n * (v.byteStride ?? each * step) + k * step;
        data.push(float ? bin.readFloatLE(at) : bin.readUInt16LE(at));
      }
    return { data, each };
  };
  const p = g.meshes[0]!.primitives[0]!;
  const geo = new THREE.BufferGeometry();
  for (const [from, to] of [['POSITION', 'position'], ['JOINTS_0', 'skinIndex'], ['WEIGHTS_0', 'skinWeight']] as const) {
    const { data, each } = read(p.attributes[from]!);
    geo.setAttribute(to, new THREE.BufferAttribute(to === 'skinIndex' ? new Uint16Array(data) : new Float32Array(data), each));
  }
  geo.setIndex(read(p.indices).data);
  const bones = g.skins[0]!.joints.map((j) => Object.assign(new THREE.Bone(), { name: g.nodes[j]!.name }));
  const inverse = read(g.skins[0]!.inverseBindMatrices).data;
  const mesh = new THREE.SkinnedMesh(geo);
  mesh.bind(new THREE.Skeleton(bones, bones.map((_, i) => new THREE.Matrix4().fromArray(inverse, i * 16))), new THREE.Matrix4());
  return mesh;
}

describe('clothes on a real body', () => {
  const skin = hero();
  const body = skin.geometry;

  it.each(CLOTHES)('$id is something a player can have and wear', (d) => {
    expect(ITEM_BY_ID.get(d.id)?.kind).toBe('wear');
    expect(d.colors).toContain(d.color);
  });

  it.each(CLOTHES)('$id fits the hero: whole, held by his bones, and hides what is under it', (d) => {
    const made = sewn(makeGarment(planOf(skin, body), d));
    const at = made.geometry.getAttribute('position'),
      w = made.geometry.getAttribute('skinWeight');
    body.computeBoundingBox();
    const room = body.boundingBox!.clone().expandByScalar(8);
    const p = new THREE.Vector3();
    for (let i = 0; i < at.count; i++) {
      expect(room.containsPoint(p.fromBufferAttribute(at, i))).toBe(true);
      expect(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i)).toBeCloseTo(1, 3);
    }
    const tris = made.geometry.getIndex()!.count / 3;
    expect(tris).toBeGreaterThan(500);
    expect(tris).toBeLessThan(12000);
    expect(under(body, [made]).getIndex()!.count).toBeLessThan(body.getIndex()!.count);
  });
});
