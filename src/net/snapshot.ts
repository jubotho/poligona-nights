import { M } from '../core/math';
import { NET } from '../data/net';
import type { Npc } from '../entities/Npc';
import type { Vehicle } from '../entities/Vehicle';
import type { Game } from '../Game';
import type { Slot } from '../game/Slot';
import { writeDents } from './dentRow';
import { StatsSender } from './statsTold';
import { NF, NF_FLING_SHIFT, PF, PF_FLING_SHIFT, VF } from './protocol';
import type { BurstRow, DentRow, Me, NpcNew, NpcRow, PickupRow, PlayerRow, IceRow, ShotRow, Snapshot, VehicleNew, VehicleRow, WhoRow } from './protocol';
import { flingCode } from '../entities/Fling';
import { iceCoarse, iceCode } from '../entities/frost';
import type { Cue } from './SoundCues';

const r1 = (x: number): number => Math.round(x * 10) / 10;
const r3 = (x: number): number => Math.round(x * 1000) / 1000;
/** A motorbike's front wheel turns a few thousandths of a radian at speed, and its lean is worked out from it. */
const r5 = (x: number): number => Math.round(x * 100000) / 100000;

/** What happened in the world since the last snapshot, the same for everyone. */
export interface WorldNews {
  cues: Cue[];
  booms: [number, number, number][];
  pops: [string, number, number, string, number][];
}

export function vehicleFlags(v: Vehicle): number {
  const f = v.brain?.faction;
  return (
    (v.wreck ? VF.wreck : 0) | (v.onFire ? VF.onFire : 0) | (v.sirenOn ? VF.siren : 0) | (v.braking ? VF.braking : 0) |
    (v.input.handbrake ? VF.handbrake : 0) | (v.hornTimer > 0 ? VF.horn : 0) | (v.parked ? VF.parked : 0) |
    (v.playerOwned ? VF.playerOwned : 0) | (f === 'police' ? VF.police : 0) | (f === 'gang' ? VF.crew : 0) |
    (v.driver === 'ai' ? VF.ai : 0) | (v.persistent ? VF.persistent : 0) | (v.input.throttle > 0.05 ? VF.throttle : 0) |
    (v.input.throttle < -0.05 ? VF.reverse : 0) | (v.fallen ? VF.fallen : 0) | (v.hose?.on ? VF.spray : 0) | (v.wreck && v.fire > 0 ? VF.burning : 0)
  );
}

export function vehicleRow(v: Vehicle): VehicleRow {
  const row: VehicleRow = [
    v.id, r1(v.x), r1(v.y), r3(v.angle), r1(v.vx), r1(v.vy), v.def.bike ? r5(v.steerAngle) : r3(v.steerAngle), vehicleFlags(v), Math.round(v.health), r3(v.skid), v.driverSlot,
    r3(v.spin), r3(v.input.throttle), r3(v.input.steer), r3(v.input.brake),
  ];
  const f = v.flight;
  if (f) row.push(r1(f.z), r1(f.vz), r3(f.bank), r3(f.lever), r3(v.input.pitch));
  else if (v.hose) row.push(r3(v.hose.yaw), r1(v.hose.reach));
  return row;
}

/**
 * What the game server tells one player, 30 times a second (`NET.snapshotHz`): the world
 * around them (cars and people near, every other player, pickups), what is theirs alone
 * (hero, quest, conversation, messages, GPS), and what happened. A thing is described in
 * full the first time the player hears of it (`vNew`, `nNew`), after that only how it
 * moves; what rarely changes (the route, flags, the garage…) only when it does.
 */
export class Snapshots {
  /** What each car and person was last told as (its row's JSON), by id. */
  private knownV = new Map<number, string>();
  private knownN = new Map<number, string>();
  /** What each was last described as (`vNew` / `nNew`): a quest's tag or owner can change. */
  private described = new Map<number, string>();
  /** The `dentRev` each car's dents were last told at (none: 0). */
  private dentsTold = new Map<number, number>();
  private sent = new Map<string, unknown>();
  private sentJson = new Map<string, string>();
  private count = 0;
  private stats = new StatsSender();
  /** `achievements.earned` when the stats were last told. */
  private earnedTold = 0;
  /** What each other player was last told to be: their title, and the `WhoRow`'s JSON, by slot. */
  private whoTold = new Map<number, { title: string; json: string }>();
  /** Shots this player was told of, and bursts (by the shot's id). */
  private shotsTold = new Set<number>();
  private burstsTold = new Set<number>();
  /** The ice's `rev` this player was last told. */
  private iceTold = -1;

  build(g: Game, s: Slot, ack: number, lead: number | null, news: WorldNews, own: Cue[]): Snapshot {
    const f = s.focus();
    const v: VehicleRow[] = [];
    const vNew: VehicleNew[] = [];
    const dents: DentRow[] = [];
    const seenV = new Map<number, string>();
    const addV = (o: Vehicle): void => {
      if (seenV.has(o.id) || !o.alive) return;
      const row = vehicleRow(o);
      const json = JSON.stringify(row);
      seenV.set(o.id, json);
      const was = this.knownV.get(o.id);
      const desc: VehicleNew = [o.id, o.def.id, o.color, o.tag, o.owner, o.trailerId ?? 0, o.towedById ?? 0];
      if (this.redescribe(o.id, desc)) vNew.push(desc);
      if (was !== json) v.push(row);
      if (o.dentRev !== (this.dentsTold.get(o.id) ?? 0)) {
        dents.push(writeDents(o));
        this.dentsTold.set(o.id, o.dentRev);
      }
    };
    if (s.player.vehicle) addV(s.player.vehicle);
    for (const o of g.vehicleGrid.queryRadius(f.x, f.y, NET.reach.vehicles * M)) addV(o);
    for (const o of g.slots) if (o.player.vehicle) addV(o.player.vehicle);
    const vGone = [...this.knownV.keys()].filter((id) => !seenV.has(id));
    this.knownV = seenV;

    const n: NpcRow[] = [];
    const nNew: NpcNew[] = [];
    const seenN = new Map<number, string>();
    for (const o of g.npcGrid.queryRadius(f.x, f.y, NET.reach.people * M)) {
      if (!o.alive || seenN.has(o.id)) continue;
      const row = this.npcRow(o, s);
      const json = JSON.stringify(row);
      seenN.set(o.id, json);
      const was = this.knownN.get(o.id);
      const desc: NpcNew = [o.id, o.type.id, o.look, o.character, o.tag, o.owner];
      if (this.redescribe(o.id, desc)) nNew.push(desc);
      if (was !== json) n.push(row);
    }
    const nGone = [...this.knownN.keys()].filter((id) => !seenN.has(id));
    this.knownN = seenN;
    for (const id of [...vGone, ...nGone]) this.described.delete(id);
    for (const id of vGone) this.dentsTold.delete(id);

    const p: PlayerRow[] = [];
    const who: WhoRow[] = [];
    const here = new Set<number>();
    // what the others are, now and then (one new here, or a title chosen, at once)
    const due = this.count % NET.whoEvery === 0;
    for (const o of g.slots) {
      if (o === s || o.state === 'menu') continue;
      const h = o.player;
      const flags = (h.dead ? PF.dead : 0) | (h.moving ? PF.moving : 0) | (h.wantRun ? PF.running : 0) | (flingCode(h.fling) << PF_FLING_SHIFT);
      p.push([o.id, h.id, o.name, r1(h.x), r1(h.y), r3(h.angle), r1(h.z), h.vehicle?.id ?? 0, flags, h.indoor, iceCode(h.frost), o.icePlay ? 1 : 0, o.arsenal.held, o.tagTeam]);
      here.add(o.id);
      const told = this.whoTold.get(o.id);
      if (told && !due && told.title === o.title) continue;
      const pr = o.profile.read();
      const row: WhoRow = [o.id, o.title, pr.earned, pr.counts, pr.newest];
      const json = JSON.stringify(row);
      if (told?.json === json) continue;
      this.whoTold.set(o.id, { title: o.title, json });
      who.push(row);
    }
    // one who left is told again if they come back
    for (const id of this.whoTold.keys()) if (!here.has(id)) this.whoTold.delete(id);

    const k: PickupRow[] = [];
    const reach = NET.reach.pickups * M;
    for (const pk of g.pickups) {
      if (pk.owner && pk.owner !== s.id) continue;
      if (Math.abs(pk.x - f.x) > reach || Math.abs(pk.y - f.y) > reach) continue;
      k.push([pk.id, pk.def.id, r1(pk.x), r1(pk.y), pk.active ? 1 : 0, pk.tag]);
    }

    const { shots, bursts } = this.shots(g, f.x, f.y);

    const snap: Snapshot = {
      t: 'snap', time: r3(g.time), hour: r3(g.clock.hour), day: g.clock.day, ack,
      v, vNew, vGone, n, nNew, nGone, p, k, me: this.me(g, s),
      cues: [...news.cues, ...own], booms: news.booms, pops: news.pops,
    };
    if (lead !== null) snap.lead = lead;
    if (dents.length) snap.dents = dents;
    if (who.length) snap.who = who;
    if (shots.length) snap.shots = shots;
    if (bursts.length) snap.bursts = bursts;
    if (this.iceTold !== g.ice.rev) {
      this.iceTold = g.ice.rev;
      snap.ice = g.ice.list.map((o): IceRow => [o.id, r1(o.x), r1(o.y), r1(o.r), r3(o.born)]);
    }
    return snap;
  }

  /** The shots near the player not told yet, and where shots near them burst. */
  private shots(g: Game, x: number, y: number): { shots: ShotRow[]; bursts: BurstRow[] } {
    const reach = NET.reach.people * M;
    const shots: ShotRow[] = [];
    const bursts: BurstRow[] = [];
    if (!g.shots.list.length && !g.shots.ended.length && !this.shotsTold.size && !this.burstsTold.size) return { shots, bursts };
    const live = new Set<number>();
    for (const o of g.shots.list) {
      live.add(o.id);
      if (this.shotsTold.has(o.id) || Math.abs(o.x - x) > reach || Math.abs(o.y - y) > reach) continue;
      this.shotsTold.add(o.id);
      // where it is now, so its time is now (a browser flies it on from there by how late it heard)
      shots.push([o.id, o.def.id, r1(o.x), r1(o.y), r1(o.z), r1(o.vx), r1(o.vy), r1(o.vz), r3(g.time), o.by]);
    }
    const ended = new Set<number>();
    for (const e of g.shots.ended) {
      ended.add(e.id);
      if (this.burstsTold.has(e.id) || Math.abs(e.x - x) > reach || Math.abs(e.y - y) > reach) continue;
      this.burstsTold.add(e.id);
      bursts.push([e.id, r1(e.x), r1(e.y), r1(e.z), e.froze ? 1 : 0]);
    }
    for (const id of this.shotsTold) if (!live.has(id) && !ended.has(id)) this.shotsTold.delete(id);
    for (const id of this.burstsTold) if (!ended.has(id)) this.burstsTold.delete(id);
    return { shots, bursts };
  }

  /** True when `desc` differs from what this player was told (and remembers it). */
  private redescribe(id: number, desc: unknown[]): boolean {
    const key = JSON.stringify(desc);
    if (this.described.get(id) === key) return false;
    this.described.set(id, key);
    return true;
  }

  private npcRow(o: Npc, s: Slot): NpcRow {
    const flags =
      (Math.hypot(o.vx, o.vy) > 0.3 * M ? NF.moving : 0) | (o.fading ? NF.fading : 0) | (o.hails === s.id ? NF.hailsYou : 0) |
      (o.type.faction === 'police' ? NF.police : 0) | (Math.hypot(o.vx, o.vy) > 3 * M ? NF.running : 0) | (flingCode(o.fling) << NF_FLING_SHIFT);
    return [o.id, r1(o.x), r1(o.y), r3(o.angle), flags, o.vehicle?.id ?? 0, o.indoor, r1(o.z), iceCoarse(o.frost)];
  }

  /** The same object as last time (by reference): no need to send it. */
  private same(key: string, value: unknown): boolean {
    if (this.sent.get(key) === value) return true;
    this.sent.set(key, value);
    return false;
  }
  /** The same content as last time (by its JSON): no need to send it. */
  private sameJson(key: string, value: unknown): boolean {
    const json = JSON.stringify(value);
    if (this.sentJson.get(key) === json) return true;
    this.sentJson.set(key, json);
    return false;
  }

  private me(g: Game, s: Slot): Me {
    const h = s.player;
    const w = s.wanted;
    const q = s.quests.active;
    const mark = q ? s.quests.marker() : null;
    const d = s.dialog;
    const m = s.messages;
    const now = g.uiTime;
    const me: Me = {
      body: [h.id, r1(h.x), r1(h.y), r3(h.angle), r1(h.vx), r1(h.vy), r1(h.z), r1(h.vz), h.vehicle?.id ?? 0, flingCode(h.fling), r3(h.fling?.left ?? 0)],
      life: [Math.round(h.health), h.dead ? 1 : 0, r3(h.deadTime), r3(h.hurtFlash), r3(h.invuln), h.cash],
      frost: [iceCode(h.frost), r3(h.frost.immune)],
      arms: [s.arsenal.held, s.arsenal.load],
      ...(s.tagTeam ? { tag: g.freezeTag.score(s.id)! } : {}),
      indoor: h.indoor,
      down: [s.life.downKind, r3(s.life.respawnTimer)],
      wanted: [w.level, r3(w.heat), r3(w.unseen), w.seen ? 1 : 0, r3(w.hold), r3(w.bustProgress)],
      quest: q
        ? [q.def.id, q.index, r3(q.timer), Number.isFinite(q.left) ? r3(q.left) : -1, r3(q.stepTime), q.hint, Number.isFinite(q.legLeft) ? r3(q.legLeft) : -1, q.knocks, r3(q.warn), q.warnText, mark ? [r1(mark.x), r1(mark.y), r1(mark.radius), mark.kind] : null, s.quests.placeLabel()]
        : null,
      dialog: d.node && d.tree ? [d.tree.id, d.nodeId, Math.floor(d.shown), d.choices.map((c) => d.node!.choices?.indexOf(c) ?? -1)] : null,
      prompt: [s.interaction.prompt, r1(s.interaction.promptX), r1(s.interaction.promptY)],
      rings: [...s.interaction.rings],
      gps: s.gps.waypoint ? [r1(s.gps.waypoint.x), r1(s.gps.waypoint.y), 0] : null,
      street: s.gps.streetName,
      toasts: m.toasts.map((t) => [t.text, t.color, r3(now - t.born)]),
      pager: m.pager ? [m.pager.from, m.pager.text, r3(now - m.pager.born), m.pager.life] : null,
      banner: m.banner ? [m.banner.title, m.banner.subtitle, m.banner.color, r3(now - m.banner.born), m.banner.life, m.banner.detail] : null,
      homeCar: s.vehicleUse.homeCar?.alive ? s.vehicleUse.homeCar.id : 0,
    };
    if (q && !this.same('questDef', q.def)) me.questDef = q.def;
    if (!q) this.sent.delete('questDef');
    if (d.node && !this.same('node', d.node)) me.node = d.node;
    if (!d.node) this.sent.delete('node');
    if (!this.same('path', s.gps.path)) me.path = s.gps.path.map((pt) => [r1(pt.x), r1(pt.y)]);
    if (!this.same('intel', s.intel)) me.intel = s.intel;
    const completed = [...s.quests.completed];
    if (!this.sameJson('completed', completed)) me.completed = completed;
    if (!this.sameJson('flags', s.flags)) me.flags = s.flags;
    if (!this.sameJson('title', s.title)) me.title = s.title;
    // what the browser saves: a car bought or burnt out goes with the money it cost, in
    // the same snapshot; where the cars stand now and then is enough, and what changed of the stats
    const k = this.count++;
    const often = k % 60 === 0;
    // at once after an achievement: what the browser saves keeps it with the cash it paid
    if (k % NET.statsEvery === 0 || s.achievements.earned !== this.earnedTold) {
      this.earnedTold = s.achievements.earned;
      const stats = this.stats.tell(s.stats);
      if (stats) me.stats = stats;
    }
    if (!this.same('roster', s.garage.roster()) || often) {
      const garage = s.garage.snapshot();
      if (!this.sameJson('garage', garage)) me.garage = garage;
    }
    return me;
  }
}
