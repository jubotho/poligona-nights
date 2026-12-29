import { M, dist } from '../core/math';
import { TEXT } from '../data/text';
import { INSURANCE, ITEM_BY_ID } from '../data/items';
import type { Action, ActionOf, ActionVerb } from '../data/actions';
import { letGoPerson, ownedBy } from '../entities/ownership';
import { makeBrain } from '../entities/Vehicle';
import { clearDents } from '../systems/Dents';
import { clearParts } from '../systems/CarParts';
import { sendCar } from '../systems/Errands';
import { isHidden, outOfHiding, scatter, toBeFound } from '../world/OpenSpots';
import type { Npc } from '../entities/Npc';
import type { Game } from '../Game';
import type { Slot } from './Slot';

/** Things scattered by `spawnPickup` with `count`: how far round the spot when it gives no `spread`, and how far from each other at least (m). */
const SCATTER = { spread: 25, apart: 4 };
/** People a story puts in the world stand at least this far from each other (m), unless they come as one group (`count`). */
const PEOPLE_APART = 5;

/**
 * ACTION REGISTRY — what each verb of `src/data/actions.ts` does to the game. Quests,
 * dialogs (and later world events and free conversations) all run through here: add
 * the verb to `Action`, then its function here, and every one of them can use it.
 * A verb runs for one player (`s`, whose quest or conversation it is): what it puts in
 * the world is theirs (`owner`), and it touches only what is theirs.
 */
export const ACTIONS: { [K in ActionVerb]: (s: Slot, a: ActionOf<K>) => void } = {
  spawnVehicle(s, a) {
    const at = s.g.world.resolveAnchor(a.at);
    // make room: quest cars must not spawn inside ambient ones
    s.g.clearSpot(at.x, at.y);
    const v = s.g.spawnVehicle(a.vehicle, at.x, at.y, at.angle, { color: a.color, tag: a.tag, owner: s.id });
    v.persistent = true;
    // another player's car of the same quest may stand there already: beside it, not in it
    const side = { x: -Math.sin(at.angle), y: Math.cos(at.angle) };
    for (let k = 1; k <= 6 && s.g.vehicles.some((o) => o !== v && o.alive && o.persistent && dist(o.x, o.y, v.x, v.y) < o.radius + v.radius); k++) {
      const off = Math.ceil(k / 2) * 2.2 * v.radius * (k % 2 ? 1 : -1);
      v.place(at.x + side.x * off, at.y + side.y * off, at.angle);
    }
    if (a.keys) v.playerOwned = true;
  },
  drive(s, a) {
    const v = s.g.vehicles.find((o) => o.alive && !o.wreck && o.tag === a.tag && ownedBy(o, s) && o.driverSlot === 0);
    if (!v) return;
    const to = s.g.world.resolveAnchor(a.to);
    sendCar(v, to.x, to.y, a.pace ?? 1, !!a.wait, !!a.lineUp);
  },
  spawnNpc(s, a) {
    const w = s.g.world;
    const anchor = w.resolveAnchor(a.at);
    // wherever the story says, nobody waits in a tree or in bushes
    const at = { ...anchor, ...outOfHiding(w, anchor.x, anchor.y) };
    // spots asked for round one place often come to the same stretch of pavement: someone of
    // this player's story stands there already, so this one stands a few steps along it
    // (a group that comes together keeps to its spot)
    const taken = (x: number, y: number): boolean => s.g.npcs.some((o) => o.alive && o.tag !== a.tag && ownedBy(o, s) && dist(o.x, o.y, x, y) < PEOPLE_APART * M);
    for (let k = 1; k <= 8 && (a.count ?? 1) === 1 && taken(at.x, at.y); k++) {
      const off = Math.ceil(k / 2) * PEOPLE_APART * M * (k % 2 ? 1 : -1);
      const x = at.x - Math.sin(at.angle) * off,
        y = at.y + Math.cos(at.angle) * off;
      if (!isHidden(w, x, y) && !taken(x, y)) Object.assign(at, { x, y });
    }
    const count = a.count ?? 1;
    for (let i = 0; i < count; i++) {
      // loose huddle around the anchor
      const ang = (i / Math.max(1, count)) * Math.PI * 2 + (count > 1 ? 0.6 : 0),
        r = count > 1 ? s.g.rng.range(1.6, 3.2) * M : 0;
      const n = s.g.spawnNpc(a.npc, at.x + Math.cos(ang) * r, at.y + Math.sin(ang) * r, { tag: a.tag, character: i === 0 ? a.character : undefined, owner: s.id });
      // scripted people wait where they are put until the quest gives them a role
      if (n.brain === 'civilian' || n.brain === 'follower') n.brain = 'contact';
    }
  },
  spawnPickup(s, a) {
    const w = s.g.world;
    const at = w.resolveAnchor(a.at);
    const count = a.count ?? 1;
    // what is to be found is always in the open and easily come to (`world/OpenSpots.ts`)
    const lie = count > 1 ? scatter(w, at.x, at.y, a.spread ?? SCATTER.spread, count, SCATTER.apart, s.g.rng) : [toBeFound(w, at.x, at.y)];
    for (const p of lie) s.g.spawnPickup(a.pickup, p.x, p.y, { tag: a.tag, owner: s.id });
  },
  chase(s, a) {
    // a crew's cars pull out of side streets around the player and tail them
    const p = s.playerTarget();
    const nav = s.g.world.nav;
    let made = 0;
    for (let tries = 0; tries < 40 && made < a.count; tries++) {
      const ang = s.g.rng.range(0, Math.PI * 2),
        r = s.g.rng.range(60, 95) * M;
      const hitEdge = nav.nearestEdge(p.x + Math.cos(ang) * r, p.y + Math.sin(ang) * r, 30 * M, (e) => e.road.cls !== 'track' && e.from.core && e.to.core);
      if (!hitEdge || dist(hitEdge.x, hitEdge.y, p.x, p.y) < 45 * M || s.g.anyoneSees(hitEdge.x, hitEdge.y, 6 * M)) continue;
      const e = hitEdge.edge;
      const v = s.g.spawnVehicle(a.vehicle, hitEdge.x, hitEdge.y, Math.atan2(e.dirY, e.dirX), { tag: a.tag, owner: s.id, level: e.road.level });
      v.driver = 'ai';
      v.driverType = v.def.driver;
      v.persistent = true;
      // nobody gets out: they only try to box the player in
      v.brain = makeBrain('pursuit', 'gang');
      made++;
    }
  },
  setWanted(s, a) {
    s.wanted.setLevel(a.level, a.mode ?? 'set', a.hold ?? 0);
  },
  dismiss(s, a) {
    for (const n of s.g.npcs) {
      if (n.tag !== a.tag || !ownedBy(n, s)) continue;
      stepOut(s.g, n);
      letGoPerson(n);
      n.state = 'walk';
    }
  },
  follow(s, a) {
    for (const n of s.g.npcs) if (n.tag === a.tag && ownedBy(n, s)) n.brain = 'follower';
  },
  chipIn(s, a) {
    s.g.city.promise(s, a.n ?? 1);
  },
  runAway(s, a) {
    for (const n of s.g.npcs) {
      if (n.tag !== a.tag || !ownedBy(n, s)) continue;
      stepOut(s.g, n);
      n.brain = 'runaway';
      n.homeX = n.x;
      n.homeY = n.y;
    }
  },
  walk(s, a) {
    const to = s.g.world.resolveAnchor(a.to);
    for (const n of s.g.npcs) {
      if (n.tag !== a.tag || !ownedBy(n, s)) continue;
      stepOut(s.g, n);
      n.brain = 'walker';
      n.goalX = to.x;
      n.goalY = to.y;
      n.goalPace = a.pace ?? 1;
      n.pathTimer = 0;
    }
  },
  stay(s, a) {
    for (const n of s.g.npcs) {
      if (n.tag !== a.tag || !ownedBy(n, s)) continue;
      n.brain = 'contact';
      n.state = 'idle';
    }
  },
  despawn(s, a) {
    for (const n of s.g.npcs) {
      if (n.tag !== a.tag || !ownedBy(n, s)) continue;
      stepOut(s.g, n); // leaves no one in a car's seat
      n.alive = false;
    }
    for (const v of s.g.vehicles) if (v.tag === a.tag && ownedBy(v, s) && v.driver !== 'player') v.alive = false;
    s.g.pickups = s.g.pickups.filter((pk) => pk.tag !== a.tag || !ownedBy(pk, s));
  },
  ignite(s, a) {
    const v = s.g.vehicles.find((o) => o.alive && !o.wreck && o.tag === a.tag && ownedBy(o, s));
    if (!v) return;
    if (!v.onFire) v.damage(v.health + 1, false);
    if (a.seconds !== undefined) v.fireTimer = a.seconds;
    for (const o of s.g.inCar(v)) o.messages.notify(TEXT.notice.fire(o.input.touch), '#ff4d5e');
  },
  lift(s, a) {
    const truck = s.driving;
    const car = s.g.vehicles.find((o) => o.alive && !o.wreck && o.tag === a.tag && ownedBy(o, s));
    if (truck && car && car !== truck && car.driver === 'none') s.g.hitches.load(truck, car);
  },
  setDown(s, a) {
    const car = s.g.vehicles.find((o) => o.alive && o.tag === a.tag && ownedBy(o, s));
    if (car) s.g.hitches.putDown(car);
  },
  message(s, a) {
    s.messages.page(a.from, a.text);
  },
  setTime(s, a) {
    s.g.clock.jumpTo(a.phase);
  },
  giveCash(s, a) {
    s.addCash(a.amount);
  },
  intel(s, a) {
    const at = s.g.world.resolveAnchor(a.at);
    s.intel.push({ x: at.x, y: at.y, label: a.label });
    s.messages.notify(TEXT.notice.mapUpdated(a.label), '#28e0ff');
  },
  startQuest(s, a) {
    s.story.queueQuest(a.quest);
  },
  bonus(s, a) {
    s.quests.setBonus(a.quest, a.mult);
    s.messages.notify(TEXT.notice.payout(Math.round((a.mult - 1) * 100)), '#7ee081');
  },
  setFlag(s, a) {
    s.story.setTalkFlag(a.flag, a.value);
  },
  note(s, a) {
    s.quests.note(a.fact);
  },
  outcome() {
    // read by DialogSystem when the conversation ends; nothing changes in the world
  },
  giveVehicle(s, a) {
    const v = s.garage.give(a.vehicle, s.g.world.resolveAnchor(a.at), a.color);
    s.messages.notify(a.where ? TEXT.notice.carWaits(v.def.name, a.where) : TEXT.notice.carBought(v.def.name), '#7ee081');
  },
  repairVehicle(s) {
    const v = s.vehicleUse.ownCar();
    if (!v) {
      s.messages.notify(TEXT.notice.noCar, '#ffc233');
      return;
    }
    v.health = v.def.health;
    v.onFire = false;
    v.fireTimer = 0;
    clearDents(v);
    clearParts(v);
    s.messages.notify(TEXT.notice.repaired(v.def.name), '#7ee081');
  },
  heal(s, a) {
    s.player.heal(a.amount);
    s.messages.notify(TEXT.notice.healed(a.amount), '#7ee081');
  },
  giveItem(s, a) {
    const d = ITEM_BY_ID.get(a.id);
    if (!d) return;
    // a thrower goes into the hand, loaded (one they have already too)
    if (d.kind === 'thrower') {
      s.arsenal.give(d.id);
      return;
    }
    s.inventory.add(d.id, a.n ?? 1);
    s.arsenal.wear();
    // something new to wear is put on at once
    if (d.kind === 'wear') s.wardrobe.putOn(d.id);
    s.messages.notify(TEXT.inventory.got(d.name), '#ffb37a');
  },
  lineDial(s, a) {
    s.line.dial(a.to);
  },
  lineMissions(s) {
    s.line.askMissions();
  },
  safePut(s, a) {
    s.home.put(a.amount);
  },
  safeTake(s, a) {
    s.home.take(a.amount);
  },
  insure(s, a) {
    s.inventory.add(INSURANCE, a.times);
    s.messages.notify(TEXT.notice.insured(s.inventory.count(INSURANCE)), '#7ee081');
  },
};

/** Someone riding with the player climbs out beside the car. */
export function stepOut(g: Game, n: Npc): void {
  const v = n.vehicle;
  if (!v) return;
  v.passengers = v.passengers.filter((o) => o !== n);
  const q = g.world.pushOutOfBuildings(v.x - Math.sin(v.angle) * (v.halfW + 14), v.y + Math.cos(v.angle) * (v.halfW + 14), n.radius + 2);
  n.vehicle = null;
  n.place(q.x, q.y, v.angle);
  n.level = g.world.decks.beside(v.level, q.x, q.y);
}

/** Run a verb for one player (`s`): the quest, dialog or event it comes from is theirs. */
export function runAction(s: Slot, a: Action): void {
  (ACTIONS[a.do] as (s: Slot, a: Action) => void)(s, a);
}
