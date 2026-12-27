import { existsSync, readdirSync } from 'node:fs';
import { inAlbum } from './photos.mjs';
import { PATIENCE, playersOf } from './players.mjs';

/** The shared world: two players join by name from the menu, see each other, play together, and one comes back on another device. */
export async function sharedChecks(run) {
  const { check, outDir, shut } = run;
  const world = await run.openWorld('shared');
  if (!world) return check('shared world: the game server is built', false, 'no dist-server/main.js (npm run check builds it)');
  const { health, port, files } = world;
  const { toldPlace, pressUntil, clickUntil, goOn, stand, bannered, apart, opened, ask, askIn, join } = playersOf(run, world);
  // Ана's browser holds the note of a page that was playing and ended without a goodbye (a phone killed the tab)
  const anaIn = join('Ана', () => {
    if (!sessionStorage.getItem('smoke.crumb')) localStorage.setItem('poligona.crumb', JSON.stringify({ since: Date.now() - 95000, at: Date.now() - 5000, shown: true, playing: true, bye: false, note: { step: 3, fps: 24, touch: true } }));
    sessionStorage.setItem('smoke.crumb', '1');
  });
  // Боби's password has digits in it
  const [a, b] = await Promise.all([anaIn, join('Боби', null, 'zelen42')]);
  check('shared world: the menu offers it, НОВ ИГРАЧ with a name and a password (letters, or letters and digits) and you are in your car', a.ok && b.ok, world.log.trim().split('\n').slice(-2).join(' | '));
  check('players: НОВ ИГРАЧ makes the name with its password, and says so', a.banner === 'НОВ ИГРАЧ' && /joined: Ана \(new\)/.test(world.log), JSON.stringify({ banner: a.banner }));
  const goneLine = world.log.split('\n').find((l) => l.startsWith('[gone]')) ?? '';
  check('a page that ended without a word (a phone killed the tab): the next one tells the server, once', /"step":3/.test(goneLine) && /"played":90/.test(goneLine) && world.log.split('[gone]').length === 2, goneLine);
  check('shared world: the server counts both players', (await health())?.players === 2, JSON.stringify(await health()));
  // the tiles, the places and the map are answered by a process of their own (server/files.ts), so they never stop the world
  const mapFrom = async (at) => fetch(`http://127.0.0.1:${at}/api/map/index.json`).then((r) => r.status, () => 0);
  const filesOwn = { own: await mapFrom(files), world: await mapFrom(port), says: (await health())?.files };
  check('the game server answers the map from a process of its own (and from the world\'s, should that be down)', filesOwn.own === 200 && filesOwn.world === 200 && filesOwn.says === 'own process', JSON.stringify(filesOwn));
  await b.p.waitForFunction(() => window.__game.slots.some((s) => s.name === 'Ана' && s.player.vehicle), null, { timeout: PATIENCE }).catch(() => {});
  const seen = await b.p.evaluate(() => {
    const ana = window.__game.slots.find((s) => s.name === 'Ана');
    return ana?.player.vehicle ? { x: ana.player.vehicle.x, y: ana.player.vehicle.y } : null;
  });
  check('shared world: each sees the other by name', !!seen && (await a.p.evaluate(() => window.__game.slots.some((s) => s.name === 'Боби'))));

  // the server counts a player's stats and tells their page what changed; the page saves them
  await a.p.waitForFunction(() => (window.__me.stats.n.time ?? 0) > 1 && (window.__me.stats.seen.district?.length ?? 0) > 0 && (window.__me.stats.seen.region?.length ?? 0) > 0 && (window.__me.stats.seen.achievement?.length ?? 0) > 0, null, { timeout: PATIENCE }).catch(() => {});
  const told = await a.p.evaluate(() => {
    window.__me.session.save();
    const kept = JSON.parse(localStorage.getItem('poligona-nights-save-v1') ?? '{}').stats ?? {};
    return { time: window.__me.stats.n.time ?? 0, districts: window.__me.stats.seen.district?.length ?? 0, regions: window.__me.stats.seen.region?.length ?? 0, sights: window.__game.sights.count('monument'), kept: kept.n?.time ?? 0, earned: window.__me.stats.seen.achievement?.length ?? 0, book: window.__game.achievements.list.length };
  });
  check('shared world: the server counts the stats, the page is told them and saves them', told.time > 1 && told.districts > 0 && told.kept > 1, JSON.stringify(told));
  check("shared world: the server finds the sights round a player (the region they stand in), the page is told how many there are", told.regions > 0 && told.sights > 100, JSON.stringify(told));
  check('shared world: the server earns the achievements, the page is told them and knows the same book', told.earned > 0 && told.book > 500, JSON.stringify(told));
  // the banner of one earned names it and says, under it, what was done
  const achBanner = await a.p
    .waitForFunction(() => window.__smokeBanners.find((b) => (window.__me.stats.seen.achievement ?? []).some((id) => {
      const d = window.__game.achievements.get(id);
      return !!d && b.subtitle.startsWith(d.name) && b.detail === d.text;
    })), null, { timeout: PATIENCE, polling: 200 })
    .then((h) => h.jsonValue(), async () => ({ none: await a.p.evaluate(() => window.__smokeBanners) }));
  check("shared world: an achievement's banner says under its name what was done", !!achBanner?.detail, JSON.stringify(achBanner));
  // Ана goes by one she earned: the server hears it, keeps it, and Боби sees it under her name
  {
    const id = await a.p.evaluate(() => {
      const id = window.__me.stats.seen.achievement?.find((a) => a.startsWith('hood.in.')) ?? '';
      window.__me.controls.intend({ do: 'title', id });
      return id;
    });
    await a.p.waitForFunction((id) => window.__me.title === id, id, { timeout: PATIENCE }).catch(() => {});
    await b.p.waitForFunction((id) => window.__game.slots.find((s) => s.name === 'Ана')?.title === id, id, { timeout: PATIENCE }).catch(() => {});
    const her = await b.p.evaluate(() => {
      const ana = window.__game.slots.find((s) => s.name === 'Ана');
      return { title: ana?.title ?? '', words: ana ? (window.__game.achievements.get(ana.title)?.name ?? '') : '' };
    });
    const mine = await a.p.evaluate(() => window.__me.title);
    // One not earned is refused, for that and not for coming too soon after the last (`TITLE_EVERY`): asked for after
    // that wait, and going by none right behind it is taken at once, which it would not be had the title changed.
    await a.p.evaluate(() => (window.__titleAt = window.__game.time));
    await a.p.waitForFunction(() => window.__game.time > window.__titleAt + 1.5, null, { timeout: PATIENCE }).catch(() => {});
    const still = await a.p.evaluate(() => new Promise((done) => {
      const me = window.__me, end = performance.now() + 20000;
      let seen = me.title;
      me.controls.intend({ do: 'title', id: 'air.ceiling' });
      me.controls.intend({ do: 'title', id: '' });
      (function look() {
        if (me.title === 'air.ceiling') seen = me.title;
        if (!me.title || performance.now() > end) return done(me.title === '' ? seen : `${me.title}, not taken off`);
        requestAnimationFrame(look);
      })();
    }));
    check('shared world: a title chosen is the server\'s, told back, and seen by the others under the name', !!id && mine === id && her.title === id && !!her.words && still === id, JSON.stringify({ id, mine, her, still }));
  }
  // the players page: Ана pauses, ИГРАЧИТЕ lists both of them, Боби's row opens his profile as the server tells it, НАЗАД back
  {
    const click = async (p, id) => {
      const r = await p.evaluate((id) => window.__me.ui.buttons.find((b) => b.id === id)?.rect, id);
      if (r) await p.mouse.click(r.x + r.w / 2, r.y + r.h / 2);
      return !!r;
    };
    const bobiId = await b.p.evaluate(() => window.__me.id);
    await a.p.keyboard.press('Escape');
    await a.p.waitForFunction(() => window.__me.state === 'paused' && window.__me.ui.buttons.some((b) => b.id === 'players'), null, { timeout: PATIENCE }).catch(() => {});
    await click(a.p, 'players');
    await a.p.waitForFunction((id) => window.__me.page.open === 'players' && window.__me.ui.buttons.some((b) => b.id === `player:${id}`), bobiId, { timeout: PATIENCE }).catch(() => {});
    const listed = await a.p.evaluate(() => window.__me.ui.buttons.filter((b) => b.id.startsWith('player:')).length);
    await a.p.screenshot({ path: `${outDir}/9a-players.jpg`, type: 'jpeg', quality: 80 });
    await click(a.p, `player:${bobiId}`);
    await a.p.waitForFunction((id) => window.__me.page.who === id, bobiId, { timeout: PATIENCE }).catch(() => {});
    await a.p.waitForTimeout(300);
    await a.p.screenshot({ path: `${outDir}/9b-profile.jpg`, type: 'jpeg', quality: 80 });
    let his = null, own = null;
    // (told every couple of seconds: what he earned just now may still be on its way)
    for (const end = Date.now() + PATIENCE; Date.now() < end; ) {
      his = await a.p.evaluate((id) => window.__game.slots.find((s) => s.id === id)?.profile.read() ?? null, bobiId);
      own = await b.p.evaluate(() => window.__me.profile.read());
      if (his && his.earned > 0 && his.newest[0] === own.newest[0]) break;
      await a.p.waitForTimeout(300);
    }
    await click(a.p, 'page_back');
    await a.p.waitForFunction(() => !window.__me.page.who, null, { timeout: PATIENCE }).catch(() => {});
    const back = await a.p.evaluate(() => ({ open: window.__me.page.open, who: window.__me.page.who }));
    await click(a.p, 'page_back');
    await a.p.waitForFunction(() => !window.__me.page.open, null, { timeout: PATIENCE }).catch(() => {});
    await a.p.keyboard.press('Escape');
    await a.p.waitForFunction(() => window.__me.state === 'playing' && !window.__me.halted, null, { timeout: PATIENCE }).catch(() => {});
    const playing = await a.p.evaluate(() => window.__me.state === 'playing' && !window.__me.halted);
    check(
      "shared world: the players page lists everyone, a row opens that player's profile as the server tells it, НАЗАД back to the list",
      listed === 2 && !!his && his.earned > 0 && his.counts.length === own.counts.length && his.newest[0] === own.newest[0] && back.open === 'players' && back.who === 0 && playing,
      JSON.stringify({ listed, his, own: { earned: own.earned, newest: own.newest }, back, playing }),
    );
  }

  // a player's page holds only the map round them (the server holds it all), and is told what the server placed on it
  const part = await a.p.evaluate(async () => {
    const g = window.__game, w = g.world, f = window.__me.focus();
    const all = (await (await fetch('api/map/index.json')).json()).cells.length;
    return {
      partial: w.partial, held: [...w.cellKeys].length, all, roads: w.roads.length, allRoads: w.stats.roads,
      walls: w.buildingGrid.queryRadius(f.x, f.y, 200 * 14).length, lamps: w.lampsNear(f.x, f.y, 200 * 14).length,
      phones: g.payphones.length, rooms: g.rooms.list.length, street: window.__me.gps.streetName,
      // the whole map from far off, for the Tab map: more main streets than this page holds cells of
      far: w.overview ? w.overview.roads.filter((r) => !w.holds(r.id)).length : -1,
    };
  });
  check(
    'shared world: the page holds only the cells round its player, with their walls and lamps; phones, rooms and the street name come from the server',
    part.partial && part.held > 4 && part.held < part.all / 2 && part.roads < part.allRoads && part.walls > 5 && part.lamps > 5 && part.phones > 0 && part.rooms > 0 && !!part.street && part.far > 0,
    JSON.stringify(part),
  );
  // the map follows a point: two kilometres on, the cells there are held and the ones left behind are let go
  const moved = await a.p.evaluate(async (ms) => {
    const w = window.__game.world, s = window.__stream, f = window.__me.focus();
    const asks = w.asks;
    const before = new Set(w.cellKeys);
    const x = Math.min(w.bounds.maxX - 300 * 14, f.x + 2000 * 14), y = f.y;
    // the page's own frames keep the map round the player: for this check the point is ours
    const update = s.update.bind(s);
    s.update = () => {};
    const tick = async () => {
      update(x, y);
      await new Promise((r) => setTimeout(r, 16));
    };
    const until = async (done, go) => {
      for (const end = performance.now() + ms; performance.now() < end && !done(); ) await go();
    };
    await until(() => s.ready(x, y) && s.pending === 0, tick);
    // a cell left behind goes one a frame
    for (let i = 0; i < 60; i++) await tick();
    const there = { ready: s.ready(x, y), held: [...w.cellKeys].length, kept: [...w.cellKeys].filter((k) => before.has(k)).length, walls: w.buildingGrid.queryRadius(x, y, 200 * 14).length };
    // and back to the player, where the page's own frames keep it
    s.update = update;
    const home = () => { const h = window.__me.focus(); return s.ready(h.x, h.y); };
    await until(() => home() && s.pending === 0, () => new Promise((r) => setTimeout(r, 16)));
    await new Promise((r) => setTimeout(r, 500));
    // playing on, nothing on the page asks for a route or a pavement: the road graphs (the server's work) are never built here
    // nor does it look for a place by its name (it holds part of the map: the server tells it where things are)
    return { ...there, before: before.size, back: home(), graphs: w.navs !== null, asked: w.asks - asks };
  }, PATIENCE);
  check(
    'shared world: the map follows the player, loading what comes into reach and letting go of what is left behind; the page builds no road graph and looks for no place by name',
    moved.ready && moved.walls > 0 && moved.kept < moved.before && moved.held < moved.before * 2 && moved.back && !moved.graphs && moved.asked === 0,
    JSON.stringify(moved),
  );

  // Ана drives into Боби's standing car: on her screen it moves in the step they touch, not a round trip later.
  // Counted in steps of the simulation (a headless page's frames are slow and uneven), on the cars as they are drawn.
  const knock = await a.p.evaluate(async () => {
    const g = window.__game, inp = window.__me.input, physics = g.physics;
    const bobi = g.slots.find((s) => s.name === 'Боби')?.player.vehicle, v = window.__me.player.vehicle;
    if (!bobi || !v) return { why: 'no cars' };
    const box = (o, grow = 0) => ({ x: o.x + o.ox, y: o.y + o.oy, angle: o.angle + o.oa, halfL: o.halfL + grow, halfW: o.halfW + grow });
    const depth = (grow = 0) => {
      const m = { nx: 0, ny: 0, depth: 0 };
      return physics.obbOverlap(box(v, grow), box(bobi, grow), m) ? m.depth : 0;
    };
    const drawn = () => ({ x: bobi.x + bobi.ox, y: bobi.y + bobi.oy });
    const far = (p, q) => Math.hypot(p.x - q.x, p.y - q.y) / 14;
    // where Боби's car was drawn at each step of the present
    const trail = [];
    let step = 0, touched = -1, pushed = -1, deepest = 0, base = null, stoodStill = 0, speed = 0, hit = 0;
    let stuck = 0, charge = false, since = 0;
    // Sample after the live step, including the glides and contact correction.
    const client = window.__client, advance = client.step;
    client.step = (dt) => {
      advance.call(client, dt);
      trail[step] = drawn();
      deepest = Math.max(deepest, depth());
      // a knock is a touch at speed: one car brushing the other as she turns or backs off hardly moves it
      if (touched < 0 && step > 40 && charge && speed > 5 && depth(0.05 * 14) > 0) {
        touched = step;
        hit = speed;
        // shoved from where it stood a moment before the touch; and it did stand there, well before
        base = trail[step - 4];
        stoodStill = far(trail[step - 10], trail[step - 40]);
        for (let k = step - 3; k < step && pushed < 0; k++) if (far(trail[k], base) > 0.03) pushed = k;
      }
      if (touched >= 0 && pushed < 0 && far(trail[step], base) > 0.03) pushed = step;
      speed = v.speed / 14;
      step++;
    };
    // back off to a run-up with the nose on Боби's car, then drive straight into it
    const t0 = performance.now();
    while (performance.now() - t0 < 90000) {
      await new Promise((r) => requestAnimationFrame(r));
      const t = performance.now() - t0;
      let d = Math.atan2(bobi.y - v.y, bobi.x - v.x) - v.angle;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      const dist = Math.hypot(bobi.x - v.x, bobi.y - v.y) / 14;
      if (!charge && ((dist > 22 && Math.abs(d) < 0.2) || t - since > 7000)) [charge, since] = [true, t];
      // held against a wall, or driven past: the other way for a while
      stuck = touched < 0 && Math.abs(v.speed) < 0.5 * 14 ? stuck + 1 : 0;
      if (touched < 0 && (stuck > 60 || (charge && Math.abs(d) > 1.5 && t - since > 1500))) [charge, since, stuck] = [!charge, t, 0];
      const go = touched < 0 || step - touched < 18;
      inp.hold('down', go && !charge);
      // a knock, not a wreck: the cars start as random top cars, and one that hits hard catches fire, and is gone with whoever was to ride in it
      inp.hold('up', go && charge && v.speed < 11 * 14);
      inp.hold('left', go && (charge ? d < -0.03 : d > 0.03));
      inp.hold('right', go && (charge ? d > 0.03 : d < -0.03));
      if (touched >= 0 && step - touched > 90) break;
    }
    for (const k of ['up', 'down', 'left', 'right']) inp.hold(k, false);
    client.step = advance;
    if (touched < 0) return { why: "Ана never reached Боби's car" };
    return { lagSteps: pushed < 0 ? null : pushed - touched, deep: +(deepest / 14).toFixed(3), shoved: +far(drawn(), base).toFixed(2), at: +hit.toFixed(1), stoodStill: +stoodStill.toFixed(3) };
  });
  check(
    'shared world: a knock shoves the other car on your screen in the step they touch, and they are never drawn inside each other',
    // shoved no more than 3 steps after the touch (the old way: 9 to 19 steps late), really shoved, and never
    // drawn deep in the other car. Early is no fault here: a headless page with a software GPU makes some 35
    // steps a second, so the server (60) drives on with the keys last held and is ahead of it; how exact the
    // browser is on a line that keeps up is tests/rollback.test.ts and tests/net.test.ts
    !knock.why && knock.lagSteps !== null && knock.lagSteps >= -12 && knock.lagSteps <= 3 && knock.shoved > 0.3 && knock.deep < 0.6,
    JSON.stringify(knock),
  );

  {
    const from = await b.p.evaluate(() => {
      const v = window.__game.slots.find((s) => s.name === 'Ана')?.player.vehicle;
      return v ? { x: v.x, y: v.y } : null;
    });
    // away from the crash, whichever way is open, while the name over her car is read (a name is not drawn from far off)
    const going = goOn(a.p, 6, true);
    const tags = await b.p.waitForFunction(() => window.__renderer.scene.tags.group.children.filter((c) => c.visible).length, null, { timeout: PATIENCE, polling: 50 }).then((h) => h.jsonValue(), () => 0);
    await going;
    await stand(a.p);
    // the car stands where she left it, on the other's screen too
    const own = await toldPlace(a.p);
    const sees = () => {
      const v = window.__game.slots.find((s) => s.name === 'Ана')?.player.vehicle;
      return v ? { x: v.x, y: v.y } : null;
    };
    await b.p.waitForFunction(`((q) => q && Math.hypot(q.x - ${own.x}, q.y - ${own.y}) < 14)((${sees})())`, null, { timeout: PATIENCE, polling: 50 }).catch(() => {});
    const theirs = await b.p.evaluate(sees);
    const watched = { drove: apart(own, from), saw: apart(theirs, from), off: apart(theirs, own) };
    await b.p.screenshot({ path: `${outDir}/9-shared-world.jpg`, type: 'jpeg', quality: 80 });
    check('shared world: one drives, the other sees the car go, with the name over it', watched.drove > 3 && watched.saw > 3 && watched.off < 1 && tags >= 1, JSON.stringify({ ...watched, tags }));
  }
  // the line to the server is told on screen, faintly, after the frames a second
  const line = await b.p.evaluate(() => window.__me.ui.line && { answer: Math.round(window.__me.ui.line.answer * 1000), gap: Math.round(window.__me.ui.line.gap * 1000) });
  check('shared world: the page tells how its line to the server is doing', !!line && line.answer >= 0 && line.answer < 2000 && line.gap > 0, JSON.stringify(line));

  // photo mode in the shared world: Боби is out of the action as on the map (the server is told only `halt`):
  // his car stands while he holds the gas, as Ана sees it, and drives again once he leaves
  const bobiCar = () => a.p.evaluate(() => {
    const v = window.__game.slots.find((s) => s.name === 'Боби')?.player.vehicle;
    return v ? { x: v.x, y: v.y } : null;
  });
  const own = () => b.p.evaluate(() => {
    const v = window.__me.player.vehicle;
    return { open: window.__me.photo.open, halted: window.__me.halted, throttle: v?.input.throttle ?? -1, brake: v?.input.brake ?? -1 };
  });
  // (a car still rolling from the knock is not photographed from: it stands first)
  await stand(b.p);
  await pressUntil(b.p, 'c', () => window.__me.photo.open);
  // (and has come to rest on Ана's screen too, which is a little behind his)
  await a.p.waitForFunction(() => {
    const v = window.__game.slots.find((s) => s.name === 'Боби')?.player.vehicle, was = window.__stood;
    window.__stood = v && { x: v.x, y: v.y };
    return !!v && !!was && Math.hypot(v.x - was.x, v.y - was.y) < 0.02 * 14;
  }, null, { timeout: PATIENCE, polling: 300 }).catch(() => {});
  await b.p.keyboard.down('w');
  await b.p.waitForFunction(() => window.__me.input.isDown('up'), null, { timeout: PATIENCE }).catch(() => {});
  let bFrom = null, bTo = null, stood = -1;
  // (the street goes on: a car that brushes his in that second and a half is not his gas, and another look is taken)
  const brushed = () => b.p.evaluate(() => {
    const v = window.__me.player.vehicle;
    return !!v && window.__game.vehicles.some((o) => o !== v && o.alive && Math.hypot(o.x - v.x, o.y - v.y) < o.halfL + v.halfL + 14 && Math.hypot(o.vx, o.vy) > 14);
  });
  for (let i = 0; i < 4; i++) {
    bFrom = await bobiCar();
    await b.p.waitForTimeout(1500);
    bTo = await bobiCar();
    stood = bFrom && bTo ? Math.hypot(bTo.x - bFrom.x, bTo.y - bFrom.y) / 14 : -1;
    if ((stood >= 0 && stood < 0.3) || !(await brushed())) break;
  }
  const inPhoto = await own();
  await pressUntil(b.p, 'c', () => !window.__me.photo.open);
  await b.p.waitForFunction(() => !window.__me.photo.open && window.__me.player.vehicle?.input.throttle === 1, null, { timeout: PATIENCE }).catch(() => {});
  const afterPhoto = await own();
  await b.p.keyboard.up('w');
  check(
    'shared world: in photo mode the car stands while its driver holds the gas, and drives again after',
    inPhoto.open && inPhoto.halted && inPhoto.throttle === 0 && inPhoto.brake === 1 && stood >= 0 && stood < 0.3 && !afterPhoto.open && afterPhoto.throttle === 1,
    JSON.stringify({ inPhoto, stood: +stood.toFixed(2), afterPhoto }),
  );

  // a picture Боби takes is kept by the server, for him alone: Ана's album does not have it
  // (the car stands first: photo mode is not offered while it drives)
  await stand(b.p);
  await pressUntil(b.p, 'c', () => window.__me.photo.open);
  await b.p.keyboard.press('Space');
  await b.p.waitForFunction(inAlbum, null, { timeout: PATIENCE }).catch(() => {});
  const albums = [];
  for (const q of [a.p, b.p]) albums.push(await q.evaluate(async () => {
    const shelf = window.__renderer.photos.album.shelf;
    const { max, ids } = await shelf.list();
    return { max, n: ids.length, bytes: ids[0] ? (await shelf.get(ids[0], false)).size : 0, server: 'headers' in shelf };
  }).catch((err) => ({ why: String(err) })));
  check("shared world: a picture taken is kept by the server in that player's album, and in nobody else's", albums[0].n === 0 && albums[1].n === 1 && albums[1].bytes > 10000 && albums[1].server, JSON.stringify(albums));

  // riding along: Боби gets out, walks up to Ана's standing car and gets in beside her (F);
  // she drives and he only rides, then once it stands he gets out again
  const anaCar = () => window.__game.slots.find((s) => s.name === 'Ана')?.player.vehicle;
  /** Боби walks to Ана's car and gets in beside her; she drives off with him, he cannot get out on the way, and does once it stands. */
  const ride = async () => {
    await stand(a.p);
    await stand(b.p);
    const outOwn = await pressUntil(b.p, 'f', () => !window.__me.player.vehicle);
    const why = await b.p.evaluate(() => ({ speed: +((window.__me.player.vehicle?.speed ?? 0) / 14).toFixed(1), toasts: window.__me.messages.toasts.map((t) => t.text), photo: window.__me.photo.open, halted: window.__me.halted, state: window.__me.state, dialog: window.__me.dialog.active }));
    const walked = outOwn && await b.p.waitForFunction((src) => {
      const me = window.__me, p = me.player, v = eval(src)();
      if (!v) return false;
      const c = Math.cos(v.angle), s = Math.sin(v.angle), dx = p.x - v.x, dy = p.y - v.y;
      const d = Math.hypot(Math.max(0, Math.abs(dx * c + dy * s) - v.halfL), Math.max(0, Math.abs(-dx * s + dy * c) - v.halfW)) / 14;
      // running at it; stuck on something (a parked car, a wall) for a moment, round it to one side
      const w = (window.__walk ??= { x: p.x, y: p.y, t: performance.now(), off: 0 });
      if (performance.now() - w.t > 1000) {
        w.off = Math.hypot(p.x - w.x, p.y - w.y) < 0.8 * 14 ? (w.off > 0 ? -1.1 : 1.1) : 0;
        Object.assign(w, { x: p.x, y: p.y, t: performance.now() });
      }
      p.lookYaw = Math.atan2(v.y - p.y, v.x - p.x) + w.off;
      // beside it, and F would take it: not a car parked nearer
      const there = me.vehicleUse.nearest(2.6 * 14) === v;
      me.input.hold('up', !there);
      me.input.hold('run', d > 3);
      return there;
    }, anaCar.toString(), { timeout: PATIENCE, polling: 50 }).then(() => true, () => false);
    await b.p.evaluate(() => (window.__me.input.hold('up', false), window.__me.input.hold('run', false)));
    await pressUntil(b.p, 'f', () => !!window.__me.player.vehicle);
    const inBeside = await a.p.waitForFunction(() => {
      const v = window.__me.player.vehicle;
      return !!v && window.__game.slots.find((s) => s.name === 'Боби')?.player.vehicle === v;
    }, null, { timeout: 5000 }).then(() => true, () => false);
    const at = () => a.p.evaluate(() => { const v = window.__me.player.vehicle; return v && { x: v.x, y: v.y }; });
    const rideFrom = await at();
    // he holds the wheel and tries the door as she drives: the car goes her way, with him in it
    await b.p.keyboard.down('a');
    const going = goOn(a.p, 30);
    const fast = await b.p.waitForFunction(() => Math.abs(window.__me.player.vehicle?.speed ?? 0) > 4 * 14, null, { timeout: 20000, polling: 30 }).then(() => true, () => false);
    await b.p.keyboard.press('f');
    await b.p.keyboard.up('a');
    const riding = await b.p.evaluate(() => ({ driving: !!window.__me.driving, inCar: !!window.__me.player.vehicle }));
    // the slowest she went in the half second his F had to be heard: under `ride.stopped` he may get out
    const slowest = await b.p.evaluate(() => new Promise((done) => {
      const end = performance.now() + 500;
      let least = Infinity;
      (function look() {
        const v = window.__me.player.vehicle;
        if (v) least = Math.min(least, Math.abs(v.speed) / 14);
        if (!v || performance.now() > end) done(+least.toFixed(1));
        else requestAnimationFrame(look);
      })();
    }));
    const heldIn = await b.p.evaluate(() => !!window.__me.player.vehicle);
    await going;
    await stand(a.p);
    const rode = await a.p.evaluate((from) => {
      const v = window.__me.player.vehicle, bobi = window.__game.slots.find((s) => s.name === 'Боби');
      return { moved: v && from ? Math.hypot(v.x - from.x, v.y - from.y) / 14 : 0, with: v && bobi ? Math.hypot(bobi.player.x - v.x, bobi.player.y - v.y) / 14 : -1 };
    }, rideFrom);
    const gotOff = await pressUntil(b.p, 'f', () => !window.__me.player.vehicle);
    return { ok: walked && inBeside && !riding.driving && riding.inCar && heldIn && rode.moved > 2.5 && rode.with >= 0 && rode.with < 1.5 && gotOff, broke: inBeside && (riding.driving || (fast && slowest > 2.5 && !heldIn)), why, walked, inBeside, fast, slowest, riding, heldIn, moved: +rode.moved.toFixed(1), with: +rode.with.toFixed(2), gotOff };
  };
  // the street is alive: a car that stops them, or one parked nearer than hers as he presses F, is another go, told in the report;
  // a passenger who drives, or gets out of a moving car, is a fault of the game and none
  const rides = [];
  while (rides.length < 3 && !rides.at(-1)?.ok && !rides.at(-1)?.broke) rides.push(await ride());
  check(
    'shared world: one gets into another\'s car beside them and only rides, out again once it stands',
    rides.at(-1).ok,
    JSON.stringify(rides),
  );
  // together, as the server counted it and told each page: they met, she carried him, he rode with her, her car bumped his
  await a.p.waitForFunction(() => (window.__me.stats.n.carry ?? 0) > 2 && (window.__me.stats.n.bump ?? 0) > 0 && (window.__me.stats.seen.player?.length ?? 0) > 0, null, { timeout: PATIENCE }).catch(() => {});
  await b.p.waitForFunction(() => (window.__me.stats.n.ride ?? 0) > 2, null, { timeout: PATIENCE }).catch(() => {});
  const two = {
    ana: await a.p.evaluate(() => ({ met: window.__me.stats.seen.player ?? [], carry: +((window.__me.stats.n.carry ?? 0)).toFixed(1), aboard: window.__me.stats.best.aboard ?? 0, bump: window.__me.stats.n.bump ?? 0, meet: window.__me.stats.seen.achievement?.includes('two.meet1') })),
    bobi: await b.p.evaluate(() => ({ met: window.__me.stats.seen.player ?? [], ride: +((window.__me.stats.n.ride ?? 0)).toFixed(1), carry: window.__me.stats.n.carry ?? 0 })),
  };
  check(
    'shared world: together counts: the players met, one carried and how many at once, the km ridden, a car bumped into another player\'s',
    two.ana.met.includes('боби') && two.bobi.met.includes('ана') && two.ana.carry > 2 && two.ana.aboard === 1 && two.bobi.ride > 2 && two.bobi.carry === 0 && two.ana.bump >= 1 && two.ana.meet,
    JSON.stringify(two),
  );

  // playing with ice together: both switch ЛЕД on on the pause screen, one starts freeze tag, each is on a team
  {
    const pause = async (p, want) => {
      await p.keyboard.press('Escape');
      await p.waitForFunction((id) => window.__me.state === 'paused' && window.__me.ui.buttons.some((b) => b.id === id), want, { timeout: PATIENCE }).catch(() => {});
    };
    const resume = async (p) => {
      await p.keyboard.press('Escape');
      await p.waitForFunction(() => window.__me.state === 'playing' && !window.__me.halted, null, { timeout: PATIENCE }).catch(() => {});
    };
    // a round is for players on foot: Ана gets out of her car
    await stand(a.p);
    await pressUntil(a.p, 'f', () => !window.__me.player.vehicle);
    for (const p of [b.p, a.p]) {
      await pause(p, 'ice');
      await clickUntil(p, 'ice', () => window.__me.icePlay);
      if (p === b.p) await resume(p);
    }
    // she presses it once the server has Боби back in play too: until then it finds too few of them, and says so
    const offered = await clickUntil(a.p, 'tag', () => window.__me.tagTeam > 0);
    const said = await a.p.evaluate(() => ({ toasts: window.__me.messages.toasts.map((t) => t.text), banner: window.__me.messages.banner?.subtitle ?? '' }));
    await resume(a.p);
    const team = (p) => p.waitForFunction(() => window.__me.tagTeam > 0, null, { timeout: PATIENCE }).then(() => p.evaluate(() => window.__me.tagTeam)).catch(() => 0);
    const teams = [await team(a.p), await team(b.p)];
    const aId = await a.p.evaluate(() => window.__me.id);
    const flake = await b.p.evaluate((id) => !!window.__game.slots.find((s) => s.id === id)?.icePlay, aId);
    await a.p.screenshot({ path: `${outDir}/9c-freeze-tag.jpg`, type: 'jpeg', quality: 80 });
    // both off again: out of the round, which ends
    for (const p of [a.p, b.p]) {
      await pause(p, 'ice');
      await clickUntil(p, 'ice', () => !window.__me.icePlay && !window.__me.tagTeam);
      await resume(p);
    }
    const after = [await a.p.evaluate(() => window.__me.tagTeam), await b.p.evaluate(() => window.__me.tagTeam)];
    check(
      'shared world: ЛЕД on the pause screen, a snowflake by the name; ГОНЕНИЦА puts both on opposite teams; ЛЕД off ends it',
      offered && teams[0] > 0 && teams[1] > 0 && teams[0] !== teams[1] && flake && after[0] === 0 && after[1] === 0,
      JSON.stringify({ offered, said, teams, flake, after }),
    );
  }

  /** Where Ана was when she closed her last page. */
  let anaLeft = null;
  // Ана's line goes quiet (a phone changing networks): the same device on a new line takes her name over, with what she has
  {
    const kept = await a.p.evaluate(() => localStorage.getItem('poligona-nights-devices'));
    const cash = await a.p.evaluate(() => window.__me.player.cash);
    await a.p.evaluate(() => (window.__client.frame = () => {}));
    const t = await opened((devices) => localStorage.setItem('poligona-nights-devices', devices), kept);
    let said = '';
    // no password typed: the device's own key for the name
    for (let i = 0; i < 8 && said !== 'in'; i++) {
      await t.p.waitForTimeout(1000);
      said = await ask(t.p, 'Ана', '');
    }
    await t.p.waitForFunction(() => window.__me.player.cash > 0, null, { timeout: PATIENCE }).catch(() => {});
    const now = await t.p.evaluate(() => ({ name: window.__me.name, cash: window.__me.player.cash }));
    const one = (await health())?.players;
    check('players: the same device on a new line takes over its name from a line gone quiet, with what the player has', said === 'in' && now.name === 'Ана' && now.cash >= cash && one === 2 && /Ана came back on a new line/.test(world.log), JSON.stringify({ said, ...now, was: cash, players: one, kept: !!kept }));
    anaLeft = await toldPlace(t.p);
    await shut(t.ctx);
  }
  await shut(a.ctx);
  await shut(b.ctx);

  // Ана comes back on another device: a wrong password is refused, the right one (once this machine has waited) brings what the server kept of her
  /** What this device keeps of Ана, for a player who comes after her on it. */
  let anaDevice = null;
  {
    const t = await opened();
    const wrong = await ask(t.p, 'ана', 'kotkatx');
    const right = await askIn(t.p, 'ана', 'kotkata');
    await t.p.waitForFunction(() => (window.__me.stats.n.time ?? 0) > 0, null, { timeout: PATIENCE }).catch(() => {});
    const back = await t.p.evaluate(() => ({
      name: window.__me.name, time: window.__me.stats.n.time ?? 0, earned: window.__me.stats.seen.achievement?.length ?? 0, banner: window.__smokeBanners.some((b) => b.title === 'НОВ ИГРАЧ') ? 'НОВ ИГРАЧ' : '',
      devices: localStorage.getItem('poligona-nights-devices') ?? '',
      // the password itself is never kept in the browser
      kept: Object.keys(localStorage).some((k) => localStorage.getItem(k)?.includes('kotkata')),
    }));
    const kin = existsSync(world.players) ? readdirSync(world.players).length : 0;
    const kept = (await health())?.kept;
    check(
      'players: ВХОД with a wrong password is refused; the right one, on another device, brings the progress the server kept, and the device keeps a key for it, never the password',
      /Грешна парола за „ана“/.test(wrong) && right === 'in' && back.name === 'Ана' && back.time >= told.time && back.earned >= told.earned && back.banner !== 'НОВ ИГРАЧ' && /^\{"ана":"[\w-]{10,}"\}$/.test(back.devices) && !back.kept && kin >= 2 && kept?.failed === 0,
      JSON.stringify({ wrong, right, ...back, kin, kept }),
    );
    anaDevice = { name: await t.p.evaluate(() => localStorage.getItem('poligona-nights-name')), devices: back.devices, time: back.time };
    // she closed her page in her car somewhere in the city: she comes back there, in the same car (not at the start)
    const here = await toldPlace(t.p, anaLeft);
    check('players: closing the page and coming back, a player is where they were, in the same car', (anaLeft?.x || anaLeft?.y) && apart(here, anaLeft) < 6 && here.car === anaLeft?.car, JSON.stringify({ left: anaLeft, here, metres: +apart(here, anaLeft).toFixed(1) }));
    await shut(t.ctx);
  }

  // a new player on the device Ана played on: ▶ ИГРАЙ plays as her, and „Нов акаунт“ starts from nothing
  {
    const t = await opened(({ name, devices }) => {
      localStorage.setItem('poligona-nights-name', name);
      localStorage.setItem('poligona-nights-devices', devices);
    }, anaDevice);
    await t.p.waitForSelector('form [data-play]', { timeout: PATIENCE }).catch(() => {});
    const playsAs = await t.p.textContent('form [data-who]').catch(() => '');
    const ways = await t.p.evaluate(() => ['[data-play]:not([data-guest])', '[data-guest]', '[data-side=login]', '[data-side=make]'].every((q) => (document.querySelector(`form .join-pick ${q}`)?.getBoundingClientRect().height ?? 0) > 0));
    // her name typed on the form asks for no password either
    await t.p.click('form [data-side=login]:visible').catch(() => {});
    await t.p.fill('form input[name=name]', 'ана').catch(() => {});
    const form = await t.p.getAttribute('form input[name=password]', 'placeholder').catch(() => '');
    const said = await askIn(t.p, 'Вики', 'plovdivski', true);
    await t.p.waitForFunction(() => (window.__me.stats.n.time ?? 0) > 0, null, { timeout: PATIENCE }).catch(() => {});
    const banner = await bannered(t.p, 'НОВ ИГРАЧ');
    const viki = await t.p.evaluate(() => ({ name: window.__me.name, time: window.__me.stats.n.time ?? 0, earned: window.__me.stats.seen.achievement ?? [], met: window.__me.stats.seen.player ?? [], quests: window.__me.quests.completed.size }));
    check(
      'players: a device Ана played on offers ▶ ИГРАЙ as her, and a guest, another account and a new one beside it; her name typed asks for no password; a new player on it starts from nothing (none of her stats or achievements)',
      playsAs === 'Ана' && ways && form === 'не е нужна тук' && said === 'in' && viki.name === 'Вики' && banner === 'НОВ ИГРАЧ' && viki.time < anaDevice.time / 2 && !viki.earned.includes('two.meet1') && viki.met.length === 0 && viki.quests === 0,
      JSON.stringify({ playsAs, ways, form, said, banner, ...viki, earned: viki.earned.length, her: anaDevice.time }),
    );
    await shut(t.ctx);
  }
}
