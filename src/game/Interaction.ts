import { TEXT } from '../data/text';
import { M, dist } from '../core/math';
import { getCharacter } from '../data/characters';
import type { Payphone } from '../entities/Entity';
import type { Npc } from '../entities/Npc';
import { openTo } from '../entities/ownership';
import { aloft } from '../entities/parachute';
import { buyAt, hatchAt, vanToWave, wave } from './Vendors';
import { FOOD_BY_ID } from '../data/food';
import type { Slot } from './Slot';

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
  /** The payphones that ring for this player (`Payphone.id`): they hold their next story job. */
  readonly rings = new Set<string>();

  constructor(private readonly s: Slot) {}

  private nearestPhone(maxDist: number): Payphone | null {
    const p = this.s.player;
    let best: Payphone | null = null,
      bestD = maxDist;
    for (const ph of this.s.g.payphones) {
      const d = dist(ph.x, ph.y, p.x, p.y);
      if (d < bestD) {
        bestD = d;
        best = ph;
      }
    }
    return best;
  }

  /**
   * The payphone at hand, unless someone to talk to stands nearer, or stands by a phone that
   * cannot be answered (its line busy during a job, or dead): a phone beside a job's person must
   * not hide them.
   */
  private phoneFirst(street: boolean): Payphone | null {
    const ph = street ? this.nearestPhone(PHONE_REACH) : null;
    if (!ph) return null;
    const t = this.nearestTalker(TALK_REACH);
    if (!t) return ph;
    const p = this.s.player;
    const q = this.s.quests.story(ph.questId);
    const answers = !!q && this.s.quests.isAvailable(q.id);
    return !answers || Math.hypot(t.x - p.x, t.y - p.y) < Math.hypot(ph.x - p.x, ph.y - p.y) ? null : ph;
  }

  private nearestTalker(maxDist: number): Npc | null {
    const p = this.s.player;
    for (const n of this.s.g.npcGrid.queryRadius(p.x, p.y, maxDist)) {
      if (n.active && n.indoor === p.indoor && n.level === p.level && dist(n.x, n.y, p.x, p.y) < maxDist && this.dialogOf(n)) return n;
    }
    return null;
  }

  /** What talking to them starts: their own conversation (a seller's shop), or the quest's; nothing with another player's people. */
  private dialogOf(n: Npc): string | null {
    if (!openTo(n, this.s)) return null;
    return n.talk || (n.tag ? this.s.quests.dialogFor(n.tag) : null);
  }

  private setPrompt(text: string, x: number, y: number): void {
    this.prompt = text;
    this.promptX = x;
    this.promptY = y;
  }

  /** Each step: work out what [F] (on a phone: the action button) would do right now. */
  updatePrompt(): void {
    const s = this.s;
    const p = s.player;
    this.prompt = '';
    if (p.dead || s.dialog.active || p.vehicle) return;
    const street = !p.indoor;
    const ph = this.phoneFirst(street);
    if (ph) {
      const q = s.quests.byId(ph.questId);
      const text = s.quests.active && !s.quests.active.def.yields
        ? TEXT.prompt.lineBusy
        : q && s.quests.isAvailable(q.id)
          ? TEXT.prompt.answer + (s.quests.completed.has(q.id) ? TEXT.prompt.replay : '')
          : TEXT.prompt.deadLine;
      this.setPrompt(text, ph.x, ph.y);
      return;
    }
    const talker = this.nearestTalker(TALK_REACH);
    if (talker) {
      this.setPrompt(TEXT.prompt.talk(talker.character ? getCharacter(talker.character).name : talker.type.name), talker.x, talker.y);
      return;
    }
    const door = s.indoors.doorAt();
    if (door) {
      this.setPrompt(street ? TEXT.prompt.goIn(door.def.label) : TEXT.prompt.goOut, door.x, door.y);
      return;
    }
    const van = street ? hatchAt(s) : null;
    if (van) {
      const d = FOOD_BY_ID.get(van.def.vendor!.food)!;
      this.setPrompt(TEXT.vendor.buy(d.name, d.price), van.x, van.y);
      return;
    }
    const v = street ? s.vehicleUse.nearest(CAR_REACH) : null;
    if (!v) {
      const by = street ? vanToWave(s) : null;
      if (by) this.setPrompt(TEXT.vendor.wave(by.def.name), by.x, by.y);
      return;
    }
    const driver = v.driver === 'player' ? s.g.slot(v.driverSlot) : null;
    const fee = s.g.tow.fee(v);
    if (driver) this.setPrompt(TEXT.prompt.ride(driver.name), v.x, v.y);
    else if (fee) this.setPrompt(TEXT.towing.payFor(v.def.name, fee), v.x, v.y);
    else this.setPrompt((v.driver === 'ai' ? TEXT.prompt.take : v.def.bike ? TEXT.prompt.mount : TEXT.prompt.enter)(v.def.name), v.x, v.y);
  }

  /** The interact key was pressed. */
  interact(): void {
    const s = this.s;
    const p = s.player;
    if (p.dead || s.dialog.active) return;
    if (p.vehicle) {
      s.vehicleUse.leave();
      return;
    }
    // under a parachute: nothing on the street is in reach yet
    if (aloft(p)) return;
    const street = !p.indoor;
    const ph = this.phoneFirst(street);
    if (ph) {
      const q = s.quests.story(ph.questId);
      if (q && s.quests.isAvailable(q.id)) {
        s.bus.emit('PAYPHONE_ANSWERED', { phoneId: ph.id });
        s.audio.pager();
        s.dialog.start(q.offer);
      } else s.audio.click();
      return;
    }
    const talker = this.nearestTalker(TALK_REACH);
    if (talker) {
      const id = this.dialogOf(talker);
      if (id) {
        s.bus.emit('NPC_TALKED', { npc: talker });
        s.dialog.start(id);
      }
      return;
    }
    const door = s.indoors.doorAt();
    if (door) {
      if (street) s.indoors.enter(door);
      else s.indoors.exit();
      return;
    }
    const van = street ? hatchAt(s) : null;
    if (van) return buyAt(s, van);
    const v = street ? s.vehicleUse.nearest(CAR_REACH) : null;
    const by = street && !v ? vanToWave(s) : null;
    if (v) s.vehicleUse.enter(v);
    else if (by) wave(s, by);
  }

  /** Payphones ring for this player when they hold their next story job. */
  updatePhones(): void {
    const s = this.s;
    const next = s.quests.nextStoryQuest();
    this.rings.clear();
    if (!next || !s.quests.isAvailable(next.id)) return;
    for (const ph of s.g.payphones) if (next.id === ph.questId) this.rings.add(ph.id);
  }

  /** Walking (or driving) over a pickup that is everyone's or this player's quest's. */
  collectPickups(): void {
    const s = this.s;
    const g = s.g;
    const p = s.player;
    // from up in the air nothing on the street is reached
    if (!p.vehicle && aloft(p)) return;
    const body = s.focus();
    for (const pk of g.pickups) {
      if (!pk.active || !openTo(pk, s)) continue;
      const reach = p.vehicle ? p.vehicle.halfW + 1.2 * M : 1.5 * M;
      if (p.dead || p.indoor || dist(pk.x, pk.y, body.x, body.y) > reach) continue;
      const e = pk.def.effect;
      let label = pk.def.label;
      if (e.type === 'health') {
        if (p.health >= p.maxHealth) continue;
        p.heal(e.amount);
      } else if (e.type === 'cash') {
        s.addCash(pk.amount || Math.round(g.rng.range(e.min, e.max)), pk.x, pk.y);
        label = '';
      }
      pk.active = false;
      pk.respawnAt = pk.def.respawn > 0 && pk.expiresAt === Infinity ? g.time + pk.def.respawn : Infinity;
      if (label) g.fx.popup(label.toUpperCase(), pk.x, pk.y - 14, pk.def.color, 13, 1.5);
      if (e.type === 'cash') s.audio.cash();
      else s.audio.pickup();
      s.bus.emit('PICKUP_COLLECTED', { kind: pk.def.id, id: String(pk.id), tag: pk.tag });
    }
  }
}
