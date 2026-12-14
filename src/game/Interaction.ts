import { M, dist, rnd } from '../core/math';
import { getCharacter } from '../data/characters';
import { getWeapon } from '../data/weapons';
import type { Payphone } from '../entities/Entity';
import type { Npc } from '../entities/Npc';
import type { Game } from '../Game';

/** Reach for each kind of thing the player can use with the interact key. */
const PHONE_REACH = 2.4 * M;
const TALK_REACH = 3 * M;
const CAR_REACH = 2.6 * M;

/**
 * What the interact key does where the player stands (answer a payphone, talk,
 * get into a car), the prompt that says so, and walking over pickups.
 */
export class Interaction {
  prompt = '';
  promptX = 0;
  promptY = 0;

  constructor(private readonly g: Game) {}

  private nearestPhone(maxDist: number): Payphone | null {
    const p = this.g.player;
    let best: Payphone | null = null,
      bestD = maxDist;
    for (const ph of this.g.payphones) {
      const d = dist(ph.x, ph.y, p.x, p.y);
      if (d < bestD) {
        bestD = d;
        best = ph;
      }
    }
    return best;
  }

  private nearestTalker(maxDist: number): Npc | null {
    const g = this.g;
    const p = g.player;
    for (const n of g.npcGrid.queryRadius(p.x, p.y, maxDist)) {
      if (n.active && n.tag && !n.hostile && dist(n.x, n.y, p.x, p.y) < maxDist && g.quests.dialogFor(n.tag)) return n;
    }
    return null;
  }

  private setPrompt(text: string, x: number, y: number): void {
    this.prompt = text;
    this.promptX = x;
    this.promptY = y;
  }

  /** Each step: work out what [F] would do right now. */
  updatePrompt(): void {
    const g = this.g;
    const p = g.player;
    this.prompt = '';
    if (p.dead || g.dialog.active || p.vehicle) return;
    const ph = this.nearestPhone(PHONE_REACH);
    if (ph) {
      const q = g.quests.byId(ph.questId);
      const text = g.quests.active
        ? 'Line busy — finish the current job'
        : q && g.quests.isAvailable(q.id)
          ? `[F] Answer payphone${g.quests.completed.has(q.id) ? ' (replay)' : ''}`
          : 'Dead line — earlier jobs first';
      this.setPrompt(text, ph.x, ph.y);
      return;
    }
    const talker = this.nearestTalker(TALK_REACH);
    if (talker) {
      this.setPrompt(`[F] Talk to ${talker.character ? getCharacter(talker.character).name : talker.type.name}`, talker.x, talker.y);
      return;
    }
    const v = g.vehicleUse.nearest(CAR_REACH);
    if (v) this.setPrompt(`[F] ${v.driver === 'ai' ? 'Hijack' : 'Enter'} ${v.def.name}`, v.x, v.y);
  }

  /** The interact key was pressed. */
  interact(): void {
    const g = this.g;
    const p = g.player;
    if (p.dead || g.dialog.active) return;
    if (p.vehicle) {
      g.vehicleUse.leave();
      return;
    }
    const ph = this.nearestPhone(PHONE_REACH);
    if (ph) {
      const q = g.quests.byId(ph.questId);
      if (q && g.quests.isAvailable(q.id)) {
        g.bus.emit('PAYPHONE_ANSWERED', { phoneId: ph.id });
        g.audio.pager();
        g.dialog.start(q.offer);
      } else g.audio.dryFire();
      return;
    }
    const talker = this.nearestTalker(TALK_REACH);
    if (talker) {
      const id = g.quests.dialogFor(talker.tag);
      if (id) {
        g.bus.emit('NPC_TALKED', { npc: talker });
        g.dialog.start(id);
      }
      return;
    }
    const v = g.vehicleUse.nearest(CAR_REACH);
    if (v) g.vehicleUse.enter(v);
  }

  /** Payphones ring when they hold the next story job. */
  updatePhones(): void {
    const g = this.g;
    const next = g.quests.nextStoryQuest();
    for (const ph of g.payphones) ph.ringing = !g.quests.active && !!next && next.id === ph.questId;
  }

  collectPickups(): void {
    const g = this.g;
    const p = g.player;
    const body = g.focus();
    for (const pk of g.pickups) {
      if (!pk.active) {
        if (g.time >= pk.respawnAt) {
          pk.active = true;
          pk.born = g.time;
        }
        continue;
      }
      if (g.time > pk.expiresAt) {
        pk.active = false;
        pk.respawnAt = Infinity;
        continue;
      }
      const reach = p.vehicle ? p.vehicle.halfW + 1.2 * M : 1.5 * M;
      if (p.dead || dist(pk.x, pk.y, body.x, body.y) > reach) continue;
      const e = pk.def.effect;
      let label = pk.def.label;
      if (e.type === 'health') {
        if (p.health >= p.maxHealth) continue;
        p.heal(e.amount);
      } else if (e.type === 'armor') {
        if (p.armor >= e.amount) continue;
        p.armor = e.amount;
      } else if (e.type === 'cash') {
        g.addCash(pk.amount || Math.round(rnd(e.min, e.max)), pk.x, pk.y);
        label = '';
      } else if (e.type === 'weapon') {
        const fresh = p.giveWeapon(e.weapon, e.ammo);
        label = fresh ? `${getWeapon(e.weapon).name} unlocked` : `${getWeapon(e.weapon).name} +${e.ammo}`;
        if (fresh && !p.vehicle) p.select(e.weapon);
      }
      pk.active = false;
      pk.respawnAt = pk.def.respawn > 0 && pk.expiresAt === Infinity ? g.time + pk.def.respawn : Infinity;
      if (label) g.fx.popup(label.toUpperCase(), pk.x, pk.y - 14, pk.def.color, 13, 1.5);
      if (e.type === 'cash') g.audio.cash();
      else g.audio.pickup();
      g.bus.emit('PICKUP_COLLECTED', { kind: pk.def.id, id: String(pk.id), tag: pk.tag });
    }
    if (g.pickups.length > 60) g.pickups = g.pickups.filter((pk) => pk.active || pk.respawnAt !== Infinity);
  }
}
