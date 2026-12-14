import { M, dist, rnd } from '../core/math';
import type { QuestAction, QuestDef } from '../data/quests';
import { makeBrain } from '../entities/Vehicle';
import type { Game } from '../Game';

type ActionOf<K extends QuestAction['do']> = Extract<QuestAction, { do: K }>;

/**
 * QUEST ACTION REGISTRY — what each `{ do: ... }` in quests.ts / dialogs.ts does
 * to the world. Add a function here to give quests (and later events) a new verb.
 */
export const QUEST_ACTIONS: { [K in QuestAction['do']]: (g: Game, a: ActionOf<K>, quest: QuestDef) => void } = {
  spawnVehicle(g, a) {
    const at = g.world.resolveAnchor(a.at);
    // make room: quest cars must not spawn inside ambient ones
    g.clearSpot(at.x, at.y);
    const v = g.spawnVehicle(a.vehicle, at.x, at.y, at.angle, { color: a.color, tag: a.tag });
    v.persistent = true;
  },
  spawnNpc(g, a) {
    const at = g.world.resolveAnchor(a.at);
    const count = a.count ?? 1;
    for (let i = 0; i < count; i++) {
      // loose huddle around the anchor
      const ang = (i / Math.max(1, count)) * Math.PI * 2 + (count > 1 ? 0.6 : 0),
        r = count > 1 ? rnd(1.6, 3.2) * M : 0;
      const n = g.spawnNpc(a.npc, at.x + Math.cos(ang) * r, at.y + Math.sin(ang) * r, { tag: a.tag, character: i === 0 ? a.character : undefined });
      n.hostile = !!a.hostile;
      // scripted people wait where they are put until the quest gives them a role
      if (n.brain === 'civilian' || n.brain === 'follower') n.brain = 'contact';
    }
  },
  spawnPickup(g, a) {
    const at = g.world.resolveAnchor(a.at);
    g.spawnPickup(a.pickup, at.x, at.y, { tag: a.tag });
  },
  ambush(g, a) {
    // hostile crews pull out of side streets around the player
    const p = g.playerTarget();
    const nav = g.world.nav;
    let made = 0;
    for (let tries = 0; tries < 40 && made < a.count; tries++) {
      const ang = rnd(0, Math.PI * 2),
        r = rnd(60, 95) * M;
      const hitEdge = nav.nearestEdge(p.x + Math.cos(ang) * r, p.y + Math.sin(ang) * r, 30 * M, (e) => e.road.cls !== 'track' && e.from.core && e.to.core);
      if (!hitEdge || dist(hitEdge.x, hitEdge.y, p.x, p.y) < 45 * M || g.camera.isVisible(hitEdge.x, hitEdge.y, 6 * M)) continue;
      const e = hitEdge.edge;
      const v = g.spawnVehicle(a.vehicle, hitEdge.x, hitEdge.y, Math.atan2(e.dirY, e.dirX), { tag: a.tag });
      v.driver = 'ai';
      v.driverType = v.def.driver;
      v.persistent = true;
      v.brain = makeBrain('pursuit', 'gang');
      v.brain.crewLeft = Math.max(1, v.def.crew.length);
      made++;
    }
  },
  setWanted(g, a) {
    g.wanted.setLevel(a.level, a.mode ?? 'set', a.hold ?? 0);
  },
  makeHostile(g, a) {
    for (const n of g.npcs) {
      if (n.tag !== a.tag || n.dead) continue;
      n.brain = 'hostile';
      n.hostile = true;
      // they still have to draw: a beat to dive for cover
      n.fireCooldown = Math.max(n.fireCooldown, rnd(1.3, 2.4));
    }
  },
  dismiss(g, a) {
    for (const n of g.npcs) {
      if (n.tag !== a.tag || n.dead) continue;
      if (n.vehicle) {
        const v = n.vehicle;
        v.passengers = v.passengers.filter((o) => o !== n);
        const q = g.world.pushOutOfBuildings(v.x - Math.sin(v.angle) * (v.halfW + 14), v.y + Math.cos(v.angle) * (v.halfW + 14), n.radius + 2);
        n.vehicle = null;
        n.place(q.x, q.y, v.angle);
      }
      n.tag = '';
      n.hostile = false;
      n.brain = 'civilian';
      n.state = 'walk';
      n.fading = true;
    }
  },
  follow(g, a) {
    for (const n of g.npcs) if (n.tag === a.tag && !n.dead) n.brain = 'follower';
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
    g.setTime(a.preset);
  },
  giveWeapon(g, a) {
    g.player.giveWeapon(a.weapon, a.ammo);
  },
  giveArmor(g, a) {
    g.player.armor = Math.max(g.player.armor, a.amount);
  },
  giveCash(g, a) {
    g.addCash(a.amount);
  },
};
