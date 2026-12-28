import * as THREE from 'three';
import { M } from '../../core/math';
import { facingDir, roomBox, worldToRoom } from '../../world/RoomPlacement';
import { DOOR_OUT } from '../../world/RoomPlacement';
import type { Room } from '../../world/RoomPlacement';
import { PLACE_MARK } from '../../data/interiors';
import type { WindowDef } from '../../data/interiors';
import { BOX, box, mat } from './parts';
import { CITY_CUT } from './cityCut';
import { INTERIOR_PROPS } from './roomProps';
import { mergeStatic } from './mergeStatic';
import { S, makeCanvas } from './util';
import { logoOf, paintLogoPlate } from '../logos';
import type { ChainLogo } from '../../data/chains';
import type { Ground } from './util';

const NONE: ReadonlySet<THREE.Object3D> = new Set();

/** A branch of a chain has its entrance drawn this near the camera (m), and let go of a little further. */
const BRANCH_SEEN = 400;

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
  const tile = (def.look.tile ?? 0.3) * 4;
  tex.repeat.set(w / tile, d / tile);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: tex }));
  floor.position.set(cx, 0.002, -d / 2);
  o.add(floor);

  // ceiling, then the four walls cut by the door and the windows, daylight beyond the glass
  box(o, mat(def.look.ceiling), w + 0.2, 0.08, d + 0.2, cx, h + 0.04, -d / 2);
  const day = new THREE.MeshBasicMaterial({ color: '#fff4dc' }),
    sky = new THREE.MeshBasicMaterial({ color: '#dce9f5' }),
    frameMat = mat('#3a3d42');
  /** One wall from `a0` to `a1` along it; `place` turns (along, height, depth) into the room's local frame. */
  const wall = (a0: number, a1: number, place: (m: THREE.Mesh, along: number, y: number, out: number) => void, gaps: { from: number; to: number; lo: number; hi: number }[]): void => {
    const piece = (x0: number, x1: number, y0: number, y1: number): void => {
      if (x1 - x0 > 0.001 && y1 - y0 > 0.001) place(box(o, walls, x1 - x0, y1 - y0, 0.12, 0, 0, 0), (x0 + x1) / 2, (y0 + y1) / 2, 0.06);
    };
    let x = a0;
    for (const gp of [...gaps].sort((p, q) => p.from - q.from)) {
      piece(x, gp.from, 0, h);
      piece(gp.from, gp.to, 0, gp.lo);
      piece(gp.from, gp.to, gp.hi, h);
      x = gp.to;
      if (gp.lo === 0) continue; // the door: its own frame below
      // the view out, the mullions and the sill
      place(box(o, sky, gp.to - gp.from, gp.hi - gp.lo, 0.02, 0, 0, 0), (gp.from + gp.to) / 2, (gp.lo + gp.hi) / 2, 0.4);
      for (let m = gp.from; m <= gp.to + 1e-6; m += Math.max(0.6, (gp.to - gp.from) / Math.max(1, Math.round((gp.to - gp.from) / 1.6))))
        place(box(o, frameMat, 0.06, gp.hi - gp.lo, 0.08, 0, 0, 0), Math.min(m, gp.to - 0.03), (gp.lo + gp.hi) / 2, 0.02);
      place(box(o, frameMat, gp.to - gp.from, 0.06, 0.14, 0, 0, 0), (gp.from + gp.to) / 2, gp.lo, -0.01);
    }
    piece(x, a1, 0, h);
  };
  const gapsOn = (side: WindowDef['wall']) =>
    (def.windows ?? []).filter((wd) => wd.wall === side).map((wd) => ({ from: wd.from, to: wd.to, lo: wd.sill ?? SILL, hi: Math.min(h - 0.05, wd.head ?? HEAD) }));
  // local frame: x along the front wall, -z into the room; `out` is towards the outside of each wall
  wall(b.x0, b.x1, (m, a, y, out) => m.position.set(a, y, out), [{ from: -DOOR_W / 2, to: DOOR_W / 2, lo: 0, hi: DOOR_H }, ...gapsOn('front')]);
  wall(b.x0, b.x1, (m, a, y, out) => m.position.set(a, y, -d - out), gapsOn('back'));
  wall(0, d, (m, a, y, out) => {
    m.position.set(b.x0 - out, y, -a);
    m.rotation.y = Math.PI / 2;
  }, gapsOn('left'));
  wall(0, d, (m, a, y, out) => {
    m.position.set(b.x1 + out, y, -a);
    m.rotation.y = Math.PI / 2;
  }, gapsOn('right'));
  box(o, skirt, w, 0.12, 0.02, cx, 0.06, -d + 0.01);
  box(o, skirt, 0.02, 0.12, d, b.x0 + 0.01, 0.06, -d / 2);
  box(o, skirt, 0.02, 0.12, d, b.x1 - 0.01, 0.06, -d / 2);
  box(o, day, DOOR_W, DOOR_H, 0.02, 0, DOOR_H / 2, 0.45);
  // the door frame and the door standing open against the wall
  const red = mat(def.look.door);
  box(o, red, DOOR_W + 0.1, 0.08, 0.16, 0, DOOR_H + 0.04, 0.04);
  const leaf = new THREE.Group();
  leaf.position.set(-DOOR_W / 2, 0, 0);
  leaf.rotation.y = 1.25;
  if (def.look.glassDoor) {
    for (const [sx, sy, px, py] of [[0.06, DOOR_H - 0.04, 0.03, DOOR_H / 2], [0.06, DOOR_H - 0.04, DOOR_W - 0.07, DOOR_H / 2], [DOOR_W - 0.04, 0.06, DOOR_W / 2, 0.05], [DOOR_W - 0.04, 0.06, DOOR_W / 2, DOOR_H - 0.05]] as const)
      box(leaf, red, sx, sy, 0.05, px, py, 0);
    box(leaf, mat('#c9ced4'), 0.5, 0.04, 0.08, DOOR_W / 2, 1.05, 0.04);
    box(leaf, new THREE.MeshBasicMaterial({ color: '#cfe3f0', transparent: true, opacity: 0.35 }), DOOR_W - 0.14, DOOR_H - 0.14, 0.02, DOOR_W / 2, DOOR_H / 2, 0);
  } else {
    box(leaf, mat('#c98a4b'), DOOR_W - 0.04, DOOR_H - 0.04, 0.05, DOOR_W / 2, DOOR_H / 2, 0);
    box(leaf, new THREE.MeshBasicMaterial({ color: '#cfe3f0' }), 0.6, 0.9, 0.055, DOOR_W / 2, 1.4, 0);
  }
  o.add(leaf);

  // strip lights
  const tube = mat('#fffdf4', 2);
  for (let lx = b.x0 + 1.5; lx < b.x1 - 0.5; lx += 2.4) for (let lz = 1.4; lz < d - 0.5; lz += 2.1) box(o, tube, 1.2, 0.04, 0.14, lx, h - 0.03, -lz);

  def.props.forEach((p, i) => {
    const prop = INTERIOR_PROPS[p.kind](p, seeded(i * 7919 + 17));
    const dir = facingDir(p.face);
    prop.rotation.y = yawOf(dir.x, dir.y);
    prop.position.set(p.x, p.y ?? 0, -p.z);
    // a hall is full of small goods: each stand is a draw call or two, not one a bottle
    if (def.chain) mergeStatic(prop, NONE);
    o.add(prop);
  });
  return o;
}

/** A lit sign: `text` in white on `bg`, `w` × `h` metres, facing +Z, its bottom on y = 0. */
function litSign(text: string, bg: string, w: number, h: number, logo?: ChainLogo): THREE.Mesh {
  const W = 1024,
    H = Math.round((W * h) / w);
  const cv = makeCanvas(W, H);
  const c = cv.getContext('2d')!;
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);
  c.strokeStyle = 'rgba(255,255,255,0.85)';
  c.lineWidth = H * 0.05;
  c.strokeRect(H * 0.06, H * 0.06, W - H * 0.12, H - H * 0.12);
  c.fillStyle = '#ffffff';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  let size = H * 0.56;
  c.font = `bold ${size}px sans-serif`;
  while (c.measureText(text).width > W * 0.88 && size > 8) c.font = `bold ${(size *= 0.92)}px sans-serif`;
  c.fillText(text, W / 2, H * 0.54);
  const t = new THREE.CanvasTexture(cv);
  // a chain's own emblem on its own colour, in place of the name, once the picture has come
  const emblem = (): void => {
    if (logo && paintLogoPlate(c, logo, W, H, emblem)) t.needsUpdate = true;
  };
  emblem();
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
  m.position.y = h / 2;
  return m;
}

/** The name high over the door, turning to face you, so the place is found from far away. */
function farLabel(text: string, bg: string, logo?: ChainLogo): THREE.Sprite {
  const cv = makeCanvas(512, 128);
  const c = cv.getContext('2d')!;
  c.fillStyle = bg;
  c.beginPath();
  c.roundRect(4, 4, 504, 120, 28);
  c.fill();
  c.lineWidth = 6;
  c.strokeStyle = '#ffffff';
  c.stroke();
  c.fillStyle = '#ffffff';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  let size = 64;
  c.font = `bold ${size}px sans-serif`;
  while (c.measureText(text).width > 460 && size > 8) c.font = `bold ${(size *= 0.92)}px sans-serif`;
  c.fillText(text, 256, 68);
  const t = new THREE.CanvasTexture(cv);
  const emblem = (): void => {
    if (!logo) return;
    c.save();
    c.beginPath();
    c.roundRect(4, 4, 504, 120, 28);
    c.clip();
    if (paintLogoPlate(c, logo, 512, 128, emblem)) t.needsUpdate = true;
    c.restore();
  };
  emblem();
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
  s.scale.set(6, 1.5, 1);
  s.renderOrder = 46;
  return s;
}

/** What stands outside a place you can walk into: its own entrance and the marks to find it by. */
interface Entrance {
  group: THREE.Group;
  /** The porch, its door, awning and sign: what is not told from the street's own fog-coloured wall once the fog has it. */
  porch: THREE.Group;
  ring: THREE.Mesh;
  column: THREE.Mesh;
  label: THREE.Sprite;
}

/**
 * The entrance seen from the street: a glass porch of ours in front of the
 * photographed wall (Google's city is a skin seen from the air, smeared under eaves
 * and up close), its door, an awning in the place's colour and a lit sign with its
 * name; the ring you stand on to go in, a column of light and the name high above.
 * Local +Z points out of the building.
 */
function buildEntrance(r: Room): Entrance {
  const all = new THREE.Group();
  const o = new THREE.Group();
  all.add(o);
  const def = r.def;
  const colour = def.look.sign ?? def.look.door;
  const frameMat = mat('#24272b'),
    glassMat = new THREE.MeshLambertMaterial({ color: '#bcd7e6', transparent: true, opacity: 0.38, depthWrite: false });
  // the porch: 2.2 m wide, 1.3 m deep, glass on three sides, the door in front
  const PW = 2.2,
    PD = 1.3,
    PH = 2.5;
  for (const sx of [-1, 1]) {
    box(o, frameMat, 0.08, PH, 0.08, (sx * PW) / 2, PH / 2, PD);
    box(o, frameMat, 0.08, PH, 0.08, (sx * PW) / 2, PH / 2, 0.05);
    const side = box(o, glassMat, 0.02, PH - 0.1, PD - 0.1, (sx * PW) / 2, PH / 2, PD / 2 + 0.02);
    side.renderOrder = 3;
    // the fixed glass either side of the door
    const pane = box(o, glassMat, PW / 2 - 0.55, PH - 0.1, 0.02, sx * (PW / 4 + 0.27), PH / 2, PD);
    pane.renderOrder = 3;
  }
  box(o, frameMat, 0.06, DOOR_H, 0.06, -0.5, DOOR_H / 2, PD);
  box(o, frameMat, 0.06, DOOR_H, 0.06, 0.5, DOOR_H / 2, PD);
  box(o, frameMat, PW, 0.1, 0.1, 0, PH, PD);
  box(o, frameMat, 1.0, 0.08, 0.08, 0, DOOR_H, PD);
  const door = box(o, glassMat, 0.94, DOOR_H - 0.06, 0.03, 0, DOOR_H / 2, PD + 0.02);
  door.renderOrder = 3;
  box(o, mat('#c9ced4'), 0.04, 0.6, 0.05, 0.36, 1.05, PD + 0.06);
  box(o, mat('#3a3d42'), PW, 0.04, PD, 0, 0.02, PD / 2);
  // the awning, and the sign on it
  box(o, mat(colour), PW + 0.6, 0.12, PD + 0.6, 0, PH + 0.06, PD / 2 + 0.1);
  // the sign stands on the awning's front edge, well clear of the photographed wall behind
  const sign = litSign(def.label, colour, 3.8, 0.85, logoOf(def));
  // (its middle: the plane is centred on itself)
  sign.position.set(0, PH + 0.12 + 0.425, PD + 0.35);
  o.add(sign);
  box(o, frameMat, 3.8, 0.85, 0.06, 0, PH + 0.12 + 0.425, PD + 0.31);
  // two dozen boxes that never move: one mesh for the frames and the colours, one for the glass
  mergeStatic(o, NONE);

  // the ring you stand on to go in, the column of light, the name over it
  const light = (geo: THREE.BufferGeometry, opacity: number, order: number): THREE.Mesh => {
    const m = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ color: PLACE_MARK.color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    m.renderOrder = order;
    all.add(m);
    return m;
  };
  const ring = light(new THREE.RingGeometry(0.88, 1, 48).rotateX(-Math.PI / 2), 0.95, 12);
  ring.position.set(0, 0.08, DOOR_OUT);
  const column = light(new THREE.CylinderGeometry(1, 1, 1, 24, 1, true).translate(0, 0.5, 0), PLACE_MARK.opacity, 44);
  column.position.set(0, 0, DOOR_OUT);
  const label = farLabel(def.label, colour, logoOf(def));
  label.position.set(0, PLACE_MARK.height + 1.2, DOOR_OUT);
  all.add(label);
  return { group: all, porch: o, ring, column, label };
}

/** Only an entrance this close to the camera clears the city in front of it (metres). */
const CUT_REACH = 80;
/** A porch with its sign is within this of its door (metres). */
const PORCH_REACH = 5;
const _eye = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _at = new THREE.Vector3();

/**
 * The rooms of data/interiors.ts in 3D: the one the player is in, drawn instead of
 * the street (its walls hide everything else), and a plate over every door from
 * outside. A room is lit by the scene's own lights (Scene3D turns them to shop light
 * inside): no lights of its own, which would cost every material in the street too.
 */
export class Rooms3D {
  readonly group = new THREE.Group();
  private rooms = new Map<string, THREE.Group>();
  private signs = new Map<string, Entrance>();

  /** An entrance out of sight: its own geometry and pictures are freed. */
  private drop(id: string, e: Entrance): void {
    this.signs.delete(id);
    this.group.remove(e.group);
    e.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry !== BOX) m.geometry.dispose();
      const material = m.material as (THREE.Material & { map?: THREE.Texture | null }) | undefined;
      if (!material?.map) return;
      material.map.dispose();
      material.dispose();
    });
  }

  /**
   * `floor`: the height the room the player is in stands at; `street`: the ground outside;
   * `seenTo`: how deep into the view the fog lets anything be told (its far end, metres).
   */
  sync(rooms: readonly Room[], here: Room | null, floor: number, street: Ground, time: number, camera: THREE.Camera, seenTo = Infinity): void {
    camera.getWorldPosition(_eye);
    camera.getWorldDirection(_axis);
    // the photographed city steps aside in front of the nearest entrance (cityCut.ts)
    const cut = CITY_CUT.uniforms;
    cut.uCutOn.value = 0;
    let nearest = CUT_REACH;
    for (const r of rooms) {
      const d = Math.hypot(r.x * S - _eye.x, r.y * S - _eye.z);
      if (here || d >= nearest) continue;
      nearest = d;
      cut.uCutOn.value = 1;
      cut.uCutPos.value.set(r.x * S, street(r.outside.x * S, r.outside.y * S), r.y * S);
      cut.uCutOut.value.set(-r.ix, -r.iy);
    }
    for (const r of rooms) {
      let e = this.signs.get(r.def.id);
      if (r.def.chain) {
        // a hundred of them in the city: only the ones near by are there at all
        const far = Math.hypot(r.x * S - _eye.x, r.y * S - _eye.z);
        if (far > BRANCH_SEEN * (e ? 1.2 : 1)) {
          if (e) this.drop(r.def.id, e);
          continue;
        }
      }
      if (!e) {
        this.signs.set(r.def.id, (e = buildEntrance(r)));
        this.group.add(e.group);
      }
      e.group.visible = !here;
      if (here) continue;
      frame(e.group, r, street(r.outside.x * S, r.outside.y * S));
      e.ring.scale.setScalar(0.6 + 0.12 * Math.sin(time * 4));
      // the column and the name show the way from afar and step aside when you are there
      e.column.getWorldPosition(_at);
      const d = Math.hypot(_at.x - _eye.x, _at.z - _eye.z);
      const near = Math.min(1, Math.max(0, (d - PLACE_MARK.fadeFrom) / (PLACE_MARK.fadeTo - PLACE_MARK.fadeFrom)));
      const w = PLACE_MARK.radius * (0.85 + 0.08 * Math.sin(time * 3));
      e.column.scale.set(w, PLACE_MARK.height, w);
      (e.column.material as THREE.MeshBasicMaterial).opacity = PLACE_MARK.opacity * near;
      e.column.visible = near > 0.01;
      e.label.visible = near > 0.5;
      // past the fog's end only the column of light and the name are left to see: the porch is not drawn
      const deep = (_at.x - _eye.x) * _axis.x + (_at.y - _eye.y) * _axis.y + (_at.z - _eye.z) * _axis.z;
      e.porch.visible = e.ring.visible = deep - PORCH_REACH < seenTo;
    }
    // branches of one chain and size share their room
    const model = here && (here.def.model ?? here.def.id);
    for (const [id, g] of this.rooms) g.visible = model === id;
    if (!here || !model) return;
    let room = this.rooms.get(model);
    if (!room) {
      this.rooms.set(model, (room = buildRoom(here)));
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
