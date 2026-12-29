import { TEXT } from '../data/text';
import { M, dist } from '../core/math';
import { getCharacter } from '../data/characters';
import { BOOTH, LINE } from '../data/booths';
import type { StoryQuestDef } from '../data/quests';
import type { Booth } from '../entities/Entity';
import type { Npc } from '../entities/Npc';
import { openTo } from '../entities/ownership';
import { aloft } from '../entities/parachute';
import { buyAt, hatchAt, vanToWave, wave } from './Vendors';
import { FOOD_BY_ID } from '../data/food';
import type { PropUse } from '../data/interiors';
import type { Slot } from './Slot';

/** What the interact key does at a thing of a room that can be used (`use` in data/interiors.ts). */
const USES: Record<PropUse, (s: Slot) => void> = {
  safe: (s) => s.home.openSafe(),
};

/** Reach for each kind of thing the player can use with the interact key. */
const PHONE_REACH = 2.4 * M;
const TALK_REACH = 3 * M;
const CAR_REACH = 2.6 * M;

/**
 * How a booth stands to a player, for whatever shows it: it rings with their next mission, it
 * is their own (a mission it gave is done), it has a mission to give though it does not ring,
 * or it is quiet.
 */
export type BoothLook = 'rings' | 'own' | 'open' | 'quiet';

/**
 * What the interact key does where the player stands (answer a booth's phone, talk,
 * get into a car), the prompt that says so, and walking over pickups.
 */
export class Interaction {
  prompt = '';
  promptX = 0;
  promptY = 0;
  /** The booths that ring for this player (`Booth.id`): they hold their next story job. */
  readonly rings = new Set<string>();
  /**
   * The mission the booth answered last offered, and when that talk ended (`g.time`): answered
   * again soon after, it offers the next (`BOOTH.again`). Forgotten when a mission begins.
   */
  private offered: { booth: string; quest: string; at: number } | null = null;
  /** The booth that rang last for them (undefined: none yet since they came in), to say when the story moves to another. */
  private rang: string | undefined = undefined;

  constructor(private readonly s: Slot) {}

  private nearestPhone(maxDist: number): Booth | null {
    const p = this.s.player;
    let best: Booth | null = null,
      bestD = maxDist;
    for (const ph of this.s.g.booths) {
      const d = dist(ph.x, ph.y, p.x, p.y);
      if (d < bestD) {
        bestD = d;
        best = ph;
      }
    }
    return best;
  }

  /**
   * The mission a booth would offer if answered now: the first it can (`QuestSystem.offers`: the
   * one that rings, when it rings), or, answered again soon after the last time, the one after
   * that offer. So a mission done before is picked by turning the others down.
   */
  private offerAt(b: Booth): StoryQuestDef | null {
    const list = this.s.quests.offers(b.id);
    const last = this.offered;
    if (!last || last.booth !== b.id || this.s.g.time - last.at > BOOTH.again) return list[0] ?? null;
    return list[(list.findIndex((q) => q.id === last.quest) + 1) % list.length] ?? null;
  }

  /** A new game: no booth has been answered. */
  reset(): void {
    this.offered = null;
    this.rings.clear();
    this.rang = undefined;
  }

  /** How a booth stands to this player (`BoothLook`). */
  look(b: Booth): BoothLook {
    if (this.rings.has(b.id)) return 'rings';
    if (this.s.quests.owns(b.id)) return 'own';
    return this.s.quests.offers(b.id).length ? 'open' : 'quiet';
  }

  /**
   * The booth at hand, unless someone to talk to stands nearer, or stands by a phone that
   * cannot be answered (its line busy during a job, or dead): a phone beside a job's person must
   * not hide them.
   */
  private phoneFirst(street: boolean): Booth | null {
    const ph = street ? this.nearestPhone(PHONE_REACH) : null;
    if (!ph) return null;
    const t = this.nearestTalker(TALK_REACH);
    if (!t) return ph;
    const p = this.s.player;
    const use = !!this.offerAt(ph) || (this.s.line.here(ph) && !this.s.line.busy);
    return !use || Math.hypot(t.x - p.x, t.y - p.y) < Math.hypot(ph.x - p.x, ph.y - p.y) ? null : ph;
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
    // the line dials: the key hangs up
    const j = s.line.jump;
    const from = j ? s.g.booths.find((b) => b.id === j.from) : null;
    if (j && from) {
      const to = s.g.booths.find((b) => b.id === j.to);
      this.setPrompt(TEXT.line.dialling(to?.name ?? '', Math.max(1, Math.ceil(LINE.seconds - j.t))), from.x, from.y);
      return;
    }
    const ph = this.phoneFirst(street);
    if (ph) {
      const q = this.offerAt(ph);
      // a booth of their own with another to go to is the line (and its phone, when it rings): busy while a mission is played
      const text = s.line.here(ph)
        ? s.line.busy ? TEXT.prompt.lineBusy : this.rings.has(ph.id) ? TEXT.line.promptRings : TEXT.line.prompt
        : s.quests.active && !s.quests.active.def.yields
        ? TEXT.prompt.lineBusy
        : q
          ? TEXT.prompt.answer + (s.quests.completed.has(q.id) ? TEXT.prompt.replay(q.title) : this.rings.has(ph.id) && q === s.quests.nextStoryQuest() ? '' : TEXT.prompt.other(q.title))
          : TEXT.prompt.deadLine;
      this.setPrompt(text, ph.x, ph.y);
      return;
    }
    const talker = this.nearestTalker(TALK_REACH);
    if (talker) {
      this.setPrompt(TEXT.prompt.talk(talker.character ? getCharacter(talker.character).name : talker.type.name), talker.x, talker.y);
      return;
    }
    const thing = street ? null : s.indoors.thingAt();
    if (thing?.prop.use) {
      this.setPrompt(TEXT.prompt.use[thing.prop.use], thing.x, thing.y);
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
    if (s.line.jump) {
      s.line.hangUp();
      return;
    }
    const ph = this.phoneFirst(street);
    if (ph) {
      if (!s.line.here(ph)) this.answer(ph);
      else if (s.line.busy) s.audio.click();
      else s.line.show(ph);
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
    const thing = street ? null : s.indoors.thingAt();
    if (thing?.prop.use) return USES[thing.prop.use](s);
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

  /** The booth's phone is picked up: the mission it offers now is put to them (`offerAt`), or nobody is on the line. */
  answer(ph: Booth): void {
    const s = this.s;
    const q = this.offerAt(ph);
    if (!q) {
      s.audio.click();
      return;
    }
    this.offered = { booth: ph.id, quest: q.id, at: s.g.time };
    s.bus.emit('BOOTH_ANSWERED', { boothId: ph.id });
    s.audio.pager();
    s.dialog.start(q.offer);
  }

  /** Each step: a booth rings for this player when it holds their next story job. */
  updatePhones(): void {
    const s = this.s;
    // the time to answer again runs from the end of the talk, however long it was read; a mission begun ends the turn
    if (this.offered && s.dialog.active) this.offered.at = s.g.time;
    if (s.quests.active && !s.quests.active.def.yields) this.offered = null;
    const next = s.quests.nextStoryQuest();
    this.rings.clear();
    if (!next || !s.quests.isAvailable(next.id)) return;
    for (const ph of s.g.booths) if (next.booth === ph.id) this.rings.add(ph.id);
    // the story has moved to another booth: said once, as the way there is the GPS's
    const now = s.g.booths.find((ph) => this.rings.has(ph.id));
    if (!now) return;
    if (this.rang !== undefined && this.rang !== now.id) s.messages.notify(TEXT.line.ringsAt(now.name), BOOTH.green);
    this.rang = now.id;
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
