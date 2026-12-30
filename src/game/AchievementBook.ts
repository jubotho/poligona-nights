import type { SaveStats } from '../core/SaveSystem';
import { ACHIEVEMENTS, FROM_MAP } from '../data/achievements';
import type { AchievementDef, Goal, Total } from '../data/achievements';
import { SIGHT_KINDS } from '../data/sights';
import { districts } from '../world/Districts';
import type { Sights } from '../world/Sights';

type StatMap = 'n' | 'best' | 'seen';

/** The stats map a goal reads and its key there. */
export function goalKey(goal: Goal): [StatMap, string] {
  if ('allOf' in goal) return ['seen', 'achievement'];
  return 'n' in goal ? ['n', goal.n] : 'best' in goal ? ['best', goal.best] : ['seen', goal.seen];
}

/**
 * Every achievement of the world: the ones written (`ACHIEVEMENTS`) and the ones made from
 * its map (`FROM_MAP`: every neighbourhood, and every sight of the kinds it names), each
 * indexed by the stat it reads, so a player's are looked at only when that stat changed
 * (`game/Achievements.ts`). One for the world (`g.achievements`), built once its sights are
 * (on the game server before anyone plays: `warm`; on a page from the counts it is told).
 */
export class AchievementBook {
  private built = -1;
  private all: AchievementDef[] = [];
  private readonly byId = new Map<string, AchievementDef>();
  /** What each `allOf` goal asks for: the others of its tab, or of them all. */
  private readonly members = new Map<string, AchievementDef[]>();
  private readonly index = { n: new Map<string, AchievementDef[]>(), best: new Map<string, AchievementDef[]>(), seen: new Map<string, AchievementDef[]>() };

  constructor(private readonly sights: Sights) {}

  /** All of them, the written first, then by neighbourhood, park and monument. */
  get list(): readonly AchievementDef[] {
    this.warm();
    return this.all;
  }

  get(id: string): AchievementDef | undefined {
    this.warm();
    return this.byId.get(id);
  }

  /** The ones whose goal reads this stat. */
  of(map: StatMap, key: string): readonly AchievementDef[] {
    this.warm();
    return this.index[map].get(key) ?? NONE;
  }

  /** How far the player has to go: the goal's number, or its share of all there are (at least one). */
  need(def: AchievementDef): number {
    const g = def.goal;
    if ('id' in g) return 1;
    if ('allOf' in g) return Math.max(1, this.membersOf(g.allOf).length);
    if ('at' in g) return g.at;
    return Math.max(1, Math.ceil(g.share * this.total(g.of) - 1e-9));
  }

  /** How far the player is. */
  have(def: AchievementDef, stats: SaveStats, seen: { has(kind: string, id: string): boolean }): number {
    const g = def.goal;
    if ('n' in g) return stats.n[g.n] ?? 0;
    if ('best' in g) return stats.best[g.best] ?? 0;
    if ('id' in g) return seen.has(g.seen, g.id) ? 1 : 0;
    if ('allOf' in g) {
      let n = 0;
      for (const a of this.membersOf(g.allOf)) if (seen.has('achievement', a.id)) n++;
      return n;
    }
    return stats.seen[g.seen]?.length ?? 0;
  }

  private membersOf(of: string): readonly AchievementDef[] {
    this.warm();
    return this.members.get(of) ?? NONE;
  }

  /** How many there are. */
  total(of: Total): number {
    if ('streetsIn' in of) return this.sights.streetsIn(of.streetsIn);
    if ('sightsIn' in of) return this.sights.sightsIn(of.sightsIn);
    return of.kind === 'district' ? districts().list.length : this.sights.count(of.kind as never);
  }

  /** Build them now (again only when the sights are loaded again). */
  warm(): void {
    if (this.built === this.sights.rev) return;
    this.built = this.sights.rev;
    this.all = [...ACHIEVEMENTS, ...this.fromMap()];
    this.byId.clear();
    this.members.clear();
    for (const m of Object.values(this.index)) m.clear();
    for (const def of this.all) {
      this.byId.set(def.id, def);
      const [map, key] = goalKey(def.goal);
      let list = this.index[map].get(key);
      if (!list) this.index[map].set(key, (list = []));
      list.push(def);
      if (!('allOf' in def.goal))
        for (const of of ['every', def.group]) this.members.set(of, [...(this.members.get(of) ?? []), def]);
    }
  }

  private fromMap(): AchievementDef[] {
    const out: AchievementDef[] = [];
    const hoods = [...districts().list].sort((a, b) => a.short.localeCompare(b.short, 'bg') || (a.id < b.id ? -1 : 1));
    for (const d of hoods)
      for (const t of FROM_MAP.hood) {
        const id = `hood.${t.id}.${d.id}`;
        if (!t.streets) {
          out.push({ id, group: 'hoods', name: t.name(d.short), text: t.text(d.name), goal: { seen: 'district', id: d.id }, cash: t.cash });
          continue;
        }
        // a neighbourhood with no named streets has only the one for coming there
        if (this.sights.streetsIn(d.id) < 2) continue;
        out.push({ id, group: 'hoods', name: t.name(d.short), text: t.text(d.short), goal: { n: `street.in.${d.id}`, share: t.streets, of: { streetsIn: d.id } }, cash: t.cash });
      }
    for (const kind of SIGHT_KINDS) {
      const t = FROM_MAP.sights[kind];
      if (!t) continue;
      for (const [id, name] of this.sights.named(kind)) out.push({ id: `${kind}.${id}`, group: t.group, name: t.name(name), text: t.text(name), goal: { seen: kind, id }, cash: t.cash });
    }
    return out;
  }
}

const NONE: readonly AchievementDef[] = [];
