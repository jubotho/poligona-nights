import type { PhotoCamera } from '../core/EventBus';
import { M, clamp, wrapAngle } from '../core/math';
import type { DialogTree } from '../data/dialogs';
import { PHOTO } from '../data/photo';
import { SIGHT_PHOTO } from '../data/sights';
import { TEXT } from '../data/text';
import { airborne } from '../entities/flight';
import { Hitches } from '../systems/Hitches';
import { districts } from '../world/Districts';
import type { Sight } from '../world/Sights';
import type { Slot } from './Slot';

/** In the shared world a picture is looked at at most this often (s of the world): each looks round the camera. Alone the world waits while photo mode is open, and there is no one to keep from asking. */
const SNAP_EVERY = 0.3;
/** A sight this near the camera (px) is in the picture whichever way it looks: the camera stands at it. */
const AT_CAMERA = 1.5 * M;
/** A wall this near a sight's point (px) is its own building's: a monument by a wall is still seen. */
const OWN_WALL = 3 * M;
/** How far the `orbit` rig keeps the camera off a wall that pulls it in, and how near the hero it may come (m). */
const WALL_GAP = 0.45;
const NEAREST = 0.5;
/** How tall a sight is taken to be for the picture's height (m): a bust on its plinth, most statues. */
const TALL = 4;
/** The card's dialog, made for the sight it tells of (its id after this): one at a time, the last forgotten. */
const CARD = 'sight_card:';
/** Cards still to show (two monuments in one picture; someone was talking): at most so many. */
const QUEUE = 4;

/**
 * Photographing the sights that are found only by a picture (`SIGHT_PHOTO`: the monuments).
 * Photo mode is the view's (`PhotoMode`), but its shutter also tells where the camera looked
 * (the `snap` intent: the orbit's yaw, pitch and distance, played where the world is stepped):
 * every such sight in the picture, near enough and with no wall between, is found (`Tally.sight`),
 * and a first picture of one opens its card, a conversation of one line: what it is and what it
 * is for, from the Bulgarian Wikipedia (`SightDef.text`), and ОК; two in one picture, one after
 * the other.
 */
export class Sightseeing {
  private snappedAt = -Infinity;
  /** The sight whose card was last made. */
  card: Sight | null = null;
  private readonly cards: Sight[] = [];

  constructor(private readonly s: Slot) {}

  /**
   * Where photo mode's camera stands for this yaw, pitch and distance, as the `orbit` rig puts
   * it: x, y in world px, `up` metres over the ground (looking at `pitch` up from level); `eye`,
   * where what it sees is looked for from: the camera, or the hero when it stands in a wall
   * (the hero against it: the rig comes no nearer than half a metre).
   */
  camera(yaw: number, pitch: number, distance: number): PhotoCamera {
    const s = this.s;
    const p = s.player;
    const v = p.vehicle;
    let x = v ? v.x : p.x,
      y = v ? v.y : p.y;
    // round a car's middle, a lorry's with its trailer
    if (v) {
      const mid = ((v.def.length / 2 - Hitches.reachBehind(v.def)) / 2) * M;
      x += Math.cos(v.angle) * mid;
      y += Math.sin(v.angle) * mid;
    }
    const o = PHOTO.orbit;
    const l = s.photo.limits();
    const tilt = clamp(pitch, o.pitchMin, o.pitchMax);
    const level = Math.cos(tilt);
    let back = clamp(distance, l.min, l.max);
    // pulled in by a wall of the map, kept off it, as the rig is
    const hit = s.g.world.raycast(x, y, x - Math.cos(yaw) * level * back * M, y - Math.sin(yaw) * level * back * M);
    if (hit) back = Math.max(NEAREST, back * hit.t - WALL_GAP);
    const look = v ? Math.max(PHOTO.view.car.up, (v.def.style.height ?? 1.5) * 0.5) : PHOTO.view.foot.up;
    const cx = x - Math.cos(yaw) * level * back * M,
      cy = y - Math.sin(yaw) * level * back * M;
    return {
      x: cx,
      y: cy,
      up: Math.max(o.clearance, look - Math.sin(tilt) * back),
      yaw,
      pitch: tilt,
      eye: s.g.world.isInsideBuilding(cx, cy) ? { x, y } : { x: cx, y: cy },
    };
  }

  /**
   * Whether a sight of a kind found by a photo, standing at (x, y), is in a picture from `cam`
   * (`camera`): near enough, near the middle of the picture, from its foot to its top within its
   * height, and no wall of the map between but its own. The shutter asks it where the world is
   * stepped; a page asks it too, of the sight it urges its player to photograph (`SightHint`),
   * from the walls it holds round them.
   */
  inPicture(cam: PhotoCamera, x: number, y: number, how: { reach: number; aside: number }): boolean {
    const world = this.s.g.world;
    const dx = x - cam.x,
      dy = y - cam.y;
    const d = Math.hypot(dx, dy);
    if (d > how.reach * M) return false;
    if (d <= AT_CAMERA) return true;
    // how far up and down the picture reaches (its width is the screen's, which only the page knows: `aside` is narrower than any)
    const half = ((PHOTO.view.fov / 2) * Math.PI) / 180;
    if (Math.abs(wrapAngle(Math.atan2(dy, dx) - cam.yaw)) > how.aside) return false;
    const foot = Math.atan2(-cam.up, d / M),
      top = Math.atan2(TALL - cam.up, d / M);
    if (top < cam.pitch - half || foot > cam.pitch + half) return false;
    // one mapped inside a building: its yard's walls are not known
    const eye = cam.eye;
    const wall = world.isInsideBuilding(x, y) ? null : world.raycast(eye.x, eye.y, x, y);
    return !wall || Math.hypot(x - eye.x, y - eye.y) * (1 - wall.t) <= OWN_WALL;
  }

  /** The shutter, with the camera at `yaw`, `pitch`, `distance` round the hero: the sights in the picture are found. */
  snap(yaw: number, pitch: number, distance: number): boolean {
    const s = this.s;
    const g = s.g;
    const p = s.player;
    if (g.shared && g.time - this.snappedAt < SNAP_EVERY) return false;
    this.snappedAt = g.time;
    if (s.state === 'menu' || p.indoor || p.dead || s.life.downKind || (p.vehicle && airborne(p.vehicle))) return false;
    const cam = this.camera(yaw, pitch, distance);
    // a job may want this picture (`PHOTO_OF`)
    s.bus.emit('PHOTO_TAKEN', { camera: cam });
    if (!g.sights.full) return false;
    const found: { sight: Sight; d: number }[] = [];
    for (const sight of g.sights.at(cam.x, cam.y)) {
      const how = SIGHT_PHOTO[sight.kind];
      if (!how || !this.inPicture(cam, sight.x, sight.y, how)) continue;
      const d = Math.hypot(sight.x - cam.x, sight.y - cam.y);
      if (s.tally.sight(sight)) found.push({ sight, d });
    }
    found.sort((a, b) => a.d - b.d);
    for (const f of found) if (this.cards.length < QUEUE) this.cards.push(f.sight);
    this.next();
    return found.length > 0;
  }

  /** In this player's step: a card still to show, once no one is talking to them. */
  update(): void {
    if (this.cards.length) this.next();
  }

  private next(): void {
    const sight = this.cards[0];
    if (!sight || this.s.dialog.active) return;
    this.cards.shift();
    this.tell(sight);
  }

  /** The card of a sight photographed for the first time. */
  private tell(sight: Sight): void {
    const d = this.s.dialog;
    const words = TEXT.sights;
    const where = sight.district ? (districts().at(sight.x, sight.y)?.name ?? '') : '';
    const text = sight.text || [sight.about ? words.about(sight.about) : '', sight.inscription ? words.inscription(sight.inscription) : ''].filter(Boolean).join(' ') || words.nothing;
    const tree: DialogTree = {
      id: CARD + sight.id,
      start: 'card',
      nodes: {
        card: {
          speaker: '',
          text,
          card: { title: sight.name, kind: [words.kind(sight.kind, sight.type), where].filter(Boolean).join(' · '), from: sight.from },
          choices: [{ label: words.ok, tone: 'accept' }],
        },
      },
    };
    if (this.card) d.remove(CARD + this.card.id);
    this.card = sight;
    d.add(tree);
    d.start(tree.id);
  }
}
