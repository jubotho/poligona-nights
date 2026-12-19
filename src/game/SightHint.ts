import { M } from '../core/math';
import { SIGHT_PHOTO } from '../data/sights';
import type { SightKind } from '../data/sights';
import { airborne } from '../entities/flight';
import type { Slot } from './Slot';

/** A sight to be photographed, as the HUD tells it: its name, where it stands (world px), how far (m). */
export interface SightAim {
  id: string;
  kind: SightKind;
  name: string;
  x: number;
  y: number;
  metres: number;
  /** In photo mode: it is in the picture the shutter would take now. */
  framed: boolean;
}

/**
 * The sight this player is urged to photograph: the nearest of a kind found by a photo
 * (`SIGHT_PHOTO`, the monuments) they have not photographed yet, within the reach a picture
 * finds it from (`reach`, of the hero or their car; in photo mode, of its camera). Worked out
 * from what a page is told (where the columns stand, `g.sights.marks()`; their names,
 * `named`; what this player photographed, `stats.seen`), so a page and a game alone tell the
 * same. View only: the HUD's prompt (`render/hud/SightPrompt.ts`), the phone's camera button
 * glowing (`glows: 'sight'`), photo mode's line saying whether it is in the picture.
 */
export class SightHint {
  private names = new Map<string, string>();
  private namesOf: unknown = null;
  private namesRev = -1;
  private seen = new Map<string, { of: readonly string[]; length: number; ids: Set<string> }>();

  constructor(private readonly s: Slot) {}

  /** The sight to photograph now, or null (a look over the few hundred columns, a frame or so). */
  now(): SightAim | null {
    const s = this.s;
    const p = s.player;
    const v = p.vehicle;
    if (s.state !== 'playing' || s.mapOpen || s.dialog.active || p.indoor || p.dead || s.life.downKind || (v && airborne(v))) return null;
    const marks = s.g.sights.marks();
    if (!marks.length) return null;
    const photo = s.photo.open;
    const cam = photo ? s.sightseeing.camera(s.photo.yaw, s.photo.pitch, s.photo.dist) : null;
    const x = cam ? cam.x : v ? v.x : p.x,
      y = cam ? cam.y : v ? v.y : p.y;
    let best: (typeof marks)[number] | null = null;
    let bestD = Infinity;
    for (const m of marks) {
      const how = SIGHT_PHOTO[m[1]];
      if (!how) continue;
      const d = Math.hypot(m[2] - x, m[3] - y);
      if (d > how.reach * M || d >= bestD || this.has(m[1], m[0])) continue;
      best = m;
      bestD = d;
    }
    if (!best) return null;
    const [id, kind, mx, my] = best;
    const framed = !!cam && s.sightseeing.inPicture(cam, mx, my, SIGHT_PHOTO[kind]!);
    return { id, kind, name: this.name(id), x: mx, y: my, metres: bestD / M, framed };
  }

  /** Whether this player has photographed it. */
  private has(kind: string, id: string): boolean {
    const list = this.s.stats.seen[kind] ?? [];
    let k = this.seen.get(kind);
    if (!k || k.of !== list || k.length !== list.length) this.seen.set(kind, (k = { of: list, length: list.length, ids: new Set(list) }));
    return k.ids.has(id);
  }

  private name(id: string): string {
    const sights = this.s.g.sights;
    // the names change only when the sights are loaded or told again
    if (this.namesOf !== sights || this.namesRev !== sights.rev) {
      this.names.clear();
      for (const k of Object.keys(SIGHT_PHOTO) as SightKind[]) for (const [i, n] of sights.named(k)) this.names.set(i, n);
      this.namesOf = sights;
      this.namesRev = sights.rev;
    }
    return this.names.get(id) ?? '';
  }
}
