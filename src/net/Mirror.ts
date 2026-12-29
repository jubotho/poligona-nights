import { AudioSynth } from '../core/AudioSynth';
import { airOf } from '../entities/balloon';
import { flingOf } from '../entities/Fling';
import { readIce } from '../entities/frost';
import { InputManager } from '../core/InputManager';
import { M, Rng, angleDiff, angleLerp, lerp } from '../core/math';
import { LINE } from '../data/booths';
import type { DialogNode, DialogTree } from '../data/dialogs';
import { NET } from '../data/net';
import { getNpcType } from '../data/npcs';
import type { QuestDef } from '../data/quests';
import { getVehicle } from '../data/vehicles';
import { PICKUP_BY_ID } from '../data/world';
import type { Pickup } from '../entities/Entity';
import { Npc } from '../entities/Npc';
import { Player } from '../entities/Player';
import { Vehicle, makeBrain } from '../entities/Vehicle';
import type { Game } from '../Game';
import type { Slot } from '../game/Slot';
import { readDents } from './dentRow';
import { applyStatsTold } from './statsTold';
import { flingIn, levelIn, NF, NF_FLING_SHIFT, NF_LEVEL_SHIFT, PF, PF_AIR_SHIFT, PF_FLING_SHIFT, PF_LEVEL_SHIFT, VF, VF_LEVEL_SHIFT } from './protocol';
import type { Me, NpcRow, PlayerRow, Snapshot, VehicleRow, WhoRow } from './protocol';
import { VR } from './vehicleRow';

/** Where a thing was at a moment of the server's time. */
interface Sample {
  t: number;
  x: number;
  y: number;
  a: number;
  /** A plane's height and bank; a player's feet (NaN while they sit in something). */
  z: number;
  b: number;
}
type Moving = { x: number; y: number; angle: number; px: number; py: number; pangle: number; ox: number; oy: number; oa: number };

/** Ids a browser's own things start from, far above the server's. */
const OWN_IDS = 1_000_000_000;

/**
 * A browser's picture of the shared world, from the game server's snapshots: the cars,
 * people, pickups and other players around, and this player's own side (their hero, quest,
 * conversation, messages, GPS, police). Others are drawn `NET.interpDelay` in the past,
 * moving smoothly between the snapshots on either side; this player's own body is moved
 * ahead by `SharedClient` and only corrected from here. Nothing here decides anything.
 */
export class Mirror {
  private readonly vehicles = new Map<number, Vehicle>();
  private readonly npcs = new Map<number, Npc>();
  private readonly players = new Map<number, Slot>();
  private readonly track = new Map<Moving, Sample[]>();
  /** The server's last word on each car (a row not sent: as it was). */
  private readonly rows = new Map<Vehicle, VehicleRow>();
  /** Cars moved on ahead of the server here (`Prediction`), not drawn in the past. */
  readonly ahead = new Set<Vehicle>();
  /** Cars just handed back from `ahead`: they glide from where they were shown to the past. */
  private readonly released = new Map<Vehicle, { x: number; y: number; a: number }>();
  private readonly rng = new Rng(1);
  private quest: QuestDef | null = null;
  private node: DialogNode | null = null;
  /** Server time minus this browser's clock (seconds), as best told so far, and from how many snapshots. */
  private offset: number | null = null;
  private heard = 0;
  /** When the last snapshot came, and the guess before it was counted (a bunch counts once). */
  private heardAt = -Infinity;
  private before = 0;

  constructor(
    readonly g: Game,
    readonly me: Slot,
  ) {
    g.idsFrom(OWN_IDS);
    // a new Game fills the street of its own accord: here only the server's things stand
    g.vehicles.length = 0;
    g.npcs.length = 0;
    g.pickups = [];
    g.rebuildGrids();
  }

  /** The server's time now, as best this browser can tell. */
  serverNow(now: number): number {
    return now + (this.offset ?? 0);
  }

  vehicle(id: number): Vehicle | null {
    return id ? (this.vehicles.get(id) ?? null) : null;
  }

  /** What the server last said of this car, at the step it last played. */
  row(v: Vehicle): VehicleRow | undefined {
    return this.rows.get(v);
  }

  /** No longer moved on ahead: drawn in the past again, from where it was shown. */
  release(v: Vehicle): void {
    this.ahead.delete(v);
    this.released.set(v, { x: v.x + v.ox, y: v.y + v.oy, a: v.angle + v.oa });
  }

  apply(s: Snapshot, now: number): void {
    const g = this.g;
    const off = s.time - now;
    // each snapshot tells the server's time as of when it came. One that came late tells it
    // too early: taken at its word, everything drawn in the past would jump back by its
    // lateness. So the guess is an average (of them all at first, then over about a second),
    // and only a difference no lateness explains is taken at once
    if (this.offset === null || Math.abs(off - this.offset) > NET.clock.jump) {
      this.offset = this.before = off;
      this.heard = 1;
    } else {
      // held up together (a stall, then all at once): the one before told nothing this one does not tell better
      if (now - this.heardAt < NET.clock.bunch) this.offset = this.before;
      else this.heard++;
      this.before = this.offset;
      this.offset += (off - this.offset) * Math.max(NET.clock.follow, 1 / this.heard);
    }
    this.heardAt = now;
    g.time = s.time;
    // quietly: the server tells the part of the day that begins, as one of its lines
    g.clock.set(s.hour, true);
    g.clock.day = s.day;

    for (const [id, def, color, tag, owner, trailerId, towedById, radio] of s.vNew) {
      let v = this.vehicles.get(id);
      if (!v) {
        v = new Vehicle(id, getVehicle(def), color);
        this.vehicles.set(id, v);
        g.vehicles.push(v);
      }
      v.tag = tag;
      v.owner = owner;
      v.trailerId = trailerId || 0;
      v.towedById = towedById || 0;
      v.radio = radio ?? '';
    }
    // which car this player is in, before the rows: a car they leave or lose is one of the others again
    const mine = s.me.body[8];
    if ((this.me.player.vehicle?.id ?? 0) !== mine) this.me.player.vehicle = this.vehicle(mine);
    for (const row of s.v) this.vehicleRow(row, s.time);
    for (const row of s.dents ?? []) {
      const v = this.vehicles.get(row[0]!);
      if (!v) continue;
      v.dents = readDents(row);
      v.parts = row[2] ?? 0;
      v.dentRev = row[1]!;
    }
    for (const id of s.vGone) this.forget(this.vehicles, id);

    for (const [id, type, look, character, tag, owner] of s.nNew) {
      let n = this.npcs.get(id);
      if (!n) {
        n = new Npc(id, getNpcType(type), this.rng); // never stepped here: its brain only says what it is
        this.npcs.set(id, n);
        g.npcs.push(n);
      }
      Object.assign(n.look, look);
      n.character = character;
      n.tag = tag;
      n.owner = owner;
    }
    for (const row of s.n) this.npcRow(row, s.time);
    for (const id of s.nGone) this.forget(this.npcs, id);

    this.playerRows(s.p, s.time);
    if (s.who) this.whoRows(s.who);
    this.pickups(s);
    this.mine(s.me);
    // snowballs and frost: flown here from where they were fired, burst where the server says
    for (const [id, def, x, y, z, vx, vy, vz, born, by, level] of s.shots ?? []) g.shots.told(def, id, x, y, z, vx, vy, vz, born, by, level ?? 0);
    for (const [id, x, y, z, froze] of s.bursts ?? []) g.shots.toldEnd(id, x, y, z, !!froze);
    if (s.ice) g.ice.told(s.ice);
  }

  private forget<T extends Vehicle | Npc>(map: Map<number, T>, id: number): void {
    const o = map.get(id);
    if (!o || o === this.me.player.vehicle) return;
    o.alive = false;
    map.delete(id);
    this.track.delete(o);
    if (o instanceof Vehicle) {
      this.rows.delete(o);
      this.ahead.delete(o);
      this.released.delete(o);
    }
  }

  private sample(o: Moving, t: number, x: number, y: number, a: number, move = true, z = 0, b = 0): void {
    let list = this.track.get(o);
    if (!list) {
      this.track.set(o, (list = []));
      if (move) {
        o.x = o.px = x;
        o.y = o.py = y;
        o.angle = o.pangle = a;
      }
    }
    list.push({ t, x, y, a, z, b });
    if (list.length > 6) list.shift();
  }

  private vehicleRow(row: VehicleRow, t: number): void {
    const v = this.vehicles.get(row[VR.id]);
    if (!v) return;
    this.rows.set(v, row);
    const x = row[VR.x],
      y = row[VR.y],
      angle = row[VR.angle],
      f = row[VR.flags],
      driverSlot = row[VR.driverSlot];
    v.wreck = !!(f & VF.wreck);
    v.fallen = !!(f & VF.fallen);
    v.onFire = !!(f & VF.onFire);
    v.sirenOn = !!(f & VF.siren);
    v.braking = !!(f & VF.braking);
    v.input.handbrake = !!(f & VF.handbrake);
    v.hornTimer = f & VF.horn ? 0.3 : 0;
    v.parked = !!(f & VF.parked);
    v.playerOwned = !!(f & VF.playerOwned);
    v.persistent = !!(f & VF.persistent);
    v.driverSlot = driverSlot;
    v.driver = driverSlot ? 'player' : f & VF.ai ? 'ai' : 'none';
    const unit = f & VF.police ? 'police' : f & VF.crew ? 'gang' : null;
    if (!unit) v.brain = null;
    else if (v.brain?.faction !== unit) v.brain = makeBrain('pursuit', unit);
    v.health = row[VR.health];
    v.fire = f & VF.burning ? 1 : 0;
    const h = v.hose;
    if (h && !v.flight && driverSlot !== this.me.id) {
      // another's cannon, as told (the one this player drives is aimed here and put right by `Prediction`)
      h.on = !!(f & VF.spray);
      h.yaw = h.pyaw = h.wantYaw = row[VR.hoseYaw] ?? h.yaw;
      h.reach = h.wantReach = row[VR.hoseReach] ?? h.reach;
    }
    // a plane's height and bank (a fire engine's tail is its cannon)
    const z = v.flight ? (row[VR.flightZ] ?? 0) : 0,
      bank = v.flight ? (row[VR.bank] ?? 0) : 0;
    // the car this player drives is theirs to move (SharedClient): the rest follow the server
    if (v === this.me.player.vehicle) {
      this.track.delete(v);
      return;
    }
    // a car moved on ahead here (`Prediction`) is put where the server says by it, from its row
    if (this.ahead.has(v)) {
      this.sample(v, t, x, y, angle, false, z, bank);
      return;
    }
    // on a bridge's deck or under it, as the server says (a car moved on ahead here finds out itself: `Prediction`)
    v.level = levelIn(f, VF_LEVEL_SHIFT);
    v.input.throttle = f & VF.throttle ? 1 : f & VF.reverse ? -1 : 0;
    v.steerAngle = row[VR.steerAngle];
    v.skid = row[VR.skid];
    v.vx = row[VR.vx];
    v.vy = row[VR.vy];
    v.speed = v.vx * Math.cos(angle) + v.vy * Math.sin(angle);
    const fl = v.flight;
    if (fl) {
      fl.vz = row[VR.flightVz] ?? 0;
      fl.lever = row[VR.lever] ?? 0;
      v.input.pitch = row[VR.pitch] ?? 0;
    }
    this.sample(v, t, x, y, angle, true, z, bank);
  }

  private npcRow([id, x, y, angle, f, vehicleId, indoor, z, ice]: NpcRow, t: number): void {
    const n = this.npcs.get(id);
    if (!n) return;
    readIce(n.frost, ice ?? 0);
    n.fling = flingOf(flingIn(f, NF_FLING_SHIFT), 0);
    n.level = levelIn(f, NF_LEVEL_SHIFT);
    n.z = z ?? 0;
    n.fading = !!(f & NF.fading);
    n.armed = f & NF.armed ? 1 : 0;
    n.hails = f & NF.hailsYou ? this.me.id : 0;
    n.indoor = indoor;
    n.vehicle = this.vehicle(vehicleId);
    const moving = !!(f & NF.moving);
    n.vx = moving ? Math.cos(angle) * (f & NF.running ? 4 : 1.4) * 14 : 0;
    n.vy = moving ? Math.sin(angle) * (f & NF.running ? 4 : 1.4) * 14 : 0;
    this.sample(n, t, x, y, angle);
  }

  /** Every other player: a slot of their own here too, so they are drawn (and named) like this one. */
  private playerRows(rows: PlayerRow[], t: number): void {
    const seen = new Set<number>();
    for (const [slot, heroId, name, x, y, angle, z, vehicleId, f, indoor, ice, icePlay, held, team, ate] of rows) {
      seen.add(slot);
      let o = this.players.get(slot);
      if (!o || o.player.id !== heroId) {
        if (o) this.drop(o);
        o = this.g.addSlotAsIs({ input: new InputManager(null), audio: new AudioSynth(), name, id: slot });
        o.player = new Player(heroId);
        o.state = 'playing';
        this.players.set(slot, o);
        this.tellWho(o);
      }
      const h = o.player;
      o.name = name;
      h.z = z;
      h.dead = !!(f & PF.dead);
      h.moving = !!(f & PF.moving);
      h.wantRun = !!(f & PF.running);
      h.fling = flingOf(flingIn(f, PF_FLING_SHIFT), 0);
      h.level = levelIn(f, PF_LEVEL_SHIFT);
      h.air = airOf((f >> PF_AIR_SHIFT) & 3);
      h.indoor = indoor;
      h.vehicle = this.vehicle(vehicleId);
      readIce(h.frost, ice ?? 0);
      o.icePlay = !!icePlay;
      o.tagTeam = team ?? 0;
      o.eating.toldOf(ate ?? '');
      o.arsenal.held = held ?? o.arsenal.held;
      // sitting in something they have no height of their own: getting out of a plane is not a climb from the ground
      this.sample(h, t, x, y, angle, true, vehicleId ? NaN : z);
    }
    for (const [slot, o] of this.players) {
      if (seen.has(slot)) continue;
      this.drop(o);
      this.players.delete(slot);
      this.who.delete(slot);
      this.track.delete(o.player);
    }
  }

  /** What the other players are: told once and when it changes, kept by slot while they stay. */
  private readonly who = new Map<number, WhoRow>();

  private whoRows(rows: WhoRow[]): void {
    for (const row of rows) {
      this.who.set(row[0], row);
      const o = this.players.get(row[0]);
      if (o) this.tellWho(o);
    }
  }

  private tellWho(o: Slot): void {
    const row = this.who.get(o.id);
    o.title = row?.[1] ?? '';
    // their stats are not here: their profile is what was told
    o.profile.told = { earned: row?.[2] ?? 0, counts: row?.[3] ?? [], newest: row?.[4] ?? [] };
    o.wardrobe.told = row?.[5] ?? [];
  }

  private drop(o: Slot): void {
    const i = this.g.slots.indexOf(o);
    if (i >= 0 && o !== this.me) this.g.slots.splice(i, 1);
    this.track.delete(o.player);
  }

  private pickups(s: Snapshot): void {
    const g = this.g;
    const keep: Pickup[] = [];
    const had = new Map(g.pickups.map((pk) => [pk.id, pk]));
    for (const [id, def, x, y, active, tag] of s.k) {
      const d = PICKUP_BY_ID[def];
      if (!d) continue;
      const pk = had.get(id) ?? { id, def: d, x, y, tag, active: true, respawnAt: Infinity, expiresAt: Infinity, amount: 0, born: g.time, owner: 0 };
      if (!pk.active && active) pk.born = g.time;
      pk.active = !!active;
      pk.tag = tag;
      keep.push(pk);
    }
    g.pickups = keep;
  }

  /** This player's own side, as the server keeps it. */
  private mine(m: Me): void {
    const s = this.me;
    const g = this.g;
    const h = s.player;
    const [heroId, , , , , , z, vz] = m.body;
    if (h.id !== heroId) {
      // a new hero (the server put this player at the start): take it as it is
      const fresh = new Player(heroId);
      fresh.lookYaw = h.lookYaw;
      fresh.lookPitch = h.lookPitch;
      s.player = fresh;
    }
    const p = s.player;
    if (!p.vehicle) {
      p.z = z;
      p.vz = vz;
      p.air = airOf(m.body[12]);
      p.fling = flingOf(m.body[9], m.body[10]);
    }
    [p.health, , p.deadTime, p.hurtFlash, p.invuln, p.cash] = m.life;
    p.dead = !!m.life[1];
    p.indoor = m.indoor;
    readIce(p.frost, m.frost[0]);
    p.frost.immune = m.frost[1];
    s.eating.toldMine(m.ate ?? []);
    s.arsenal.held = m.arms[0];
    s.tagScore = m.tag ?? null;
    s.tagTeam = m.tag?.[0] ?? 0;
    s.arsenal.loads[m.arms[0]] = m.arms[1];
    s.life.downKind = m.down[0] as typeof s.life.downKind;
    s.life.respawnTimer = m.down[1];
    const w = s.wanted;
    [w.level, w.heat, w.unseen, , w.hold, w.bustProgress] = m.wanted;
    w.seen = !!m.wanted[3];

    if (m.questDef) this.quest = m.questDef;
    const q = m.quest;
    if (q && this.quest?.id === q[0]) {
      s.quests.active = { def: this.quest, index: q[1], timer: q[2], left: q[3] < 0 ? Infinity : q[3], stepTime: q[4], done: false, hint: q[5], visited: [], started: false, over: 0, strikes: 0, facts: [], eased: false, lost: false, legLeft: q[6] < 0 ? Infinity : q[6], knocks: q[7], warn: q[8], warnText: q[9], told: { marker: q[10] && { x: q[10][0], y: q[10][1], radius: q[10][2], kind: q[10][3] }, place: q[11] } };
    } else s.quests.active = null;

    if (m.node) this.node = m.node;
    const d = s.dialog;
    const dl = m.dialog;
    if (dl && this.node) {
      const [treeId, nodeId, shown, offered] = dl;
      const node = this.node;
      if (d.tree?.id !== treeId || d.nodeId !== nodeId) {
        d.tree = { id: treeId, start: nodeId, nodes: { [nodeId]: node } } satisfies DialogTree;
        d.nodeId = nodeId;
        d.hover = -1;
      }
      d.node = node;
      d.shown = shown;
      d.choices = offered.map((i) => node.choices?.[i]).filter((c) => !!c);
    } else {
      d.node = null;
      d.tree = null;
      d.choices = [];
    }

    const it = s.interaction;
    [it.prompt, it.promptX, it.promptY] = m.prompt;
    it.rings.clear();
    for (const r of m.rings) it.rings.add(r);
    // out of the line at its other booth: facing it, as the server turned them (the look is this page's own)
    const went = !m.jump && s.line.jump ? g.booths.find((b) => b.id === s.line.jump!.to) : null;
    if (went && Math.hypot(m.body[1] - went.x, m.body[2] - went.y) < LINE.reach * M) {
      s.player.lookYaw = went.angle + Math.PI;
      s.player.lookPitch = 0;
    }
    s.line.jump = m.jump ? { from: m.jump[0], to: m.jump[1], t: m.jump[2] } : null;
    s.gps.waypoint = m.gps ? { x: m.gps[0], y: m.gps[1] } : null;
    s.gps.streetName = m.street;
    if (m.path) s.gps.path = m.path.map(([x, y]) => ({ x, y }));

    const msg = s.messages;
    const now = g.uiTime;
    // the server's lines, then this page's own (the view, the sound, the line itself)
    const own = msg.toasts.filter((t) => !t.told && now - t.born < 6);
    msg.toasts = [...m.toasts.map(([text, color, age]) => ({ text, color, born: now - age, told: true })), ...own].slice(-4);
    const pagerNew = !!m.pager && (!msg.pager || msg.pager.text !== m.pager[1]);
    msg.pager = m.pager ? { from: m.pager[0], text: m.pager[1], born: now - m.pager[2], life: m.pager[3] } : null;
    if (pagerNew) s.audio.pager();
    msg.banner = m.banner ? { title: m.banner[0], subtitle: m.banner[1], detail: m.banner[5], color: m.banner[2], born: now - m.banner[3], life: m.banner[4], art: m.banner[6] ?? '', show: m.banner[7] ?? '' } : null;

    s.vehicleUse.homeCar = this.vehicle(m.homeCar);
    if (m.completed) s.quests.completed = new Set(m.completed);
    if (m.flags) s.flags = m.flags;
    if (m.issue) g.issue = m.issue;
    if (m.city) g.city.state = m.city;
    // what they wear thaws them here as it does on the server (`Prediction` runs their hero on ahead)
    s.arsenal.wear();
    if (m.title !== undefined) s.title = m.title;
    if (m.stats) s.stats = applyStatsTold(s.stats, m.stats);
    if (m.garage) s.garage.told = m.garage;
    if (m.safe !== undefined) s.home.safe = m.safe;
    if (m.intel) s.intel = m.intel;
  }

  /** Each rendered frame: put everyone else where they were `NET.interpDelay` ago. */
  place(now: number, dt: number): void {
    const t = this.serverNow(now) - NET.interpDelay;
    const mine = this.me.player.vehicle;
    for (const [o, list] of this.track) {
      if (o === mine || this.ahead.has(o as Vehicle)) continue;
      let a = list[0]!,
        b = a;
      for (const smp of list) {
        if (smp.t <= t) a = smp;
        if (smp.t >= t) {
          b = smp;
          break;
        }
        b = smp;
      }
      const k = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 1;
      o.x = o.px = lerp(a.x, b.x, k);
      o.y = o.py = lerp(a.y, b.y, k);
      o.angle = o.pangle = angleLerp(a.a, b.a, k);
      const f = (o as Vehicle).flight;
      if (f) {
        f.z = f.pz = lerp(a.z, b.z, k);
        f.bank = f.pbank = lerp(a.b, b.b, k);
      }
      // a player's feet, up on a bubble or a parachute
      else if (o instanceof Player && !o.vehicle && !Number.isNaN(b.z)) o.z = o.pz = Number.isNaN(a.z) ? b.z : lerp(a.z, b.z, k);
      const was = this.released.get(o as Vehicle);
      if (was) {
        this.released.delete(o as Vehicle);
        // a change of time, not of place: it glides however fast the car goes
        const near = Math.hypot(was.x - o.x, was.y - o.y) < NET.handoffSnap * M;
        o.ox = near ? was.x - o.x : 0;
        o.oy = near ? was.y - o.y : 0;
        o.oa = near ? angleDiff(o.angle, was.a) : 0;
      }
    }
    // legs swing for those who walk; the riders sit where their car is
    for (const n of this.npcs.values()) {
      if (n.vx !== 0 || n.vy !== 0) n.walkPhase += dt * (Math.hypot(n.vx, n.vy) > 30 ? 11 : 7.5);
      if (n.vehicle) {
        n.place(n.vehicle.x, n.vehicle.y, n.vehicle.angle);
        n.level = n.vehicle.level;
      }
    }
    for (const o of this.players.values()) {
      const h = o.player;
      if (h.moving) h.walkPhase += dt * (h.wantRun ? 11 : 7.5);
      if (h.vehicle) {
        h.place(h.vehicle.x, h.vehicle.y, h.vehicle.angle);
        h.level = h.vehicle.level;
      }
    }
  }
}
