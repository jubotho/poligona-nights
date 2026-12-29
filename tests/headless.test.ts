// The simulation runs with no browser: the game server will run this same `Game` in
// Node, fed with commands from the network. Nothing here may need a window, a canvas,
// Web Audio or the 3D view.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M, dist } from '../src/core/math';
import { BOOTH } from '../src/data/booths';
import { QUESTS } from '../src/data/quests';
import { TEXT } from '../src/data/text';
import { getCharacter } from '../src/data/characters';
import { ARREST } from '../src/data/wanted';
import { WORLD_CONFIG } from '../src/data/world';
import type { StoryQuestDef } from '../src/data/quests';
import { Game } from '../src/Game';
import type { Slot } from '../src/game/Slot';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

function headlessWorld(seed: number): Game {
  const file = fileURLToPath(new URL('../data/map/osm.json', import.meta.url));
  const world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');
  return new Game(world, new AudioSynth(), seed);
}

/** A player with no browser: commands from nowhere (the network, later), sound into nothing. */
const join = (g: Game): Slot => g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });

function headlessGame(seed: number): { g: Game; me: Slot } {
  const g = headlessWorld(seed);
  return { g, me: join(g) };
}

/** Run the world for `seconds` of simulation while every player holds the throttle. */
function run(g: Game, seconds: number): void {
  for (const s of g.slots) {
    s.state = 'playing';
    s.input.hold('up');
  }
  for (let i = 0; i < seconds * 60; i++) {
    g.step(1 / 60);
    for (const s of g.slots) s.input.endFrame();
  }
}

/** Drive with the throttle held for `seconds` of simulation; where the player ends up. */
function drive(game: { g: Game; me: Slot }, seconds: number): { x: number; y: number; cars: number } {
  run(game.g, seconds);
  return { x: game.me.player.x, y: game.me.player.y, cars: game.g.vehicles.length };
}

/** Moving ambient cars within `r` of a point. */
const trafficNear = (g: Game, x: number, y: number, r: number): number =>
  g.vehicles.filter((v) => v.alive && v.brain?.kind === 'traffic' && dist(v.x, v.y, x, y) < r).length;

describe('the GPS', () => {
  /** How many routes were looked for while `fn` ran. */
  function searches(g: Game, fn: () => void): number {
    const nav = g.world.nav;
    const search = nav.search.bind(nav);
    let n = 0;
    nav.search = (...a: Parameters<typeof search>) => {
      n++;
      return search(...a);
    };
    fn();
    nav.search = search;
    return n;
  }
  const steps = (g: Game, n: number): void => {
    for (let i = 0; i < n; i++) g.step(1 / 60);
  };

  it('looks for a route once and keeps it while the player follows it; leaving it, or a new end, looks again', () => {
    const { g, me } = headlessGame(3);
    me.state = 'playing';
    const p = me.player;
    const car = p.vehicle!;
    const put = (x: number, y: number): void => {
      car.place(x, y, car.angle);
      car.vx = car.vy = 0;
      p.place(x, y, p.angle);
    };
    // somewhere a good way off, by road
    const nav = g.world.nav;
    const from = nav.nearestCore(p.x, p.y)!;
    const far = [...nav.nodes].filter((n) => n.core).sort((a, b) => dist(b.x, b.y, from.x, from.y) - dist(a.x, a.y, from.x, from.y))[40]!;
    let asked = searches(g, () => {
      me.gps.toggleWaypoint(far.x, far.y, 0);
      steps(g, 240);
    });
    expect(asked).toBe(1);
    const path = me.gps.path;
    expect(path.length).toBeGreaterThan(10);
    expect(dist(path[0]!.x, path[0]!.y, p.x, p.y)).toBeLessThan(40 * M);
    expect(dist(path[path.length - 1]!.x, path[path.length - 1]!.y, far.x, far.y)).toBeLessThan(1 * M);

    // carried along the route: it only gets shorter, nothing is looked for
    const along = path[6]!;
    asked = searches(g, () => {
      put(along.x, along.y);
      steps(g, 120);
    });
    expect(asked).toBe(0);
    expect(me.gps.path.length).toBeLessThan(path.length);
    expect(me.gps.path.length).toBeGreaterThan(2);
    expect(dist(me.gps.path[0]!.x, me.gps.path[0]!.y, p.x, p.y)).toBeLessThan(40 * M);

    // put down well off the route: a new one, from there
    const off = [...nav.nodes].filter((n) => n.core && me.gps.path.every((q) => dist(q.x, q.y, n.x, n.y) > 150 * M))[0]!;
    asked = searches(g, () => {
      put(off.x, off.y);
      steps(g, 240);
    });
    expect(asked).toBe(1);
    expect(dist(me.gps.path[0]!.x, me.gps.path[0]!.y, off.x, off.y)).toBeLessThan(40 * M);

    // a new end: the old route is gone at once, the new one comes
    const other = [...nav.nodes].filter((n) => n.core && dist(n.x, n.y, far.x, far.y) > 600 * M && dist(n.x, n.y, p.x, p.y) > 600 * M)[0]!;
    me.gps.toggleWaypoint(other.x, other.y, 0);
    steps(g, 240);
    const end = me.gps.path[me.gps.path.length - 1]!;
    expect(dist(end.x, end.y, other.x, other.y)).toBeLessThan(1 * M);
  });

  it('never spends more than the step\'s allowance on routes, however many players ask', () => {
    const g = headlessWorld(5);
    const players = [join(g), join(g), join(g), join(g)];
    const nav = g.world.nav;
    let most = 0;
    const search = nav.search.bind(nav);
    const jobs: ReturnType<typeof search>[] = [];
    nav.search = (...a: Parameters<typeof search>) => {
      const job = search(...a);
      jobs.push(job);
      return job;
    };
    const far = [...nav.nodes].filter((n) => n.core);
    players.forEach((s, i) => {
      s.state = 'playing';
      const to = far[(i * 977 + 13) % far.length]!;
      s.gps.toggleWaypoint(to.x, to.y, 0);
    });
    let before = 0;
    for (let i = 0; i < 600; i++) {
      g.step(1 / 60);
      const now = jobs.reduce((a, j) => a + j.expanded, 0);
      most = Math.max(most, now - before);
      before = now;
    }
    // each asks at once for a little, then all share the step's allowance
    expect(most).toBeLessThanOrEqual(WORLD_CONFIG.routes.perStep + players.length * WORLD_CONFIG.routes.atOnce);
    for (const s of players) expect(s.gps.path.length).toBeGreaterThan(1);
  });
});

describe('the simulation without a browser', () => {
  it('runs in Node: the streets fill and the commands drive the car', () => {
    const game = headlessGame(7);
    const p = game.me.player;
    const x0 = p.x;
    const y0 = p.y;
    expect(p.vehicle).not.toBeNull();
    const end = drive(game, 5);
    expect(end.cars).toBeGreaterThan(5);
    expect(Math.hypot(end.x - x0, end.y - y0)).toBeGreaterThan(50);
  });

  it('a stick steers the car as far as it is pushed (as on a pad), the keys all the way', () => {
    const { g, me } = headlessGame(7);
    me.state = 'playing';
    const car = me.player.vehicle!;
    me.input.stick.x = 0.4;
    g.step(1 / 60);
    expect(car.input.steer).toBeCloseTo(0.4, 5);
    me.input.stick.x = 0;
    me.input.hold('left');
    g.step(1 / 60);
    expect(car.input.steer).toBe(-1);
    // on foot the stick still walks
    me.input.hold('left', false);
    me.vehicleUse.leave(true);
    me.input.stick.x = 1;
    g.step(1 / 60);
    expect(Math.hypot(me.player.moveX, me.player.moveY)).toBeCloseTo(1, 5);
  });

  it('replays: the same seed and the same commands give the same game', () => {
    const a = drive(headlessGame(42), 4);
    const b = drive(headlessGame(42), 4);
    expect(b).toEqual(a);
  });

  it('holds two players: each drives their own car, the streets fill round both, their quests are their own', () => {
    const g = headlessWorld(11);
    g.shared = true;
    const a = join(g);
    const b = join(g);
    expect(g.slots.length).toBe(2);
    expect(a.id).not.toBe(b.id);

    // the second player starts across the district, in a car of their own
    const start = a.focus();
    const hit = g.world.nav.nearestEdge(start.x + 380 * M, start.y + 160 * M, 250 * M, (e) => e.traffic && e.from.core && e.to.core)!;
    expect(hit).toBeTruthy();
    const angle = Math.atan2(hit.edge.dirY, hit.edge.dirX);
    const carB = b.player.vehicle!;
    expect(carB).not.toBe(a.player.vehicle);
    carB.place(hit.x, hit.y, angle);
    b.player.place(hit.x, hit.y, angle);
    b.player.lookYaw = angle;
    expect(g.driverOf(a.player.vehicle!)).toBe(a);
    expect(g.driverOf(carB)).toBe(b);

    const a0 = { ...a.focus() },
      b0 = { ...b.focus() };
    run(g, 6);
    expect(dist(a.focus().x, a.focus().y, a0.x, a0.y)).toBeGreaterThan(50);
    expect(dist(b.focus().x, b.focus().y, b0.x, b0.y)).toBeGreaterThan(50);
    expect(trafficNear(g, a.focus().x, a.focus().y, 200 * M)).toBeGreaterThan(5);
    expect(trafficNear(g, b.focus().x, b.focus().y, 200 * M)).toBeGreaterThan(5);

    // a quest of the first player: the second one takes its car, dies, is arrested — nothing happens to it
    const first = QUESTS[0]!;
    expect(a.quests.start(first.id)).toBe(true);
    const tag = first.steps[0]!.tag!;
    const car = g.vehicles.find((v) => v.tag === tag && v.alive)!;
    expect(car.owner).toBe(a.id);
    b.vehicleUse.leave(true);
    b.player.place(car.x, car.y + 3 * M);
    b.vehicleUse.enter(car);
    expect(b.player.vehicle).toBe(car);
    b.bus.emit('PLAYER_DIED', { cause: 'test' });
    b.bus.emit('PLAYER_BUSTED', {});
    run(g, 0.5);
    expect(a.quests.active?.def.id).toBe(first.id);
    expect(a.quests.active?.index).toBe(0);
    expect(b.quests.active).toBeNull();

    // the same event on the first player's own bus does advance it
    a.bus.emit('VEHICLE_ENTERED', { vehicle: car, stolen: true });
    run(g, 0.1);
    expect(a.quests.active?.index).toBe(1);

    // a player leaves: what was theirs goes, the other plays on
    g.removeSlot(a);
    expect(g.slots.length).toBe(1);
    expect(g.slots[0]).toBe(b);
    expect(g.vehicles.some((v) => v.alive && v.owner === a.id)).toBe(false);
    run(g, 1);
    expect(b.player.vehicle).toBe(car);
  });

  function fragileLoads() {
    const g = headlessWorld(5);
    g.shared = true;
    const a = join(g);
    const b = join(g);
    // nobody else on the road, and nobody comes
    const ca = a.player.vehicle!,
      cb = b.player.vehicle!;
    g.vehicles = g.vehicles.filter((v) => v === ca || v === cb);
    g.npcs = [];
    (g.traffic as { update: unknown }).update = () => {};
    (g.peds as { update: unknown }).update = () => {};
    // both carry something that takes one knock
    const jar: StoryQuestDef = {
      id: 'test_jar', title: 'jar', tagline: '', giver: QUESTS[0]!.giver, booth: QUESTS[0]!.booth, requires: [], reward: 0, offer: '',
      steps: [{ type: 'GO_TO_LOCATION', at: { kind: 'rel', u: 0.9, v: 0.9 }, text: 'carry' }], completeText: '', failText: '', fragile: { knocks: 1, speed: 4.5 },
    };
    for (const s of [a, b]) {
      s.state = 'playing';
      s.quests.offer(jar);
      expect(s.quests.start(jar.id)).toBe(true);
    }
    return { g, a, b, ca, cb };
  }

  it('the grey arrows point to every other player, named, nearest first, at most 20', () => {
    const g = headlessWorld(3);
    const me = join(g);
    me.state = 'playing';
    const f = me.focus();
    for (let i = 0; i < 24; i++) {
      const o = g.addSlotAsIs({ input: new InputManager(null), audio: new AudioSynth(), name: `P${i}` });
      o.state = 'playing';
      o.player.x = f.x + (100 + i * 10) * M;
      o.player.y = f.y;
    }
    const arrows = me.gps.players();
    expect(arrows.length).toBe(20);
    expect(arrows[0]!.label).toBe('P0');
    expect(arrows[0]!.metres).toBeCloseTo(100, 0);
    expect(arrows.every((a, i) => i === 0 || a.metres >= arrows[i - 1]!.metres)).toBe(true);
  });

  it('an arrest in a car takes much longer than on foot', () => {
    const { g, me } = headlessGame(7);
    me.state = 'playing';
    const p = me.player;
    expect(p.inVehicle).toBe(true);
    me.wanted.setLevel(2);
    const cop = g.spawnNpc('cop', p.x + 1.2 * M, p.y, { owner: me.id });
    let t = -1;
    for (let i = 1; i <= 10 * 60 && t < 0; i++) {
      p.vehicle!.input.throttle = 0;
      p.vehicle!.input.brake = 1;
      cop.x = p.x + 1.2 * M; // an officer at the car's door
      cop.y = p.y;
      g.step(1 / 60);
      if (me.life.downKind === 'busted') t = i / 60;
    }
    expect(t).toBeGreaterThan(3);
    expect(t).toBeLessThan(8);
  });

  it('stepping out of a car the officers nearly had still leaves a moment to run', () => {
    const { g, me } = headlessGame(7);
    me.state = 'playing';
    const p = me.player;
    me.wanted.setLevel(2);
    const cop = g.spawnNpc('cop', p.x + 1.2 * M, p.y, { owner: me.id });
    // boxed in, an officer at the door, till the car's bar is four fifths full
    for (let i = 0; i < 10 * 60 && me.wanted.bustProgress < 0.8; i++) {
      p.vehicle!.input.throttle = 0;
      p.vehicle!.input.brake = 1;
      cop.x = p.x + 1.2 * M;
      cop.y = p.y;
      g.step(1 / 60);
    }
    const full = me.wanted.bustProgress;
    expect(full).toBeGreaterThanOrEqual(0.8);
    expect(me.vehicleUse.leave()).toBe(true);
    // the officer stays at arm's length: the bar holds for a moment, then fills on foot
    let t = 0;
    for (; me.life.downKind !== 'busted' && t < 5; t += 1 / 60) {
      g.step(1 / 60);
      if (t < ARREST.outOfCar - 0.05) expect(me.wanted.bustProgress).toBeCloseTo(full, 5);
    }
    expect(me.life.downKind).toBe('busted');
    // more than a second to run, not the third of one it was: on foot the bar fills three times faster
    expect(t).toBeGreaterThan(1);
  });

  it('counts the impulses of a single sideways slide into a wall as one knock', () => {
    const { g, a, ca } = fragileLoads();
    const wall = ca.x + ca.halfW + 0.05 * M;
    // A flat wall just beside the car. Its front and rear can both hit it.
    g.world.circleVsBuildings = (x, y, r, contact) => {
      if (x + r <= wall || x > wall + r) return false;
      Object.assign(contact, { nx: -1, ny: 0, depth: x + r - wall, building: g.world.buildings[0]! });
      return true;
    };
    ca.place(ca.x, ca.y, (85 * Math.PI) / 180);
    ca.vx = 12 * M;
    for (let i = 0; i < 8; i++) g.step(1 / 60);
    expect(a.quests.active?.knocks).toBe(1);
  });

  it('counts both impacts in a pile-up regardless of which driver joined first', () => {
    for (const reverse of [false, true]) {
      const { g, a, b, ca } = fragileLoads();
      const [front, rear] = reverse ? [b, a] as const : [a, b] as const;
      const at = { x: ca.x, y: ca.y, angle: ca.angle };
      const c = Math.cos(at.angle), s = Math.sin(at.angle);
      const drive = (slot: Slot, metres: number, speed: number): void => {
        const car = slot.player.vehicle!;
        car.place(at.x + c * metres * M, at.y + s * metres * M, at.angle);
        car.vx = c * speed * M;
        car.vy = s * speed * M;
        car.speed = speed * M;
      };
      // The leading driver hits a parked car, then gets rear-ended during the sound cooldown.
      drive(front, 0, 12);
      drive(rear, -ca.def.length - 0.65, 24);
      const d = (ca.def.length + 0.1) * M;
      g.spawnVehicle('m5', at.x + c * d, at.y + s * d, at.angle);
      g.rebuildGrids();
      for (let i = 0; i < 5; i++) g.step(1 / 60);
      expect(front.quests.active).toBeNull();
      expect(rear.quests.active?.knocks).toBe(1);
    }
  });

  it('a car driven into another player\'s counts a bump for its driver only, not for the one standing', () => {
    const { g, a, b, ca, cb } = fragileLoads();
    const c = Math.cos(ca.angle),
      sn = Math.sin(ca.angle);
    cb.place(ca.x + c * 9 * M, ca.y + sn * 9 * M, ca.angle);
    cb.vx = cb.vy = cb.speed = 0;
    ca.vx = c * 12 * M;
    ca.vy = sn * 12 * M;
    ca.speed = 12 * M;
    g.rebuildGrids();
    for (let i = 0; i < 90; i++) g.step(1 / 60);
    expect(a.stats.n.bump).toBe(1);
    expect(b.stats.n.bump ?? 0).toBe(0);
  });

  it('a knock reaches the fragile load of whoever drives a car in it, and nobody else', () => {
    const { g, a, b, ca, cb } = fragileLoads();
    // the bystander sits in their car, far from it all
    cb.place(ca.x + 300 * M, ca.y);
    b.player.place(cb.x, cb.y);
    /** A standing car 12 m ahead of the first player's, and theirs driven into it at 12 m/s. */
    const crash = (): void => {
      const c = Math.cos(ca.angle),
        sn = Math.sin(ca.angle);
      g.spawnVehicle('m5', ca.x + c * 12 * M, ca.y + sn * 12 * M, ca.angle + 1.2);
      ca.vx = c * 12 * M;
      ca.vy = sn * 12 * M;
      ca.speed = 12 * M;
      g.rebuildGrids();
      for (let i = 0; i < 90; i++) {
        g.step(1 / 60);
        for (const s of g.slots) s.input.endFrame();
      }
    };
    crash();
    // the driver is warned once; the bystander's load has felt nothing
    expect(a.quests.active?.knocks).toBe(1);
    expect(b.quests.active?.knocks).toBe(0);
    ca.health = ca.def.health;
    crash();
    // the second knock breaks it: the job is over for the driver, and only for them
    expect(a.quests.active).toBeNull();
    expect(b.quests.active?.knocks).toBe(0);
  });
});


describe('the interact key', () => {
  it('a booth rings with the next mission, becomes the player\'s own, and offers what it gave before in turn', () => {
    const { g, me } = headlessGame(7);
    me.state = 'playing';
    me.vehicleUse.leave(true);
    const ph = g.booths[0]!;
    const [first, second] = me.quests.stories.filter((q) => q.booth === ph.id);
    me.player.place(ph.x + 1.2 * M, ph.y, 0);
    const answer = (): string | undefined => {
      me.interaction.updatePhones();
      me.interaction.updatePrompt();
      me.interaction.interact();
      const id = me.dialog.tree?.id;
      me.dialog.end();
      return id;
    };
    me.interaction.updatePhones();
    expect(me.interaction.look(ph)).toBe('rings');
    // a booth with no mission for them is quiet, and one that has a mission but does not ring is open
    const other = { ...ph, id: 'elsewhere' };
    expect(me.interaction.look(other)).toBe('quiet');
    me.interaction.rings.clear();
    expect(me.interaction.look(ph)).toBe('open');
    me.interaction.updatePhones();
    me.interaction.updatePrompt();
    expect(me.interaction.prompt).toBe(TEXT.prompt.answer);
    expect(answer()).toBe(first!.offer);
    // turned down and answered again at once: it has nothing else yet, so the same
    expect(answer()).toBe(first!.offer);
    me.quests.completed.add(first!.id);
    for (let i = 0; i < (BOOTH.again + 1) * 60; i++) g.step(1 / 60);
    me.player.place(ph.x + 1.2 * M, ph.y, 0);
    // now it rings with the second, and is theirs: answered, turned down, answered again, it offers the first once more
    expect(answer()).toBe(second!.offer);
    me.interaction.updatePrompt();
    expect(me.interaction.prompt).toBe(TEXT.prompt.answer + TEXT.prompt.replay(first!.title));
    expect(answer()).toBe(first!.offer);
    expect(answer()).toBe(second!.offer);
    // left alone for a while, it starts from the one that rings
    for (let i = 0; i < (BOOTH.again + 1) * 60; i++) g.step(1 / 60);
    me.player.place(ph.x + 1.2 * M, ph.y, 0);
    expect(answer()).toBe(second!.offer);
    // the time to answer again runs from the end of the talk, however long it is read (in the
    // shared world the clock does not slow for a talk)
    for (let i = 0; i < (BOOTH.again + 1) * 60; i++) g.step(1 / 60);
    me.player.place(ph.x + 1.2 * M, ph.y, 0);
    g.shared = true;
    expect(g.solo).toBeNull();
    me.interaction.updatePhones();
    me.interaction.interact();
    expect(me.dialog.tree?.id).toBe(second!.offer);
    for (let i = 0; i < (BOOTH.again + 5) * 60; i++) g.step(1 / 60);
    expect(me.dialog.active).toBe(true);
    me.dialog.end();
    me.player.place(ph.x + 1.2 * M, ph.y, 0);
    me.interaction.updatePrompt();
    expect(me.interaction.prompt).toBe(TEXT.prompt.answer + TEXT.prompt.replay(first!.title));
    expect(answer()).toBe(first!.offer);
    g.shared = false;
    // a mission begun ends the turn: failed at once, the booth offers the one that rings first
    expect(me.quests.start(second!.id)).toBe(true);
    g.step(1 / 60);
    me.quests.fail('');
    me.player.place(ph.x + 1.2 * M, ph.y, 0);
    expect(answer()).toBe(second!.offer);
    // its lamp is the ringing one's while it rings, the green of their own once it has no more to ring with
    expect(me.interaction.look(ph)).toBe('rings');
    for (const q of me.quests.stories) me.quests.completed.add(q.id);
    me.interaction.updatePhones();
    expect(me.interaction.look(ph)).toBe('own');
  });

  it('a phone that cannot be answered gives way to the job\'s person standing by it', () => {
    const { g, me } = headlessGame(7);
    me.state = 'playing';
    me.vehicleUse.leave(true);
    g.clock.set(12, true);
    const job = me.encounters.meet(8, 60, false, 'lost_cat');
    expect(!!job && me.quests.start(job.quest.id)).toBe(true);
    g.step(1 / 60);
    const tag = me.quests.active!.def.steps[0].tag;
    const n = g.npcs.find((o) => o.alive && o.tag === tag && o.owner === me.id)!;
    expect(n).toBeTruthy();
    // the player beside her, a booth nearer still (its line busy: the player is on a job)
    const ph = g.booths[0];
    Object.assign(ph, { x: n.x - 1.7 * M, y: n.y });
    me.player.place(n.x - 1.2 * M, n.y, 0);
    me.interaction.updatePrompt();
    expect(me.interaction.prompt).toBe(TEXT.prompt.talk(getCharacter(n.character!).name));
    me.interaction.interact();
    expect(me.dialog.active).toBe(true);
    expect(me.dialog.tree?.id).toContain('.say');
  });
});
