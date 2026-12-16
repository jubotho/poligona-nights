import { M, dist } from '../core/math';
import { TEXT } from '../data/text';
import type { Action, ActionOf, ActionVerb } from '../data/actions';
import { INSURANCE_FLAG, insuranceLeft } from './PlayerLife';
import { makeBrain } from '../entities/Vehicle';
import type { Npc } from '../entities/Npc';
import type { Game } from '../Game';

/**
 * ACTION REGISTRY — what each verb of `src/data/actions.ts` does to the game. Quests,
 * dialogs (and later world events and free conversations) all run through here: add
 * the verb to `Action`, then its function here, and every one of them can use it.
 */
export const ACTIONS: { [K in ActionVerb]: (g: Game, a: ActionOf<K>) => void } = {
  spawnVehicle(g, a) {
    const at = g.world.resolveAnchor(a.at);
    // make room: quest cars must not spawn inside ambient ones
    g.clearSpot(at.x, at.y);
    const v = g.spawnVehicle(a.vehicle, at.x, at.y, at.angle, { color: a.color, tag: a.tag });
    v.persistent = true;
    if (a.keys) v.playerOwned = true;
  },
  spawnNpc(g, a) {
    const at = g.world.resolveAnchor(a.at);
    const count = a.count ?? 1;
    for (let i = 0; i < count; i++) {
      // loose huddle around the anchor
      const ang = (i / Math.max(1, count)) * Math.PI * 2 + (count > 1 ? 0.6 : 0),
        r = count > 1 ? g.rng.range(1.6, 3.2) * M : 0;
      const n = g.spawnNpc(a.npc, at.x + Math.cos(ang) * r, at.y + Math.sin(ang) * r, { tag: a.tag, character: i === 0 ? a.character : undefined });
      // scripted people wait where they are put until the quest gives them a role
      if (n.brain === 'civilian' || n.brain === 'follower') n.brain = 'contact';
    }
  },
  spawnPickup(g, a) {
    const at = g.world.resolveAnchor(a.at);
    g.spawnPickup(a.pickup, at.x, at.y, { tag: a.tag });
  },
  chase(g, a) {
    // a crew's cars pull out of side streets around the player and tail them
    const p = g.playerTarget();
    const nav = g.world.nav;
    let made = 0;
    for (let tries = 0; tries < 40 && made < a.count; tries++) {
      const ang = g.rng.range(0, Math.PI * 2),
        r = g.rng.range(60, 95) * M;
      const hitEdge = nav.nearestEdge(p.x + Math.cos(ang) * r, p.y + Math.sin(ang) * r, 30 * M, (e) => e.road.cls !== 'track' && e.from.core && e.to.core);
      if (!hitEdge || dist(hitEdge.x, hitEdge.y, p.x, p.y) < 45 * M || g.camera.isVisible(hitEdge.x, hitEdge.y, 6 * M)) continue;
      const e = hitEdge.edge;
      const v = g.spawnVehicle(a.vehicle, hitEdge.x, hitEdge.y, Math.atan2(e.dirY, e.dirX), { tag: a.tag });
      v.driver = 'ai';
      v.driverType = v.def.driver;
      v.persistent = true;
      // nobody gets out: they only try to box the player in
      v.brain = makeBrain('pursuit', 'gang');
      made++;
    }
  },
  setWanted(g, a) {
    g.wanted.setLevel(a.level, a.mode ?? 'set', a.hold ?? 0);
  },
  dismiss(g, a) {
    for (const n of g.npcs) {
      if (n.tag !== a.tag) continue;
      stepOut(g, n);
      n.tag = '';
      n.brain = 'civilian';
      n.state = 'walk';
      n.fading = true;
    }
  },
  follow(g, a) {
    for (const n of g.npcs) if (n.tag === a.tag) n.brain = 'follower';
  },
  despawn(g, a) {
    for (const n of g.npcs) if (n.tag === a.tag) n.alive = false;
    for (const v of g.vehicles) if (v.tag === a.tag && v.driver !== 'player') v.alive = false;
    g.pickups = g.pickups.filter((pk) => pk.tag !== a.tag);
  },
  message(g, a) {
    g.messages.page(a.from, a.text);
  },
  setTime(g, a) {
    g.clock.jumpTo(a.phase);
  },
  giveCash(g, a) {
    g.addCash(a.amount);
  },
  intel(g, a) {
    const at = g.world.resolveAnchor(a.at);
    g.intel.push({ x: at.x, y: at.y, label: a.label });
    g.messages.notify(TEXT.notice.mapUpdated(a.label), '#28e0ff');
  },
  startQuest(g, a) {
    g.story.queueQuest(a.quest);
  },
  bonus(g, a) {
    g.quests.setBonus(a.quest, a.mult);
    g.messages.notify(TEXT.notice.payout(Math.round((a.mult - 1) * 100)), '#7ee081');
  },
  setFlag(g, a) {
    g.story.setTalkFlag(a.flag, a.value);
  },
  outcome() {
    // read by DialogSystem when the conversation ends; nothing changes in the world
  },
  giveVehicle(g, a) {
    const v = g.garage.give(a.vehicle, g.world.resolveAnchor(a.at), a.color);
    g.messages.notify(TEXT.notice.carBought(v.def.name), '#7ee081');
  },
  repairVehicle(g) {
    const v = g.vehicleUse.ownCar();
    if (!v) {
      g.messages.notify(TEXT.notice.noCar, '#ffc233');
      return;
    }
    v.health = v.def.health;
    v.onFire = false;
    v.fireTimer = 0;
    g.messages.notify(TEXT.notice.repaired(v.def.name), '#7ee081');
  },
  heal(g, a) {
    g.player.heal(a.amount);
    g.messages.notify(TEXT.notice.healed(a.amount), '#7ee081');
  },
  insure(g, a) {
    const times = insuranceLeft(g.flags) + a.times;
    g.flags[INSURANCE_FLAG] = times;
    g.messages.notify(TEXT.notice.insured(times), '#7ee081');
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
}

export function runAction(g: Game, a: Action): void {
  (ACTIONS[a.do] as (g: Game, a: Action) => void)(g, a);
}
