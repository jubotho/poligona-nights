/**
 * The city as the nightly program has it: the whole baked map in its own process, looked
 * up by the writer (`find`) and played on by the program (`play.ts`). A place is known by
 * its number (its OSM id), and only one a player can come to is ever given.
 */
import { readMap } from '../../../server/mapFiles';
import { M } from '../../../src/core/math';
import { PLACE_KINDS } from '../../../src/data/placeKinds';
import { districts } from '../../../src/world/Districts';
import type { Landmark } from '../../../src/world/OsmParser';
import { isLost } from '../../../src/world/OpenSpots';
import { WorldMap } from '../../../src/world/WorldMap';
import type { AnchorSpec } from '../../../src/world/WorldMap';
import { WRITERS } from '../check';

export interface Found {
  place: number;
  name: string;
  /** What it is, in Bulgarian. */
  is: string;
  kind: string;
  district: string;
  /** Metres from the place asked round, in a straight line. */
  metres?: number;
}
export interface Wanted {
  /** Part of its name, any case. */
  name?: string;
  kinds?: string[];
  district?: string;
  /** Round this place (its number), at most `within` metres off. */
  near?: number;
  within?: number;
}
const MOST = 25;

export class City {
  private readonly ids = new Map<number, Landmark>();

  constructor(readonly world: WorldMap) {
    for (const l of world.landmarks) if (l.name && this.allowed(l)) this.ids.set(l.id, l);
  }

  static from(dir: string): City {
    const map = readMap(dir, { noView: true });
    if (!map) throw new Error(`no baked map in ${dir}`);
    const world = WorldMap.fromData(map.data, 'baked');
    world.warm();
    return new City(world);
  }

  private allowed(l: Landmark): boolean {
    return !PLACE_KINDS[l.kind]?.avoid && !WRITERS.noKinds.includes(l.kind);
  }

  byId(id: unknown): Landmark | null {
    return (typeof id === 'number' && this.ids.get(id)) || null;
  }

  /** Whether a player can come to where the anchor stands: on the map, out of walls and woods, by a road. */
  reachable(spec: AnchorSpec): boolean {
    const w = this.world;
    const a = w.resolveAnchor(spec, false);
    return w.inBounds(a.x, a.y) && !w.isInsideBuilding(a.x, a.y) && !!w.nav.nearestCore(a.x, a.y, 60 * M) && !isLost(w, spec, a);
  }

  find(q: Wanted): Found[] {
    const centre = q.near === undefined ? null : this.byId(q.near);
    const name = q.name?.toLowerCase();
    const reach = (q.within ?? 1500) * M;
    const hits: { l: Landmark; d: number }[] = [];
    for (const l of this.ids.values()) {
      if (name && !l.name.toLowerCase().includes(name)) continue;
      if (q.kinds?.length && !q.kinds.includes(l.kind)) continue;
      const d = centre ? Math.hypot(l.x - centre.x, l.y - centre.y) : 0;
      if (centre && (d > reach || l === centre)) continue;
      if (q.district && !this.districtOf(l).toLowerCase().includes(q.district.toLowerCase())) continue;
      hits.push({ l, d });
    }
    // round a place the nearest first; else the shortest names, which say the thing itself
    hits.sort((a, b) => (centre ? a.d - b.d : a.l.name.length - b.l.name.length));
    const out: Found[] = [];
    for (const { l, d } of hits) {
      if (out.length >= MOST) break;
      if (!this.reachable({ kind: 'landmark', name: l.name, id: l.id, snap: 'curb' })) continue;
      out.push({ place: l.id, name: l.name, is: PLACE_KINDS[l.kind]?.word ?? '', kind: l.kind, district: this.districtOf(l), ...(centre ? { metres: Math.round(d / M) } : {}) });
    }
    return out;
  }

  private districtOf(l: Landmark): string {
    return districts().at(l.x, l.y)?.short ?? '';
  }
}
