import { photoChecks, monumentChecks } from './photos.mjs';

export async function views(ctx) {
  const { game, page, shot, steps, check, until, play, drawn, game0, shut } = ctx;
  // ---- a lorry with its trailer: take the wheel of a tractor unit, pull away and turn (real keys), the trailer follows
  await game(() => {
    const g = window.__game, me = window.__me, M = 14;
    const f = me.focus();
    const tractor = g.spawnVehicle('actros', f.x, f.y, 0);
    for (const o of g.vehicles) if (o !== tractor && o.towedById !== tractor.id && Math.hypot(o.x - tractor.x, o.y - tractor.y) < 40 * M) o.alive = false;
    if (me.player.vehicle) me.vehicleUse.leave(true);
    me.vehicleUse.enter(tractor);
    window.__artic = { tractor, trailerId: tractor.trailerId, from: { x: f.x, y: f.y }, worst: 0, bend: 0 };
  });
  const haul = (n) => game((n) => {
    const g = window.__game, me = window.__me, M = 14, a = window.__artic, t = a.tractor;
    const trailer = g.vehicles.find((v) => v.towedById === t.id);
    for (let i = 0; i < n && trailer; i++) {
      g.step(1 / 60);
      const h = t.localToWorld(-t.def.tows.at * M, 0), p = trailer.localToWorld(trailer.halfL - trailer.def.towed.kingpin * M, 0);
      a.worst = Math.max(a.worst, Math.hypot(h.x - p.x, h.y - p.y) / M);
      a.bend = Math.max(a.bend, Math.abs(Math.atan2(Math.sin(t.angle - trailer.angle), Math.cos(t.angle - trailer.angle))));
    }
    return !!trailer;
  }, n);
  await page.keyboard.down('w');
  await play(100);
  await haul(150);
  await page.keyboard.down('d');
  await play(100);
  const hasTrailer = await haul(200);
  await page.keyboard.up('d');
  await page.keyboard.up('w');
  await play(400);
  await shot('2d-lorry');
  const artic = await game(() => {
    const g = window.__game, me = window.__me, a = window.__artic, t = a.tractor;
    const out = { driving: me.player.vehicle === t, metres: Math.hypot(t.x - a.from.x, t.y - a.from.y) / 14, worst: a.worst, bend: a.bend };
    me.vehicleUse.leave(true);
    t.alive = false;
    return out;
  });
  artic.trailer = hasTrailer;
  await steps(2);
  const trailerGone = await game(() => !window.__game.vehicles.some((v) => v.id === window.__artic.trailerId));
  check('drives an articulated lorry: the trailer follows round the corner', artic.driving && artic.trailer && artic.metres > 10 && artic.worst < 0.1 && artic.bend > 0.15, JSON.stringify(artic));
  check('the trailer goes with its tractor', trailerGone);

  // ---- the maps: a chain's branch is marked with its own emblem, which our server has
  const emblems = await page.evaluate(async () => {
    const chains = [...new Set(window.__game.rooms.list.map((r) => r.def.chain).filter(Boolean))];
    const got = await Promise.all(chains.map(async (id) => {
      const img = new Image();
      img.src = `/logos/${id}.svg`;
      await img.decode().catch(() => {});
      return `${id}:${img.naturalWidth > 0 ? 'ok' : 'missing'}`;
    }));
    return { chains: chains.length, got };
  });
  check("the maps: every chain's emblem is drawn from our server", emblems.chains > 0 && emblems.got.every((g) => g.endsWith(':ok')), JSON.stringify(emblems));

  // ---- a police car: H switches its siren on and off, the car ahead pulls over to the kerb for it
  const lane = await game(() => {
    const g = window.__game, me = window.__me, M = 14;
    const civ = g.vehicles.find((v) => v.alive && v.brain?.kind === 'traffic' && v.brain.faction === 'civ' && v.brain.edge && v.speed > 3 * M && !v.def.towed && !v.def.tows);
    if (!civ) return null;
    const c = Math.cos(civ.angle), s = Math.sin(civ.angle);
    const unit = g.spawnVehicle('police', civ.x - c * 14 * M, civ.y - s * 14 * M, civ.angle);
    unit.playerOwned = true;
    me.vehicleUse.enter(unit);
    window.__siren = { unit, civ, speed: civ.speed };
    return civ.id;
  });
  await page.keyboard.press('h');
  const sirenOn = await until(() => window.__siren?.unit.sirenOn, 3000).then((h) => !!h);
  await steps(150);
  const yielded = await game(() => {
    const { unit, civ, speed } = window.__siren;
    return { on: unit.sirenOn, heard: window.__me.audio.sirenLevel, aside: civ.brain?.aside ?? -1, slowed: civ.speed < speed * 0.6, horn: unit.hornTimer };
  });
  await page.keyboard.press('h');
  const sirenOff = await until(() => window.__siren && !window.__siren.unit.sirenOn, 3000).then((h) => !!h);
  await game(() => {
    window.__me.vehicleUse.leave(true);
    window.__siren.unit.alive = false;
    // a knock the street gave the police car meanwhile (a star, an arrest) is no part of what comes next
    window.__me.wanted.clear();
  });
  check('a police car: H switches the siren on (heard, no horn) and off again', lane !== null && sirenOn && yielded.on && yielded.heard > 0.5 && yielded.horn <= 0 && sirenOff, JSON.stringify({ lane, sirenOn, sirenOff, ...yielded }));
  check('the car ahead pulls over and slows for the siren', yielded.aside > 0.5 && yielded.slowed, JSON.stringify(yielded));

  // ---- the views, map, pause. V: third person ⇄ first person
  await page.keyboard.press('v');
  await until(() => window.__me.views.current.id === 'eye');
  // the mouse turns the view; W walks where you look (yaw set directly: no pointer lock headless)
  const walk = await game(() => {
    const g = window.__game, me = window.__me, p = me.player;
    p.lookYaw = p.angle + 1.1;
    p.lookPitch = 0;
    return { x: p.x, y: p.y, yaw: p.lookYaw };
  });
  await page.keyboard.down('w');
  await play(100);
  await steps(45);
  await page.keyboard.up('w');
  await play(400);
  const walked = await game(() => ({ x: window.__me.player.x, y: window.__me.player.y }));
  const off = Math.abs(Math.atan2(Math.sin(Math.atan2(walked.y - walk.y, walked.x - walk.x) - walk.yaw), Math.cos(Math.atan2(walked.y - walk.y, walked.x - walk.x) - walk.yaw)));
  const metres = Math.hypot(walked.x - walk.x, walked.y - walk.y) / 14;
  check('first person: W walks where you look', metres > 1 && off < 0.35, `${metres.toFixed(1)} m, ${((off * 180) / Math.PI).toFixed(0)}° off`);
  await shot('4-first-person');
  await page.keyboard.press('v');
  await until(() => window.__me.views.current.id === 'shoulder');
  await play(600);
  check('V switches back to third person', (await game(() => window.__me.views.current.id)) === 'shoulder');
  await shot('4-third-person');
  await page.keyboard.press('Tab');
  await until(() => window.__me.mapOpen);
  check('Tab opens the map', await game(() => window.__me.mapOpen));
  await shot('5-map');
  await page.keyboard.press('Tab');
  await until(() => !window.__me.mapOpen);
  await page.keyboard.press('Escape');
  await until(() => window.__me.state === 'paused' && window.__me.session.hasSave);
  const pause = await game(() => ({ state: window.__me.state, saved: window.__me.session.hasSave }));
  check('Esc pauses and saves', pause.state === 'paused' && pause.saved);
  await shot('5a-pause');
  // the diagnostics panel: ДАННИ on the pause screen shows it (kept in the browser), its first reading a second later, F3 hides it
  const diagBtn = await game(() => window.__me.ui.buttons.find((b) => b.id === 'diag')?.rect);
  if (diagBtn) await page.mouse.click(diagBtn.x + diagBtn.w / 2, diagBtn.y + diagBtn.h / 2);
  await drawn(() => window.__renderer.diag.reading !== null, 5000);
  const diag = await game(() => {
    const r = window.__renderer.diag.reading;
    return { on: window.__renderer.diag.on, kept: localStorage.getItem('poligona.diag'), fps: r?.fps ?? 0, calls: r?.draws.calls ?? 0, frameMs: r?.frameMs ?? 0, requests: !!r?.requests };
  });
  await shot('5e-diagnostics');
  await page.keyboard.press('F3');
  await drawn(() => !window.__renderer.diag.on);
  const diagOff = await game(() => ({ on: window.__renderer.diag.on, kept: localStorage.getItem('poligona.diag'), reading: window.__renderer.diag.reading }));
  check('the diagnostics panel: ДАННИ shows it with a reading a second (kept in the browser), F3 hides it', !!diagBtn && diag.on && diag.kept === '1' && diag.fps > 0 && diag.calls > 0 && diag.requests && !diagOff.on && diagOff.kept === '0' && diagOff.reading === null, JSON.stringify({ diag, diagOff: { ...diagOff, reading: !!diagOff.reading } }));
  // every few seconds the page tells our server of itself: the reading, the device, the player; the server takes it
  await drawn(() => window.__renderer.report.sent > 0 && window.__renderer.report.answered > 0, 10000);
  const told = await game(() => ({ sent: window.__renderer.report.sent, status: window.__renderer.report.answered, line: window.__renderer.report.last }));
  const tl = told.line;
  check(
    "the page tells our server of itself every few seconds: the reading, the device and the player, and the server takes it",
    told.sent > 0 && told.status === 204 && tl?.v === 1 && typeof tl.session === 'string' && tl.fps > 0 && tl.draws?.calls > 0 && !!tl.device?.gpu && tl.device.cores > 0 && !!tl.requests && typeof tl.at?.x === 'number' && ['playing', 'paused'].includes(tl.state),
    JSON.stringify({ lines: told.sent, status: told.status, line: tl && { v: tl.v, fps: tl.fps, state: tl.state, gpu: tl.device?.gpu, cores: tl.device?.cores, seconds: tl.seconds, keys: Object.keys(tl).length } }),
  );
  // achievements: the neighbourhood the game starts in is earned within moments, paid and kept in the save
  const earned = await game(() => ({ ids: window.__me.stats.seen.achievement ?? [], kept: JSON.parse(localStorage.getItem('poligona-nights-save-v1') ?? '{}').stats?.seen?.achievement ?? [], book: window.__game.achievements.list.length }));
  // (the district's map: its neighbourhoods have streets, the rest of Sofia only its parks and monuments)
  check('achievements: one is earned as soon as its stat gets there, and kept in the save', earned.ids.some((id) => id.startsWith('hood.in.')) && earned.kept.some((id) => id.startsWith('hood.in.')) && earned.kept.every((id) => earned.ids.includes(id)) && earned.book > 500, JSON.stringify({ earned: earned.ids.length, kept: earned.kept.length, book: earned.book, ids: earned.ids.slice(0, 8) }));
  // the stats page: its button on the pause screen, Esc back to the pause screen
  const statsBtn = await game(() => window.__me.ui.buttons.find((b) => b.id === 'stats')?.rect);
  if (statsBtn) await page.mouse.click(statsBtn.x + statsBtn.w / 2, statsBtn.y + statsBtn.h / 2);
  await until(() => window.__me.page.open === 'stats' && window.__me.ui.buttons.some((b) => b.id === 'page_back'));
  const statsPage = await game(() => ({ open: window.__me.page.open === 'stats', drive: window.__me.stats.n.drive ?? 0, districts: window.__me.stats.seen.district?.length ?? 0 }));
  await shot('5b-stats');
  check('the pause screen opens the stats page, with the km driven and the neighbourhood counted', statsPage.open && statsPage.drive > 2 && statsPage.districts >= 1, JSON.stringify(statsPage));
  await page.keyboard.press('Escape');
  await until(() => !window.__me.page.open);
  check('Esc on the stats page goes back to the pause screen', await game(() => !window.__me.page.open && window.__me.state === 'paused'));
  // the achievements page: its button on the pause screen, a tab, a page on, НАЗАД
  const achBtn = await game(() => window.__me.ui.buttons.find((b) => b.id === 'achievements')?.rect);
  if (achBtn) await page.mouse.click(achBtn.x + achBtn.w / 2, achBtn.y + achBtn.h / 2);
  await until(() => window.__me.page.open === 'achievements' && window.__me.ui.buttons.some((b) => b.id === 'ach_tab_6'));
  await shot('5c-achievements');
  const hoodTab = await game(() => window.__me.ui.buttons.find((b) => b.id === 'ach_tab_6')?.rect);
  if (hoodTab) await page.mouse.click(hoodTab.x + hoodTab.w / 2, hoodTab.y + hoodTab.h / 2);
  await until(() => window.__me.page.tab === 6 && window.__me.ui.buttons.some((b) => b.id === 'page_next'));
  // all of a tab's (given here) is a title, put on from the list on the top right; the save keeps it
  await game(() => window.__me.tally.found('achievement', 'all.road', ''));
  const titlesBtn = await game(() => window.__me.ui.buttons.find((b) => b.id === 'titles')?.rect);
  if (titlesBtn) await page.mouse.click(titlesBtn.x + titlesBtn.w / 2, titlesBtn.y + titlesBtn.h / 2);
  await until(() => window.__me.ui.buttons.some((b) => b.id === 'title:all.road'));
  const wear = await game(() => window.__me.ui.buttons.find((b) => b.id === 'title:all.road'));
  if (wear) await page.mouse.click(wear.rect.x + wear.rect.w / 2, wear.rect.y + wear.rect.h / 2);
  await until(() => !!window.__me.title);
  await shot('5c-achievements-title');
  const worn = await game(() => {
    window.__me.session.save();
    return { title: window.__me.title, kept: JSON.parse(localStorage.getItem('poligona-nights-save-v1') ?? '{}').title ?? '' };
  });
  check('a title chosen from the list on the achievements page is the player\'s, kept in the save', !!wear && worn.title === wear.id.slice('title:'.length) && worn.kept === worn.title, JSON.stringify(worn));
  await game(() => window.__me.page.choose('titles'));
  await until(() => window.__me.ui.buttons.some((b) => b.id === 'ach_tab_6'));
  const nextBtn = await game(() => window.__me.ui.buttons.find((b) => b.id === 'page_next')?.rect);
  if (nextBtn) await page.mouse.click(nextBtn.x + nextBtn.w / 2, nextBtn.y + nextBtn.h / 2);
  await until(() => window.__me.page.first > 0);
  await shot('5d-achievements-hoods');
  const achPage = await game(() => ({ open: window.__me.page.open, tab: window.__me.page.tab, first: window.__me.page.first, rows: window.__me.page.rows }));
  const backBtn = await game(() => window.__me.ui.buttons.find((b) => b.id === 'page_back')?.rect);
  if (backBtn) await page.mouse.click(backBtn.x + backBtn.w / 2, backBtn.y + backBtn.h / 2);
  await until(() => !window.__me.page.open);
  check('the pause screen opens the achievements page: a tab, a page on, НАЗАД back', achPage.open === 'achievements' && achPage.tab === 6 && achPage.first === achPage.rows && (await game(() => !window.__me.page.open && window.__me.state === 'paused')), JSON.stringify(achPage));
  // the daily paper: its button on the pause screen, a mission played straight from it, given up from it again
  const press = async (id) => {
    await until((b) => window.__me.ui.buttons.some((o) => o.id === b), 10000, id);
    const r = await game((b) => window.__me.ui.buttons.find((o) => o.id === b)?.rect, id);
    if (r) await page.mouse.click(r.x + r.w / 2, r.y + r.h / 2);
  };
  await press('paper');
  await until(() => window.__me.page.open === 'paper' && window.__me.ui.buttons.some((b) => b.id === 'daily:quick'));
  await shot('5e-paper');
  await press('daily:quick');
  await until(() => window.__me.state === 'playing' && !!window.__me.quests.active);
  const daily = await game(() => ({ state: window.__me.state, quest: window.__me.quests.active?.def.id ?? '', cars: window.__game.vehicles.filter((v) => v.alive && v.tag.startsWith('cheeky')).length, banner: window.__me.messages.banner?.title ?? '' }));
  await page.keyboard.press('Escape');
  await until(() => window.__me.state === 'paused');
  await press('paper');
  await press('daily:quick');
  await until(() => !window.__me.quests.active);
  const dropped = await game(() => ({ active: !!window.__me.quests.active, state: window.__me.daily.stateOf('quick'), page: window.__me.page.open }));
  check('the daily paper opens from the pause screen: a mission starts straight from it, and is given up from it', daily.state === 'playing' && daily.quest.startsWith('daily.') && daily.cars === 3 && !dropped.active && dropped.state === 'open' && dropped.page === 'paper', JSON.stringify({ daily, dropped }));
  await press('page_back');
  await until(() => !window.__me.page.open);
  await page.keyboard.press('Escape');
  await until(() => window.__me.state === 'playing');

  // ---- photo mode: C, the mouse turns the camera round the hero, Space takes a sharper picture into the album and gives the view back; the album on the pause screen, where it is saved as a file
  await photoChecks(ctx);
  // ---- a monument: its red column, a steady prompt near it, photo mode saying it is in the picture, a picture of it counts it and tells who it is for, ОК
  await monumentChecks(ctx);

  // ---- the day: T jumps to the next part of the day; a sunset over the west
  const day0 = await game(() => window.__game.clock.phase.id);
  await page.keyboard.press('t');
  await until((was) => window.__game.clock.phase.id !== was, 10000, day0);
  const day1 = await game(() => window.__game.clock.phase.id);
  check('T jumps to the next part of the day', day1 !== day0, `${day0} → ${day1}`);
  await game(() => {
    const g = window.__game, me = window.__me, p = me.player;
    g.clock.set(21.92);
    p.lookYaw = Math.PI;
    p.lookPitch = 0.12;
  });
  await play(600);
  await shot('4-sunset');
  // night: the street lamps come on and light the street round the player
  await game(() => {
    const g = window.__game, me = window.__me, p = me.player;
    g.clock.set(23.6);
    p.lookYaw = Math.PI / 2;
    p.lookPitch = 0.25;
  });
  await play(1500);
  const lamps = await game(() => {
    const lamps = window.__renderer.scene.lamps;
    return { lit: lamps.lit, on: lamps.uniforms.uLampOn.value };
  });
  await shot('4-night');
  check('street lamps light the night', lamps.lit > 4 && lamps.on > 0.9, JSON.stringify(lamps));
  // ... and so do the headlights of the cars round the player (their own car, whatever else is about); by day nothing does
  await game(() => {
    const g = window.__game, me = window.__me, p = me.player;
    const mine = p.vehicle;
    if (mine && !mine.wreck && !mine.onFire) return;
    if (mine) me.vehicleUse.leave(true);
    const f = me.focus();
    me.vehicleUse.enter(g.spawnVehicle(g.vehicles.find((v) => v.alive && !v.def.towed && !v.def.tows).def.id, f.x, f.y, 0));
  });
  await drawn(() => window.__renderer.scene.beams.count > 0);
  // the cars that light the city, once their light has been drawn into its map
  const beamsNight = await game(() => {
    const b = window.__renderer.scene.beams;
    return b.draws > 0 ? b.count : 0;
  });
  await game(() => window.__game.clock.set(12));
  await drawn(() => window.__renderer.scene.beams.count === 0);
  const beamsDay = await game(() => window.__renderer.scene.beams.count);
  check('headlights light the street ahead of the cars at night, and not by day', beamsNight > 0 && beamsDay === 0, `${beamsNight} cars at night, ${beamsDay} by day`);

  // ---- a minute of simulation with the street running (and the clock: 16 hours of day in 9 minutes)
  const soak = await game(() => {
    const g = window.__game, me = window.__me;
    const t0 = performance.now();
    g.clock.set(9);
    for (let i = 0; i < 3600; i++) g.step(1 / 60);
    return { ms: performance.now() - t0, vehicles: g.vehicles.length, npcs: g.npcs.length, hour: g.clock.hour };
  });
  check('60 s of simulation', soak.vehicles > 5 && soak.npcs > 5, `${(soak.ms / 3600).toFixed(2)} ms/step, ${soak.vehicles} cars, ${soak.npcs} people`);
  check('the clock runs: a minute is 1 h 47 min of day', Math.abs(soak.hour - (9 + 16 / 9)) < 0.05, `09:00 → ${soak.hour.toFixed(2)} h`);

  // ---- far from Poligona life still spawns round the player
  await game(() => {
    const g = window.__game, me = window.__me;
    const b = g.world.bounds;
    const hit = g.world.nav.nearestEdge(b.minX + (b.maxX - b.minX) * 0.12, b.minY + (b.maxY - b.minY) * 0.82, 6000);
    const p = me.player;
    if (p.vehicle) p.vehicle = null;
    p.x = p.px = hit.x;
    p.y = p.py = hit.y;
    for (let i = 0; i < 30; i++) g.step(1 / 60);
  });
  // let the camera follow (people the old view still sees are not taken away)
  await play(600);
  const far = await game(() => {
    const g = window.__game, me = window.__me;
    const p = me.player;
    for (let i = 0; i < 600; i++) g.step(1 / 60);
    const near = (e) => Math.hypot(e.x - p.x, e.y - p.y) < 120 * 14;
    return { x: Math.round(p.x / 14), y: Math.round(p.y / 14), cars: g.vehicles.filter(near).length, people: g.npcs.filter(near).length };
  });
  await play(800);
  await shot('6-far-edge');
  check('life at the far edge of the map', far.cars > 2 && far.people > 2, `at ${far.x},${far.y} m: ${far.cars} cars, ${far.people} people`);

  // ---- without the aerial photos (how a public build looks): the maps fall back to OSM
  await page.goto(`${game0}&imagery=off`);
  await drawn(() => window.__game && window.__renderer, 60000);
  await page.keyboard.press('n');
  await ctx.putPaperAway(page);
  await play(1500);
  await page.keyboard.press('Tab');
  await until(() => window.__me.mapOpen);
  await play(500);
  const plain = await game(() => ({ imagery: window.__game.world.imagery, state: window.__me.state, map: window.__me.mapOpen }));
  await shot('7-no-imagery-map');
  check('plays without aerial photos', plain.imagery === null && plain.state === 'playing' && plain.map);
  await play(500);
  // the phone gets the (software) GPU to itself
  await shut(page);
}
