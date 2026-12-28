import type { Game } from '../Game';
import { M, dist } from '../core/math';
import { TEXT } from '../data/text';
import { TOWING as T } from '../data/towing';
import type { Vehicle } from '../entities/Vehicle';
import { freeSpotNear } from '../game/Garage';
import type { Slot } from '../game/Slot';
import type { Spot } from '../world/RoomPlacement';
import { backToTraffic, dispatch } from './dispatch';
import { Hitches } from './Hitches';
import { onItsWay, turnRound } from './Errands';
import { driveTraffic, holdSpeed, steerTo, unstick, weave } from './VehicleAI';

/**
 * The tow trucks (`TOWING`): now and then one comes for a car near a player, their own if they
 * left it on the carriageway. It stops beside it, waits a moment with its lamps flashing (its
 * owner may still run back), lifts it onto its bed (`Hitches`) and drives off; once nobody sees
 * it the car stands in the impound lot of that part of the city, and its owner pays to drive it
 * out (`collect`). A truck a player takes is theirs, with what is on it: left empty, it sets
 * the car down.
 */
export class TowTrucks {
  /** When the next one may come to each player (`Slot.id` → sim seconds). */
  private readonly next = new Map<number, number>();
  /** Cars standing in a lot, not paid for yet (ids). */
  private readonly held = new Set<number>();
  /** The lot of each square of the city that needed one. */
  private readonly lots = new Map<string, Spot | null>();
  /** When each truck set off (sim seconds). */
  private readonly since = new WeakMap<Vehicle, number>();
  private timer = 0;

  constructor(private readonly g: Game) {}

  update(dt: number): void {
    const g = this.g;
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.5;
    for (const id of this.next.keys()) if (!g.slot(id)) this.next.delete(id);
    if (this.held.size) for (const id of this.held) if (!g.vehicles.some((v) => v.id === id && v.alive && !v.wreck)) this.held.delete(id);
    for (const s of g.slots) {
      const at = this.next.get(s.id);
      if (at === undefined) this.next.set(s.id, g.time + g.rng.range(T.every[0], T.every[1]) * 0.5);
      else if (g.time >= at && s.state === 'playing') this.next.set(s.id, g.time + (this.send(s) ? g.rng.range(T.every[0], T.every[1]) : 4));
    }
  }

  /** What it costs this player to drive `v` away: 0 unless it stands in a lot. */
  fee(v: Vehicle): number {
    return this.held.has(v.id) ? T.fee : 0;
  }

  /** A player gets into a car: one that stood in a lot is paid for. */
  collect(v: Vehicle, s: Slot): void {
    if (!this.held.delete(v.id)) return;
    const pay = Math.min(T.fee, Math.floor(s.player.cash));
    if (pay > 0) s.addCash(-pay);
    s.messages.notify(TEXT.towing.paid(pay), '#ffc233');
  }

  private send(s: Slot): boolean {
    const g = this.g;
    let out = 0;
    const wanted = new Set<number>();
    for (const v of g.vehicles) {
      if (!v.alive || v.brain?.kind !== 'tow') continue;
      out++;
      wanted.add(v.brain.target);
    }
    if (out >= T.atOnce) return false;
    const car = this.badlyParked(s, wanted);
    const truck = car && dispatch(g, T.vehicle, 'tow', car.x, car.y, T.from);
    if (!truck) return false;
    truck.brain!.target = car.id;
    this.since.set(truck, g.time);
    return true;
  }

  /** A car for the truck: this player's own on the carriageway, else one parked by a kerb near them. */
  private badlyParked(s: Slot, wanted: Set<number>): Vehicle | null {
    const g = this.g;
    const f = s.focus();
    const free = (v: Vehicle | null): v is Vehicle => !!v && canTake(v) && !wanted.has(v.id) && !this.held.has(v.id);
    const use = s.vehicleUse;
    for (const v of [use.lastCar, use.homeCar, use.besideCar, ...s.garage.cars]) {
      if (!free(v) || v.parked || (v.owner && v.owner !== s.id) || g.time - v.lastUsed < T.own.after) continue;
      const d = dist(v.x, v.y, f.x, f.y);
      if (d > T.own.away * M && d < T.own.reach * M && beside(g, v, 0)) return v;
    }
    const near: Vehicle[] = [];
    for (const v of g.vehicleGrid.queryRadius(f.x, f.y, T.parked.reach * M)) {
      if (!free(v) || !v.parked || v.persistent || v.owner || v.playerOwned) continue;
      if (dist(v.x, v.y, f.x, f.y) > T.parked.near * M && beside(g, v, T.parked.kerb * M)) near.push(v);
    }
    return near.length ? near[Math.floor(g.rng.next() * near.length)]! : null;
  }

  /** One step of a truck's driver (from `TrafficSystem`, with the rest of the AI). */
  drive(v: Vehicle, dt: number): void {
    const g = this.g;
    const b = v.brain!;
    b.deployTimer += dt;
    if (b.state === 'leaving') return this.carry(v, dt);
    const car = this.find(b.target);
    // its owner came back, or it is gone: there is nothing to take
    if (!car || !fits(car) || (car.towedById && car.towedById !== v.id)) {
      backToTraffic(v);
      return;
    }
    if (b.state === 'deployed') {
      holdSpeed(v, 0);
      v.input.steer = 0;
      v.input.handbrake = true;
      if (b.deployTimer < T.before) return;
      if (!v.trailerId) {
        if (!g.hitches.load(v, car)) backToTraffic(v);
        return;
      }
      if (!g.hitches.aboard(v, car)) return;
      b.state = 'leaving';
      b.deployTimer = 0;
      b.edge = b.next = null;
      b.path.length = 0;
      v.input.handbrake = false;
      return;
    }
    // never there and nobody sees it: taken off the streets
    if (g.time - (this.since.get(v) ?? 0) > T.giveUp) {
      if (!g.anyoneSees(v.x, v.y, v.radius)) v.alive = false;
      else backToTraffic(v);
      // another comes for it at once, from somewhere else
      const s = this.ownerOf(car);
      if (s) this.next.set(s.id, g.time + 3);
      return;
    }
    // beside the car, on the side of the street's middle
    const by = beside(g, car, T.parked.kerb * M);
    if (!by) return backToTraffic(v);
    const left = dist(v.x, v.y, by.x, by.y);
    const seen = v.level === car.level && left < 120 * M && g.world.lineOfSight(v.x, v.y, by.x, by.y);
    // along the street, the way it comes: how far its bed still has to go to stand by the car, and how far aside it is
    const way = Math.cos(v.angle) * by.dirX + Math.sin(v.angle) * by.dirY < 0 ? -1 : 1;
    const dx = by.dirX * way,
      dy = by.dirY * way;
    const bed = Hitches.bed(v);
    const ahead = (by.x - bed.x) * dx + (by.y - bed.y) * dy,
      aside = Math.abs(-(by.x - v.x) * dy + (by.y - v.y) * dx);
    if (seen && Math.abs(ahead) < 2.5 * M && aside < 2 * M) {
      holdSpeed(v, 0);
      if (Math.abs(v.speed) > 0.5 * M) return;
      b.state = 'deployed';
      b.deployTimer = 0;
      const owner = this.ownerOf(car);
      if (owner) owner.messages.notify(TEXT.towing.comes(car.def.name), '#ff5a3c');
      return;
    }
    let want: number;
    if (seen && ahead > -1 * M && (left < 25 * M || (aside < 7 * M && Math.abs(Math.cos(v.angle) * by.dirX + Math.sin(v.angle) * by.dirY) > 0.7))) {
      // down a line past the car, not at a point beside it: it comes to stand along the street
      const on = Math.max(7 * M, Math.abs(v.speed) * 0.9);
      const along = (v.x - by.x) * dx + (v.y - by.y) * dy + on;
      const err = steerTo(v, by.x + dx * along, by.y + dy * along);
      want = v.def.maxSpeed * M * 0.4 * Math.max(0.3, 1 - Math.abs(err) * 0.6);
      b.path.length = 0;
    } else {
      // the long way through the one-way streets, as any car sent somewhere
      b.goalX = by.x;
      b.goalY = by.y;
      b.pace = 0.75;
      b.repath -= dt;
      const go = onItsWay(v, g);
      if (go === null) return holdSpeed(v, 0);
      if (turnRound(v, b, dt)) return;
      want = go;
    }
    if (seen) want = Math.min(want, Math.sqrt(2 * 3 * M * Math.max(0, left - 2 * M)) + 1.5 * M);
    want = weave(v, g, want);
    holdSpeed(v, want);
    unstick(v, g, dt, want > 1 * M);
  }

  /** Off with the car, as anyone drives; once nobody sees it, it has been to the lot. */
  private carry(v: Vehicle, dt: number): void {
    const g = this.g;
    const car = g.hitches.trailerOf(v);
    if (!car) return backToTraffic(v);
    driveTraffic(v, g, dt);
    const p = g.nearestPlayer(v.x, v.y);
    if (p && dist(p.x, p.y, v.x, v.y) < T.gone * M) return;
    if (g.anyoneSees(v.x, v.y, v.radius + 2 * M)) return;
    const owner = this.ownerOf(car);
    g.hitches.unload(v);
    v.alive = false;
    if (!owner) {
      g.traffic.remove(car);
      return;
    }
    const lot = this.lot(car.x, car.y);
    // no car park anywhere here: it is set down where it was let go
    if (!lot) return;
    const at = freeSpotNear(g, lot);
    g.clearSpot(at.x, at.y);
    car.place(at.x, at.y, at.angle);
    car.vx = car.vy = car.spin = 0;
    car.level = 0;
    car.parked = true;
    // it waits there however long
    car.persistent = true;
    this.held.add(car.id);
    owner.gps.waypoint = { x: at.x, y: at.y };
    owner.gps.reroute();
    owner.messages.notify(TEXT.towing.taken(car.def.name, g.world.streetNameAt(at.x, at.y), T.fee), '#ffc233');
  }

  /** Whose car it is: the player it belongs to, or who drove it last and left it. */
  private ownerOf(car: Vehicle): Slot | null {
    return this.g.slot(car.owner) ?? this.g.slots.find((s) => s.vehicleUse.lastCar === car) ?? null;
  }

  private find(id: number): Vehicle | null {
    for (const v of this.g.vehicles) if (v.id === id && v.alive) return v;
    return null;
  }

  /** The impound lot of the square of the city a point is in: always the same car park. */
  private lot(x: number, y: number): Spot | null {
    const side = T.lot.square * M;
    const cx = Math.floor(x / side),
      cy = Math.floor(y / side);
    const key = `${cx},${cy}`;
    const known = this.lots.get(key);
    if (known !== undefined) return known;
    const spots = this.g.traffic.spotsNear((cx + 0.5) * side, (cy + 0.5) * side, side / 2);
    // counted by cells of `round`, so a big car park costs no more than its places
    const r = T.lot.round * M;
    const cells = new Map<string, Spot[]>();
    for (const p of spots) {
      const k = `${Math.floor(p.x / r)},${Math.floor(p.y / r)}`;
      const list = cells.get(k);
      if (list) list.push(p);
      else cells.set(k, [p]);
    }
    let best: Spot[] = [];
    for (const list of cells.values()) if (list.length > best.length) best = list;
    const at = best[0] ?? null;
    this.lots.set(key, at);
    return at;
  }
}

/** It stands still, and may be taken. */
const canTake = (v: Vehicle): boolean => fits(v) && Math.abs(v.vx) + Math.abs(v.vy) < 1 * M;

/** Nobody is in it, it is no mission's, and it fits on the bed. */
function fits(v: Vehicle): boolean {
  const d = v.def;
  if (!v.alive || v.wreck || v.onFire || v.driver !== 'none' || v.tag || v.level !== 0 || v.trailerId || d.towed || d.tows) return false;
  if (d.bike || d.plane || d.bumper) return false;
  return d.length <= T.fits.length && d.mass <= T.fits.mass;
}

/**
 * Where a truck's bed stands to take `car`: beside it on the carriageway, towards the street's
 * middle, and the way the street runs.
 * Null when it stands further than `kerb` (px) off the carriageway.
 */
function beside(g: Game, car: Vehicle, kerb: number): { x: number; y: number; dirX: number; dirY: number } | null {
  const hit = g.world.nav.nearestEdge(car.x, car.y, 14 * M, (e) => e.traffic && e.road.level === 0);
  if (!hit) return null;
  const e = hit.edge;
  const half = e.road.width / 2;
  const across = -(car.x - e.from.x) * e.dirY + (car.y - e.from.y) * e.dirX;
  if (Math.abs(across) > half + kerb) return null;
  const side = across < 0 ? -1 : 1;
  const at = side * Math.max(-half + 1.4 * M, Math.min(half - 1.3 * M, Math.abs(across) - 2.8 * M));
  return { x: hit.x - e.dirY * at, y: hit.y + e.dirX * at, dirX: e.dirX, dirY: e.dirY };
}
