export async function vehicles(ctx) {
  const { game, until, play, drawn, page, shot, check } = ctx;
  // ---- a car thrown into a wall is dented where it hit, and drawn so (looks only)
  const crash = await game(() => {
    const g = window.__game, me = window.__me, w = g.world, M = 14, p = me.player;
    const near = [...w.buildings].filter((b) => !b.canopy).sort((a, b) => Math.hypot(a.bbox.minX - p.x, a.bbox.minY - p.y) - Math.hypot(b.bbox.minX - p.x, b.bbox.minY - p.y));
    for (const b of near.slice(0, 200)) {
      for (let i = 0; i < b.pts.length; i++) {
        const a = b.pts[i], c = b.pts[(i + 1) % b.pts.length], len = Math.hypot(c.x - a.x, c.y - a.y);
        if (len < 12 * M) continue;
        const mx = (a.x + c.x) / 2, my = (a.y + c.y) / 2;
        let nx = -(c.y - a.y) / len, ny = (c.x - a.x) / len;
        if (w.isInsideBuilding(mx + nx * M, my + ny * M)) { nx = -nx; ny = -ny; }
        const contact = { nx: 0, ny: 0, depth: 0, building: null };
        let clear = true;
        for (let d = 2; d <= 12 && clear; d += 0.5) if (w.circleVsBuildings(mx + nx * d * M, my + ny * d * M, 1.6 * M, contact)) clear = false;
        if (!clear) continue;
        const v = g.spawnVehicle('golf', mx + nx * 6 * M, my + ny * 6 * M, Math.atan2(-ny, -nx));
        v.color = '#c9ced3';
        v.vx = -nx * 16 * M;
        v.vy = -ny * 16 * M;
        for (let k = 0; k < 90; k++) {
          for (const o of g.vehicles) if (o !== v && Math.hypot(o.x - v.x, o.y - v.y) < 25 * M) o.alive = false;
          g.step(1 / 60);
        }
        // stand off its front corner, looking at the crushed nose
        const f = v.localToWorld(0.6 * M, 4 * M), nose = v.localToWorld(v.halfL, 0);
        p.place(f.x, f.y, 0);
        p.lookYaw = Math.atan2(nose.y - f.y, nose.x - f.x);
        p.lookPitch = -0.25;
        window.__dented = v;
        window.__wall = { mx, my, nx, ny };
        return { dents: v.dents.length, depth: v.dents[0]?.depth ?? 0, front: (v.dents[0]?.x ?? 0) > v.def.length / 2 - 0.3, health: v.health / v.def.health };
      }
    }
    return { dents: -1 };
  });
  // drawn once the car is in view and its pressed body has come from the dents' worker: the body pressed in, the draw calls as they were
  await drawn(() => {
    const v = window.__dented, view = v && window.__renderer.scene.actors.vehicles.get(v);
    return !!view && view.dentRev === v.dentRev && view.dented?.stats.moved > 50;
  });
  const pressed = await game(() => {
    const v = window.__dented, view = window.__renderer.scene.actors.vehicles.get(v);
    return view?.dented ? { ...view.dented.stats, meshes: view.group.children.length } : null;
  });
  await play(400);
  await shot('2b-dent');
  check(
    'a car thrown into a wall is dented at its nose, and its body is drawn dented',
    crash.dents > 0 && crash.front && crash.depth > 0.05 && !!pressed && pressed.moved > 50 && pressed.vertices > pressed.base && pressed.most <= 0.3,
    JSON.stringify({ crash, pressed }),
  );
  // ---- thrown at the wall again, harder: the bumper that hung loose comes off and lies on the road
  const lost = await game(() => {
    const g = window.__game, M = 14, v = window.__dented;
    if (!v) return null;
    const before = v.parts, a = v.angle, back = v.localToWorld(-5 * M, 0);
    v.place(back.x, back.y, a);
    v.vx = Math.cos(a) * 21 * M;
    v.vy = Math.sin(a) * 21 * M;
    for (let k = 0; k < 90; k++) g.step(1 / 60);
    return { before, parts: v.parts };
  });
  await drawn(() => {
    const v = window.__dented, a = window.__renderer.scene.actors, view = v && a.vehicles.get(v);
    return !!view && view.dentRev === v.dentRev && a.debris.count > 0;
  });
  const fell = await game(() => {
    const v = window.__dented, a = window.__renderer.scene.actors, view = a.vehicles.get(v);
    return view?.dented ? { loose: view.dented.stats.loose, gone: view.dented.stats.gone, ms: view.dented.stats.ms, debris: a.debris.count, plates: view.plates.filter((p) => p.userData.off).length } : null;
  });
  await play(1500);
  await shot('2c-parts');
  check(
    'a harder crash knocks the loose bumper off: cut out of the body, its plate with it, lying on the road',
    !!lost && (lost.before & 3) >= 1 && (lost.parts & 3) === 2 && !!fell && fell.gone >= 1 && fell.debris >= 1 && fell.plates >= 1,
    JSON.stringify({ lost, fell }),
  );
  // ---- it blows up in sight: what the blast takes off it lands on the road, and its body is drawn burnt, still one mesh
  const before = await game(() => {
    const v = window.__dented, a = window.__renderer.scene.actors;
    if (!v) return null;
    const old = a.vehicles.get(v), debris = a.debris.count;
    window.__game.carDamage.explode(v);
    window.__oldView = old;
    // every frame from now: is the burnt shell drawn while the parts it lacks are still on it?
    window.__whole = 0;
    const look = () => {
      if (window.__whole < 0) return;
      const view = a.vehicles.get(v);
      if (view && view.wreck && view.dented?.busy) window.__whole++;
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
    return { debris, parts: v.parts, wreck: v.wreck };
  });
  await drawn(() => {
    const v = window.__dented, view = v && window.__renderer.scene.actors.vehicles.get(v);
    return !!view && view !== window.__oldView && view.wreck && view.dentRev === v.dentRev;
  });
  const burnt = await game(() => {
    const v = window.__dented, a = window.__renderer.scene.actors, view = a.vehicles.get(v);
    if (!view) return null;
    const own = view.group.children.filter((o) => o.isMesh && !o.userData.batch && o.visible);
    const body = own.find((o) => o.material.userData.carSurface);
    const c = body?.geometry.getAttribute('color'), s = body?.geometry.getAttribute('surface');
    // no corner of a burnt shell is lacquered
    let lacquer = 0;
    for (let k = 0; s && k < s.count; k += 97) if (s.getZ(k) > 0.5 && c.getX(k) + c.getY(k) + c.getZ(k) > 0.2) lacquer++;
    return { rebuilt: view !== window.__oldView, wreck: view.wreck, own: own.length, body: !!body, lacquer, debris: a.debris.count, gone: view.dented?.stats.gone ?? 0, oldInScene: !!window.__oldView?.group.parent };
  });
  await play(600);
  const whole = await game(() => {
    const n = window.__whole;
    window.__whole = -1;
    return n;
  });
  await shot('2c-burnt');
  check(
    'a car that blows up in sight throws its parts on the road and is drawn as a burnt shell, one body still, never with its parts back on',
    !!before && before.wreck && !!burnt && burnt.rebuilt && burnt.wreck && burnt.body && burnt.own <= 2 && burnt.lacquer === 0 && burnt.debris > before.debris && burnt.gone >= 3 && !burnt.oldInScene && whole === 0,
    JSON.stringify({ before, burnt, whole }),
  );
  await game(() => { if (window.__dented) window.__dented.alive = false; window.__oldView = null; });

  // ---- a car that stands is left as it is, one behind the camera is hidden; moved meanwhile, it is where it stands the moment it is seen
  const parkedView = () => {
    const v = window.__parked, view = v && window.__renderer.scene.actors.vehicles.get(v);
    if (!view) return null;
    const g = view.group, w = view.steer[0];
    return { visible: g.visible, rests: g.userData.rests === true, x: g.position.x, world: g.matrixWorld.elements[12], wheel: w.matrixWorld.elements[12], wheelZ: w.matrixWorld.elements[14] };
  };
  await game(() => {
    const g = window.__game, p = window.__me.player, w = window.__wall, M = 14;
    // the street is clear for twelve metres off the wall: the car by the wall, the player at the far end, looking at it
    const v = g.spawnVehicle('golf', w.mx + w.nx * 3.6 * M, w.my + w.ny * 3.6 * M, Math.atan2(-w.ny, -w.nx));
    window.__parked = v;
    p.place(w.mx + w.nx * 12 * M, w.my + w.ny * 12 * M, 0);
    p.lookYaw = Math.atan2(-w.ny, -w.nx);
    p.lookPitch = -0.2;
  });
  const parkedIs = (seen) => drawn((seen) => {
    const v = window.__parked, view = v && window.__renderer.scene.actors.vehicles.get(v);
    return !!view && view.group.visible === seen && view.group.userData.rests === true;
  }, 10000, seen);
  await parkedIs(true);
  const standing = await page.evaluate(parkedView);
  // behind the player's back, and turned there
  await game(() => { window.__me.player.lookYaw += Math.PI; });
  await parkedIs(false);
  await game(() => { const v = window.__parked; v.place(v.x, v.y, v.angle + 1.2); });
  await play(300);
  const unseen = await page.evaluate(parkedView);
  await game(() => { window.__me.player.lookYaw -= Math.PI; });
  await parkedIs(true);
  const again = await page.evaluate(parkedView);
  const far = (a, b) => Math.hypot(a.wheel - b.wheel, a.wheelZ - b.wheelZ);
  check(
    'a parked car is left as it is while it stands, hidden behind the camera, and stands as it was turned there once it is seen again',
    !!standing && !!unseen && !!again &&
      standing.visible && standing.rests && standing.world === standing.x &&
      !unseen.visible && unseen.rests && far(unseen, standing) < 0.05 &&
      again.visible && again.rests && far(again, standing) > 0.5 && again.world === again.x,
    JSON.stringify({ standing, unseen, again }),
  );
  await game(() => { window.__parked.alive = false; });

  // ---- a superbike: ridden at the same wall, its rider thrown off as fast as they went, the bike down; unhurt, they get up
  const thrown = await game(() => {
    const g = window.__game, me = window.__me, p = me.player, M = 14, w = window.__wall;
    if (!w) return { why: 'no wall' };
    const v = g.spawnVehicle('r1', w.mx + w.nx * 9 * M, w.my + w.ny * 9 * M, Math.atan2(-w.ny, -w.nx));
    p.place(v.x, v.y, 0);
    me.vehicleUse.enter(v);
    if (p.vehicle !== v) return { why: 'not on the bike' };
    v.vx = -w.nx * 18 * M;
    v.vy = -w.ny * 18 * M;
    v.speed = 18 * M;
    const health = p.health;
    let k = 0;
    for (; k < 120 && !p.fling; k++) {
      for (const o of g.vehicles) if (o !== v && Math.hypot(o.x - v.x, o.y - v.y) < 25 * M) o.alive = false;
      g.step(1 / 60);
    }
    window.__bike = v;
    return { k, phase: p.fling?.phase ?? null, off: !p.vehicle, fallen: v.fallen, vx: Math.hypot(p.vx, p.vy) / M, z: p.z / M, health };
  });
  await drawn(() => {
    const v = window.__bike, view = v && window.__renderer.scene.actors.vehicles.get(v);
    return !!view?.bike && view.bike.shownLean < -0.9;
  }, 10000);
  await shot('2d-bike');
  const up = await game(() => {
    const g = window.__game, p = window.__me.player, v = window.__bike, view = window.__renderer.scene.actors.vehicles.get(v);
    let k = 0;
    for (; k < 60 * 10 && p.fling; k++) g.step(1 / 60);
    return { k, standing: !p.fling && !p.dead && !p.vehicle, health: p.health, lean: view?.bike?.shownLean ?? 0, stand: view?.bike?.stand.visible ?? true };
  });
  check(
    'a superbike ridden into a wall throws its rider off as fast as they went, lies down on its side, and the rider gets up unhurt',
    !thrown.why && thrown.off && thrown.fallen && thrown.vx > 8 && up.standing && up.health === thrown.health && up.lean < -0.9 && !up.stand,
    JSON.stringify({ thrown, up }),
  );
  await game(() => { if (window.__bike) window.__bike.alive = false; });

  // ---- a plane: taken up into the air, flown with the keys (W more throttle, Space the nose up), left in the air under a parachute (F); another landed
  const aloft = await game(() => {
    const g = window.__game, me = window.__me, p = me.player, M = 14;
    if (p.vehicle) me.vehicleUse.leave(true);
    const v = g.spawnVehicle('c172', p.x, p.y, p.angle);
    me.vehicleUse.enter(v);
    if (p.vehicle !== v) return { why: 'not in the plane' };
    // already flying: 150 m up at 180 km/h, half throttle
    v.flight.z = v.flight.pz = 150 * M;
    v.vx = Math.cos(v.angle) * 50 * M;
    v.vy = Math.sin(v.angle) * 50 * M;
    v.speed = 50 * M;
    v.flight.lever = 0.5;
    window.__plane = v;
    return { z: v.flight.z / M };
  });
  await page.keyboard.down('w');
  await page.keyboard.down('Space');
  await play(1800);
  await page.keyboard.up('Space');
  await page.keyboard.up('w');
  await play(600);
  await shot('2e-plane');
  const flying = await game(() => {
    const me = window.__me, v = window.__plane, M = 14, sc = window.__renderer.scene, view = sc.actors.vehicles.get(v);
    return { z: v.flight.z / M, lever: v.flight.lever, drawn: view?.group.position.y ?? 0, camera: sc.camera.position.y, fog: sc.fog.far, gear: view?.plane?.gear.visible, inPlane: me.player.vehicle === v };
  });
  await page.keyboard.press('f');
  await until(() => !window.__me.player.vehicle);
  const jumped = await game(() => {
    const g = window.__game, p = window.__me.player, M = 14;
    const out = !p.vehicle, from = p.z / M, health = p.health;
    // nobody's plane now: what becomes of it is tests/parachute.test.ts
    const { x, y, angle } = window.__plane;
    window.__plane.alive = false;
    let k = 0;
    for (; k < 60 * 60 && p.z > 0; k++) g.step(1 / 60);
    return { out, from, k, z: p.z, unhurt: !p.dead && p.health === health, at: { x, y, angle } };
  });
  // another plane, over where that one was left
  const landed = await game((at) => {
    const g = window.__game, me = window.__me, M = 14;
    // the way with the most room to come down on, no car standing there
    const room = (a) => g.world.raycast(at.x, at.y, at.x + Math.cos(a) * 90 * M, at.y + Math.sin(a) * 90 * M)?.t ?? 1;
    const way = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => at.angle + (i * Math.PI) / 4).reduce((a, b) => (room(b) > room(a) ? b : a));
    for (const o of g.vehicles) if (Math.hypot(o.x - at.x, o.y - at.y) < 100 * M) o.alive = false;
    const v = (window.__plane = g.spawnVehicle('c172', at.x, at.y, way));
    me.vehicleUse.enter(v);
    if (me.player.vehicle !== v) return { why: 'not in the plane' };
    // brought down to just over the ground, gently, at 110 km/h, throttle closed
    v.flight.z = 0.5 * M;
    v.flight.vz = -1 * M;
    v.flight.lever = 0;
    v.vx = Math.cos(v.angle) * 30 * M;
    v.vy = Math.sin(v.angle) * 30 * M;
    let k = 0, health = -1;
    for (; k < 60 * 60 && (v.flight.z > 0 || Math.abs(v.speed) > 1 * M); k++) {
      v.input.throttle = v.flight.z > 0 ? 0 : -1;
      g.step(1 / 60);
      // how it took the touchdown (rolling out, it may meet a wall of the district)
      if (health < 0 && v.flight.z === 0) health = v.health;
    }
    const out = me.vehicleUse.leave();
    return { k, z: v.flight.z, health, full: v.def.health, out };
  }, jumped.at);
  check(
    'a plane flies on the keys: more throttle, the nose pulled up climbs; drawn up there, the view reaches far, the wheels folded; F jumps out under a parachute and the hero lands unhurt; a gentle landing, then out',
    !aloft.why && flying.inPlane && flying.z > aloft.z + 3 && flying.lever > 0.6 && flying.drawn > 120 && flying.camera > 120 && flying.fog > 420 * 1.5 && flying.gear === false && jumped.out && jumped.from > 100 && jumped.z === 0 && jumped.unhurt && landed.z === 0 && landed.health === landed.full && landed.out,
    JSON.stringify({ aloft, flying, jumped, landed }),
  );
  await game(() => { if (window.__plane) window.__plane.alive = false; });

  // ---- a fire engine: in at the wheel, R held sprays where the view looks and puts a burning car out; the horn is its siren
  const fireEngine = await game(() => {
    const g = window.__game, me = window.__me, p = me.player;
    if (p.vehicle) me.vehicleUse.leave(true);
    const v = g.spawnVehicle('firetruck', p.x, p.y, p.angle);
    me.vehicleUse.enter(v);
    window.__engine = v;
    return { in: p.vehicle === v, hose: !!v.hose };
  });
  await page.keyboard.down('r');
  await until(() => window.__engine.hose.on);
  await play(700);
  // a car burning where the water lands
  const lit = await game(() => {
    const g = window.__game, v = window.__engine, M = 14;
    const n = v.localToWorld(v.def.hose.at * M, 0), a = v.angle + v.hose.yaw;
    let r = v.hose.reach;
    const wall = g.world.raycast(n.x, n.y, n.x + Math.cos(a) * r, n.y + Math.sin(a) * r);
    if (wall) r *= wall.t;
    const w = g.spawnVehicle('octavia', n.x + Math.cos(a) * r, n.y + Math.sin(a) * r, 0);
    w.wreck = true;
    w.fire = 1;
    w.persistent = true;
    window.__burning = w;
    return { on: v.hose.on, reach: r / M };
  });
  await drawn(() => window.__renderer.scene.water.drops.count > 50);
  const waterDrawn = await game(() => window.__renderer.scene.water.drops.count);
  await shot('2f-fire-engine');
  // R still held: the game stepped on (a headless page draws slower than the game runs)
  const doused = await game(() => {
    for (let i = 0; i < 60 * 4 && window.__burning.fire > 0; i++) window.__game.step(1 / 60);
    return window.__burning.fire;
  });
  await page.keyboard.up('r');
  await until(() => !window.__engine.hose.on);
  await page.keyboard.press('h');
  await until(() => window.__engine.sirenOn);
  const hoseOff = await game(() => ({ on: window.__engine.hose.on, siren: window.__engine.sirenOn }));
  check(
    'a fire engine: R sprays where the view looks, the water is drawn and puts a burning car out; let go, it stops; the horn is its siren',
    fireEngine.in && fireEngine.hose && lit.on && waterDrawn > 50 && doused === 0 && !hoseOff.on && hoseOff.siren,
    JSON.stringify({ fireEngine, lit, waterDrawn, doused, hoseOff }),
  );
  // ---- the fire brigade: two cars burning near each other, out of sight; an engine comes and puts them out
  const brigade = await game(() => {
    const g = window.__game, me = window.__me, M = 14;
    me.vehicleUse.leave(true);
    window.__engine.alive = false;
    window.__burning.alive = false;
    const p = me.player;
    const hit = g.world.nav.nearestEdge(p.x - Math.cos(p.lookYaw) * 140 * M, p.y - Math.sin(p.lookYaw) * 140 * M, 120 * M, (e) => e.from.core && e.to.core);
    if (!hit) return { why: 'no road' };
    // only these two burn: a parked car catching from them makes it a bigger fire, with a second engine
    for (const o of g.vehicles) if (Math.hypot(o.x - hit.x, o.y - hit.y) < 45 * M) o.alive = false;
    const cars = [-4, 4].map((s) => {
      const c = g.spawnVehicle('octavia', hit.x + hit.edge.dirX * s * M, hit.y + hit.edge.dirY * s * M, Math.atan2(hit.edge.dirY, hit.edge.dirX));
      g.carDamage.explode(c);
      return c;
    });
    // the cars burning there: one that catches from them, passing by, is part of the fire, and four take a second engine
    let sent = 0, burnt = 2, sprayed = false, k = 0, last = '';
    for (; k < 60 * 120 && cars.some((c) => c.fire > 0); k++) {
      g.step(1 / 60);
      // the call to these two (cars that burn elsewhere have their own)
      const call = g.brigade.calls.find((c) => c.cars.includes(cars[0].id));
      if (!call) continue;
      const e = g.brigade.engines(call);
      sent = Math.max(sent, e.length);
      burnt = Math.max(burnt, call.cars.length);
      if (e.some((v) => v.hose.on)) sprayed = true;
      if (e[0]) last = `${e[0].brain.state} ${Math.round(Math.hypot(e[0].x - cars[0].x, e[0].y - cars[0].y) / M)} m at ${Math.round(e[0].x)},${Math.round(e[0].y)} ${Math.round(e[0].speed / M)} m/s; fire at ${Math.round(cars[0].x)},${Math.round(cars[0].y)}`;
    }
    return { sent, burnt, sprayed, s: Math.round(k / 60), out: cars.every((c) => c.fire === 0), last, from: Math.round(Math.hypot(hit.x - p.x, hit.y - p.y) / M) };
  });
  check('two cars burning near each other bring the fire brigade: an engine drives there and puts them out', !brigade.why && brigade.sent >= 1 && brigade.sent <= Math.ceil(brigade.burnt / 3) && brigade.sprayed && brigade.out, JSON.stringify(brigade));

  // ---- frost: on foot, R held throws snowballs at a passer-by where the view looks; they freeze, unhurt, and the ice is drawn
  const frostAt = await game(() => {
    const g = window.__game, me = window.__me, p = me.player, M = 14;
    if (p.vehicle) me.vehicleUse.leave(true);
    // nothing that drives or walks comes between in the meantime (a policeman hit by a snowball arrests)
    const quiet = () => {
      for (const o of [...g.vehicles, ...g.npcs]) if (o !== me.vehicleUse.homeCar && !o.tag && Math.hypot(o.x - p.x, o.y - p.y) < 40 * M) o.alive = false;
    };
    quiet();
    // a way to look that is clear of walls and of parked cars (a car between catches the ball)
    const clear = (a) => {
      const tx = p.x + Math.cos(a) * 9 * M, ty = p.y + Math.sin(a) * 9 * M;
      if (!g.world.lineOfSight(p.x, p.y, tx, ty) || g.world.isInsideBuilding(tx, ty)) return false;
      return !g.vehicles.some((v) => {
        if (!v.alive) return false;
        const t = Math.max(0, Math.min(1, ((v.x - p.x) * (tx - p.x) + (v.y - p.y) * (ty - p.y)) / (81 * M * M)));
        return Math.hypot(v.x - p.x - (tx - p.x) * t, v.y - p.y - (ty - p.y) * t) < v.halfL + 0.8 * M;
      });
    };
    let a = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => p.lookYaw + (i * Math.PI) / 6).find(clear);
    if (a === undefined) {
      const lm = g.world.findLandmark('кв. Полигона'), home = g.world.findSafeSpawn(lm.x, lm.y);
      p.place(home.x, home.y, 0);
      quiet();
      a = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => (i * Math.PI) / 6).find(clear) ?? 0;
    }
    p.lookYaw = a;
    // level, a little down: not as the plane before left it
    p.lookPitch = -0.06;
    p.angle = a;
    const n = g.spawnNpc('pedestrian', p.x + Math.cos(a) * 9 * M, p.y + Math.sin(a) * 9 * M);
    n.brain = 'contact';
    g.rebuildGrids();
    window.__iced = n;
    return { open: g.world.lineOfSight(p.x, p.y, n.x, n.y) };
  });
  // before anything is thrown: the crosshair is on them, and the next ball lies in the hand
  await drawn(() => window.__renderer.hud.crosshair.shown?.on > 0.5 && window.__renderer.scene.frost.balls.count > 0);
  const aimed = await game(() => {
    const c = window.__renderer.hud.crosshair.shown;
    return { on: c?.on ?? null, x: c?.x, y: c?.y, ball: window.__renderer.scene.frost.balls.count, flying: window.__game.shots.list.length };
  });
  check('frost: a crosshair stands on the person a snowball would hit, and the ball is seen in the hand', aimed.on > 0.5 && aimed.ball > 0 && aimed.flying === 0, JSON.stringify(aimed));
  await page.keyboard.down('r');
  await until(() => window.__game.shots.list.length > 0, 3000);
  await drawn(() => window.__renderer.scene.frost.balls.count > 0, 5000);
  const snowFlying = await game(() => (window.__game.shots.list.length ? window.__renderer.scene.frost.balls.count : 0));
  const iced = await game(() => {
    for (let i = 0; i < 60 * 3 && window.__iced.frost.frozen <= 0; i++) window.__game.step(1 / 60);
    return { frozen: window.__iced.frost.frozen, alive: window.__iced.alive, thrown: window.__me.stats.n['frost.thrown'] ?? 0 };
  });
  await page.keyboard.up('r');
  await drawn(() => window.__renderer.scene.frost.shells.count > 0, 5000);
  const shells = await game(() => window.__renderer.scene.frost.shells.count);
  await shot('2g-frost');
  check(
    'frost: R on foot throws snowballs where the view looks; a passer-by hit freezes, unhurt, the balls and the ice are drawn',
    frostAt.open && iced.frozen > 0 && iced.alive && iced.thrown >= 2 && snowFlying > 0 && shells > 0,
    JSON.stringify({ frostAt, iced, snowFlying, shells }),
  );
  await game(() => { window.__iced.alive = false; window.__me.wanted.clear(); });
  // a blaster bought is in hand and drawn there; Q takes the next one they have
  const armed = await game(() => {
    const me = window.__me;
    me.arsenal.give('blizzard');
    return { held: me.arsenal.held, owned: me.arsenal.owned.join(',') };
  });
  await drawn(() => window.__renderer.scene.frost.bodies.count > 0);
  const blaster = await game(() => window.__renderer.scene.frost.bodies.count);
  await page.keyboard.press('q');
  await until(() => window.__me.arsenal.held !== 'blizzard');
  const switched = await game(() => window.__me.arsenal.held);
  check(
    'frost: a blaster bought is in hand and drawn there; Q switches to the next one',
    armed.held === 'blizzard' && armed.owned === 'snowball,blizzard' && blaster > 0 && switched === 'snowball',
    JSON.stringify({ armed, blaster, switched }),
  );
  // frozen with a cup of hot cocoa: G drinks it and thaws them at once
  const cupFrozen = await game(() => {
    const me = window.__me;
    me.inventory.add('cocoa');
    const f = me.player.frost;
    f.immune = 0;
    f.cold = 1;
    f.frozen = 4;
    return { cups: me.arsenal.cups, frozen: f.frozen };
  });
  await page.keyboard.press('g');
  await until(() => window.__me.arsenal.cups === 0);
  const cupAfter = await game(() => ({ cups: window.__me.arsenal.cups, frozen: window.__me.player.frost.frozen }));
  check('frost: frozen, G drinks a cup of hot cocoa and thaws them at once', cupFrozen.cups === 1 && cupAfter.cups === 0 && cupAfter.frozen === 0, JSON.stringify({ cupFrozen, cupAfter }));
  // a snow bomb on the road leaves a patch of ice, drawn on the ground
  const iced2 = await game(() => {
    const g = window.__game, me = window.__me, p = me.player, M = 14;
    me.arsenal.give('snowbomb');
    // along the way found clear above, a few metres off
    const a = p.lookYaw;
    g.shots.fire(me.arsenal.def, p.x, p.y, p.x + Math.cos(a) * 7 * M, p.y + Math.sin(a) * 7 * M, me.id, 0, p.level);
    for (let i = 0; i < 60 * 3 && !g.ice.list.length; i++) g.step(1 / 60);
    return { patches: g.ice.list.length, thrown: window.__me.stats.n['frost.thrown'] ?? 0 };
  });
  await drawn(() => window.__renderer.scene.frost.patches.count > 0, 5000);
  const drawnIce = await game(() => window.__renderer.scene.frost.patches.count);
  await shot('2h-ice');
  check('frost: a snow bomb on the ground leaves a patch of ice, drawn there', iced2.patches > 0 && drawnIce > 0, JSON.stringify({ iced2, drawnIce }));
  await game(() => { window.__game.ice.reset(); window.__me.arsenal.held = 'snowball'; });

  // ---- a bridge is a level of its own: a car driven onto it at its end is up on its deck, and passes over a car on the street under it
  const bridge = await game(() => {
    const g = window.__game, M = 14;
    const deck = g.world.roads.filter((r) => r.level > 0 && r.ends[0].to === 0 && r.length > 80 * M).sort((a, b) => b.length - a.length)[0];
    if (!deck) return null;
    const [a, b] = deck.pts, len = Math.hypot(b.x - a.x, b.y - a.y), dx = (b.x - a.x) / len, dy = (b.y - a.y) / len;
    const quiet = (x, y) => { for (const o of g.vehicles) if (o !== car && o !== under && Math.hypot(o.x - x, o.y - y) < 30 * M) o.alive = false; };
    let under = null;
    // from 12 m before its end, along it
    const car = g.spawnVehicle('golf', a.x - dx * 12 * M, a.y - dy * 12 * M, Math.atan2(dy, dx));
    // the bridge may be far from the player: the traffic does not take these two off the streets
    car.persistent = true;
    const before = car.level;
    let i = 1, driven = 0;
    for (let k = 0; k < 60 * 12 && driven < 60 * M && i < deck.pts.length; k++) {
      const t = deck.pts[i], d = Math.hypot(t.x - car.x, t.y - car.y);
      if (d < 4 * M) { i++; continue; }
      car.vx = ((t.x - car.x) / d) * 14 * M;
      car.vy = ((t.y - car.y) / d) * 14 * M;
      quiet(car.x, car.y);
      g.step(1 / 60);
      driven += 14 * M / 60;
    }
    const on = car.level;
    // a car on the street right under it, and the one on the deck driven back and forth over it
    car.vx = car.vy = 0;
    under = g.spawnVehicle('golf', car.x, car.y, car.angle + 1.2);
    under.persistent = true;
    const at = { x: under.x, y: under.y };
    for (let k = 0; k < 120; k++) { quiet(car.x, car.y); g.step(1 / 60); }
    const out = { before, on, far: Math.round(Math.hypot(car.x - window.__me.player.x, car.y - window.__me.player.y) / M), alive: car.alive, still: Math.hypot(under.x - at.x, under.y - at.y) / M, dents: car.dents.length + under.dents.length, under: under.level };
    car.alive = under.alive = false;
    return out;
  });
  check(
    'a car driven onto a bridge at its end is up on its deck, and a car on the street under it is not in its way',
    !!bridge && bridge.before === 0 && bridge.on > 0 && bridge.under === 0 && bridge.still < 0.05 && bridge.dents === 0,
    JSON.stringify(bridge),
  );
}
