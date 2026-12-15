import * as THREE from 'three';
import { M } from '../../core/math';
import { facingDir, roomBox, worldToRoom } from '../../world/RoomPlacement';
import type { Room } from '../../world/RoomPlacement';
import { box, mat } from './parts';
import { INTERIOR_PROPS } from './roomProps';
import { S, makeCanvas } from './util';
import type { Ground } from './util';

/** The door is this wide and high (metres). */
const DOOR_W = 1.0,
  DOOR_H = 2.1;
/** A shop window's sill and head (metres). */
const SILL = 0.5,
  HEAD = 2.3;

/** A simple seeded random, so a room's shelves hold the same goods every time. */
function seeded(seed: number): () => number {
  let s = seed % 2147483647 || 7;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/**
 * Turns a group into the room's frame: its local x runs along the front wall, its
 * local -z goes into the room (a proper rotation; room z = -local z), and it stands
 * on `floor` at the door.
 */
function frame(o: THREE.Object3D, r: Room, floor: number): void {
  o.position.set(r.x * S, floor, r.y * S);
  o.rotation.set(0, Math.atan2(-r.ix, -r.iy), 0);
}

/** The heading (about y) that turns a model whose front looks along +z to look along room direction (dx, dz). */
const yawOf = (dx: number, dz: number): number => Math.atan2(dx, -dz);

function buildRoom(r: Room): THREE.Group {
  const def = r.def;
  const o = new THREE.Group();
  const b = roomBox(def);
  const { w, d, h } = def.room;
  const cx = (b.x0 + b.x1) / 2;
  const walls = mat(def.look.walls),
    skirt = mat(def.look.skirting);

  // tiled floor
  const cv = makeCanvas(128, 128);
  const c = cv.getContext('2d')!;
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      c.fillStyle = (i + j) % 2 ? def.look.floor : def.look.floor2;
      c.fillRect(i * 32, j * 32, 32, 32);
    }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(w / 1.2, d / 1.2);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: tex }));
  floor.position.set(cx, 0.002, -d / 2);
  o.add(floor);

  // ceiling, back and side walls, a darker band at the foot of the walls
  box(o, mat(def.look.ceiling), w + 0.2, 0.08, d + 0.2, cx, h + 0.04, -d / 2);
  box(o, walls, w + 0.2, h, 0.1, cx, h / 2, -d - 0.05);
  box(o, walls, 0.1, h, d, b.x0 - 0.05, h / 2, -d / 2);
  box(o, walls, 0.1, h, d, b.x1 + 0.05, h / 2, -d / 2);
  box(o, skirt, w, 0.12, 0.02, cx, 0.06, -d + 0.01);
  box(o, skirt, 0.02, 0.12, d, b.x0 + 0.01, 0.06, -d / 2);
  box(o, skirt, 0.02, 0.12, d, b.x1 - 0.01, 0.06, -d / 2);

  // the front wall, cut by the door and the window; daylight beyond both
  const gaps = [{ x0: -DOOR_W / 2, x1: DOOR_W / 2, lo: 0, hi: DOOR_H }];
  if (def.window) gaps.push({ x0: def.window.x0, x1: def.window.x1, lo: SILL, hi: HEAD });
  gaps.sort((a, b2) => a.x0 - b2.x0);
  let x = b.x0;
  const piece = (x0: number, x1: number, y0: number, y1: number): void => {
    if (x1 - x0 > 0.001 && y1 - y0 > 0.001) box(o, walls, x1 - x0, y1 - y0, 0.12, (x0 + x1) / 2, (y0 + y1) / 2, 0.06);
  };
  for (const gp of gaps) {
    piece(x, gp.x0, 0, h);
    piece(gp.x0, gp.x1, 0, gp.lo);
    piece(gp.x0, gp.x1, gp.hi, h);
    x = gp.x1;
  }
  piece(x, b.x1, 0, h);
  const day = new THREE.MeshBasicMaterial({ color: '#fff4dc' });
  box(o, day, DOOR_W, DOOR_H, 0.02, 0, DOOR_H / 2, 0.45);
  if (def.window) box(o, new THREE.MeshBasicMaterial({ color: '#dce9f5' }), def.window.x1 - def.window.x0, HEAD - SILL, 0.02, (def.window.x0 + def.window.x1) / 2, (SILL + HEAD) / 2, 0.1);
  // the door frame and the door standing open against the wall
  const red = mat(def.look.door);
  box(o, red, DOOR_W + 0.1, 0.08, 0.16, 0, DOOR_H + 0.04, 0.04);
  const leaf = new THREE.Group();
  leaf.position.set(-DOOR_W / 2, 0, 0);
  leaf.rotation.y = 1.25;
  box(leaf, mat('#c98a4b'), DOOR_W - 0.04, DOOR_H - 0.04, 0.05, DOOR_W / 2, DOOR_H / 2, 0);
  box(leaf, new THREE.MeshBasicMaterial({ color: '#cfe3f0' }), 0.6, 0.9, 0.055, DOOR_W / 2, 1.4, 0);
  o.add(leaf);

  // strip lights
  const tube = mat('#fffdf4', 2);
  for (let lx = b.x0 + 1.5; lx < b.x1 - 0.5; lx += 2.4) for (let lz = 1.4; lz < d - 0.5; lz += 2.1) box(o, tube, 1.2, 0.04, 0.14, lx, h - 0.03, -lz);

  def.props.forEach((p, i) => {
    const prop = INTERIOR_PROPS[p.kind](p, seeded(i * 7919 + 17));
    const dir = facingDir(p.face);
    prop.rotation.y = yawOf(dir.x, dir.y);
    prop.position.set(p.x, p.y ?? 0, -p.z);
    o.add(prop);
  });
  return o;
}

/** The plate over the door, seen from the street. */
function buildDoorSign(r: Room): THREE.Group {
  const o = new THREE.Group();
  const cv = makeCanvas(512, 128);
  const c = cv.getContext('2d')!;
  c.fillStyle = '#b8231b';
  c.fillRect(0, 0, 512, 128);
  c.fillStyle = '#ffffff';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = 'bold 64px sans-serif';
  c.fillText(r.def.label, 256, 68);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.4), new THREE.MeshBasicMaterial({ map: t }));
  plate.position.set(0, 2.55, 0.16);
  o.add(plate);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.5, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#ffc233', transparent: true, opacity: 0.8, depthWrite: false }),
  );
  ring.position.set(0, 0.06, 0.9);
  o.add(ring);
  return o;
}

/**
 * The rooms of data/interiors.ts in 3D: the one the player is in, drawn instead of
 * the street (its walls hide everything else), and a plate over every door from
 * outside. A room is lit by the scene's own lights (Scene3D turns them to shop light
 * inside): no lights of its own, which would cost every material in the street too.
 */
export class Rooms3D {
  readonly group = new THREE.Group();
  private rooms = new Map<string, THREE.Group>();
  private signs = new Map<string, THREE.Group>();

  /** `floor`: the height the room the player is in stands at; `street`: the ground outside. */
  sync(rooms: readonly Room[], here: Room | null, floor: number, street: Ground, time: number): void {
    for (const r of rooms) {
      let sign = this.signs.get(r.def.id);
      if (!sign) {
        this.signs.set(r.def.id, (sign = buildDoorSign(r)));
        this.group.add(sign);
      }
      sign.visible = !here;
      if (!here) {
        frame(sign, r, street(r.outside.x * S, r.outside.y * S));
        (sign.children[1] as THREE.Mesh).scale.setScalar(1 + 0.15 * Math.sin(time * 4));
      }
    }
    for (const [id, g] of this.rooms) g.visible = here?.def.id === id;
    if (!here) return;
    let room = this.rooms.get(here.def.id);
    if (!room) {
      this.rooms.set(here.def.id, (room = buildRoom(here)));
      this.group.add(room);
    }
    room.visible = true;
    frame(room, here, floor);
  }
}

/**
 * Keep the camera inside the room: pulled in along the line from the hero's head to
 * it until it is clear of the walls, floor and ceiling. Returns how far from the
 * head it ended up (metres).
 */
export function keepCameraIn(r: Room, floor: number, cam: THREE.Camera, headX: number, headY: number, headZ: number): number {
  const b = roomBox(r.def);
  const m = 0.22;
  const to = (x: number, z: number) => worldToRoom(r, x * M, z * M);
  const a = to(headX, headZ),
    e = to(cam.position.x, cam.position.z);
  const ay = headY - floor,
    ey = cam.position.y - floor;
  // the furthest point along head → camera still inside the box (slab clipping)
  let t = 1;
  const clip = (p0: number, p1: number, lo: number, hi: number): void => {
    const dp = p1 - p0;
    if (Math.abs(dp) < 1e-6) return;
    const tl = (lo - p0) / dp,
      th = (hi - p0) / dp;
    t = Math.min(t, Math.max(tl, th));
  };
  clip(a.x, e.x, b.x0 + m, b.x1 - m);
  clip(a.y, e.y, b.z0 + m, b.z1 - m);
  clip(ay, ey, 0.3, r.def.room.h - 0.15);
  t = Math.max(0, t);
  if (t < 1) cam.position.set(headX + (cam.position.x - headX) * t, headY + (cam.position.y - headY) * t, headZ + (cam.position.z - headZ) * t);
  return Math.hypot(cam.position.x - headX, cam.position.y - headY, cam.position.z - headZ);
}
