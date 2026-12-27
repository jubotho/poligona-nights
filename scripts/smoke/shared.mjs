import { existsSync, readdirSync } from 'node:fs';
import { inAlbum } from './photos.mjs';

/** The shared world: two players join by name from the menu, see each other, and one drives while the other watches. */
export async function sharedChecks(run) {
  const { check, gamePort, startServer, device, watch, shared0, outDir, shut, reloaded, closing, putPaperAway } = run;
  if (!run.gameServer) return check('shared world: the game server is built', false, 'no dist-server/main.js (npm run check builds it)');
  const health = async () => {
    try {
      return await (await fetch(`http://127.0.0.1:${gamePort}/health`)).json();
    } catch {
      return null;
    }
  };
  for (let i = 0; i < 100 && !(await health()); i++) await new Promise((r) => setTimeout(r, 100));
  /** The server stops as a deploy stops it (SIGTERM: it writes what everyone has first) and starts again. */
  const restartServer = async () => {
    const old = run.gameServer;
    const gone = new Promise((done) => old.once('exit', done));
    old.kill('SIGTERM');
    const code = await Promise.race([gone, new Promise((done) => setTimeout(() => done('still running'), 30000))]);
    run.gameServer = startServer();
    for (let i = 0; i < 600 && !(await health()); i++) await new Promise((r) => setTimeout(r, 100));
    return code;
  };
  /** Where this page's player is (their car, if they are in one) as the server last told it. */
  const placeOf = () => {
    const p = window.__me.player, v = p.vehicle, b = v ?? p;
    return { x: b.x, y: b.y, car: v?.def.id ?? '' };
  };
  /** `placeOf` once the server has told this page where its player is (until then they stand at the origin), near `was` if given. */
  const toldPlace = async (p, was = null) => {
    await p
      .waitForFunction((was) => {
        const b = window.__me.player.vehicle ?? window.__me.player;
        return (b.x !== 0 || b.y !== 0) && (!was || Math.hypot(b.x - was.x, b.y - was.y) < 6 * 14);
      }, was, { timeout: 15000, polling: 100 })
      .catch(() => {});
    return p.evaluate(placeOf);
  };
  const apart = (p, q) => (p && q ? Math.hypot(p.x - q.x, p.y - q.y) / 14 : Infinity);
  /** A browser of its own (another device) on the menu, its name form open. */
  const opened = async (before, arg) => {
    const ctx = await device({ viewport: { width: 960, height: 600 } });
    if (before) await ctx.addInitScript(before, arg);
    const p = await ctx.newPage();
    watch(p);
    await p.goto(shared0);
    // a page of its own loads the menu's game afresh: on a slow machine (a laptop saving its battery) that takes a while
    await p.waitForFunction(() => window.__game && window.__renderer, null, { timeout: 60000 });
    const b = await p.evaluate(() => {
      const b = window.__me.ui.buttons.find((b) => b.id === 'shared');
      return b && { x: b.rect.x + b.rect.w / 2, y: b.rect.y + b.rect.h / 2 };
    });
    if (b) await p.mouse.click(b.x, b.y);
    return { ctx, p, ok: !!b };
  };
  /**
   * „Имам акаунт“ (or „Нов акаунт“: `make`), the name and the password, and Enter: 'in', or what the form says is wrong when it comes back. An empty
   * password: this device's key for the name, as a player's own device comes in.
   */
  const fillForm = async (p, name, password, make = false) => {
    const side = make ? 'make' : 'login';
    // (20 s: on a machine busy with other sessions' checks a press may take long to land)
    await p.waitForSelector('form[data-stage]:not([data-busy])', { timeout: 20000 }).catch(() => {});
    // on that side already (a refusal leaves the form open), or by its button
    if ((await p.getAttribute('form[data-stage]', 'data-stage', { timeout: 1000 }).catch(() => '')) !== side) await p.click(`form [data-side=${side}]:visible`, { timeout: 20000 }).catch(() => {});
    await p.waitForSelector('form input[name=password]', { timeout: 20000 }).catch(() => {});
    await p.fill('form input[name=name]', name, { timeout: 5000 }).catch(() => {});
    await p.fill('form input[name=password]', password, { timeout: 5000 }).catch(() => {});
  };
  const sendForm = async (p) => {
    // still on who plays: Enter there is ▶ ИГРАЙ, in as a guest
    if ((await p.getAttribute('form[data-stage]', 'data-stage', { timeout: 5000 }).catch(() => '')) === 'pick') return 'the form did not open';
    await p.keyboard.press('Enter');
    const said = await p
      .waitForFunction(() => {
        if (window.__game.shared) return 'in';
        const note = document.querySelector('form [data-note]');
        return note?.dataset.wrong === 'true' ? note.textContent : null;
      }, null, { timeout: 20000, polling: 100 })
      .then((h) => h.jsonValue(), () => 'nothing');
    if (said === 'in' && !(await putPaperAway(p)).greeting) return 'in, but the daily paper did not open';
    return said;
  };
  const ask = async (p, ...how) => {
    await fillForm(p, ...how);
    return sendForm(p);
  };
  /** `ask`, again after the wait the server says while wrong passwords from here slow it down. */
  const askIn = async (p, ...how) => {
    let said = await ask(p, ...how);
    for (let i = 0; i < 4 && /Много грешни пароли/.test(said); i++) {
      await p.waitForTimeout((Number(said.match(/(\d+) с/)?.[1] ?? 1) + 0.3) * 1000);
      said = await ask(p, ...how);
    }
    return said;
  };
  const join = async (name, before, password = 'kotkata') => {
    const { ctx, p, ok } = await opened(before);
    await askIn(p, name, password, true);
    await p.waitForFunction(() => window.__game.shared && window.__me.state === 'playing' && !!window.__me.player.vehicle, null, { timeout: 20000, polling: 100 }).catch(() => {});
    const banner = await p.evaluate(() => window.__me.messages.banner?.title ?? '');
    return { ctx, p, banner, ok: ok && (await p.evaluate(() => window.__game.shared && !!window.__me.player.vehicle)) };
  };
  // the page as a player opens it: one way in, the shared world, and Enter takes it
  {
    const ctx = await device({ viewport: { width: 960, height: 600 } });
    const p = await ctx.newPage();
    watch(p);
    await p.goto(shared0);
    await p.waitForFunction(() => window.__game && window.__renderer && window.__me.ui.buttons.length > 0, null, { timeout: 30000 }).catch(() => {});
    const ids = await p.evaluate(() => window.__me.ui.buttons.map((b) => b.id).join());
    await p.screenshot({ path: `${outDir}/8-menu.jpg`, type: 'jpeg', quality: 80 });
    await p.keyboard.press('Enter');
    const form = await p.waitForSelector('form [data-play]', { timeout: 5000 }).then(() => true, () => false);
    check('menu: a player is offered only the shared world, and Enter asks who plays (▶ ИГРАЙ first)', ids === 'shared' && form, ids);
    await p.click('form [data-side=login]:visible').catch(() => {});
    await p.waitForSelector('form input', { timeout: 5000 }).catch(() => {});
    // a phone lying sideways with its keyboard up leaves a strip this high: the field and ВЛЕЗ fit
    // in it, and the field keeps its focus (losing it puts the keyboard away the moment it comes up)
    await p.focus('form input');
    await p.setViewportSize({ width: 960, height: 90 });
    const fits = await p
      .waitForFunction(() => {
        const inside = (el) => { const r = el?.getBoundingClientRect(); return !!r && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight; };
        return inside(document.querySelector('form input')) && inside(document.querySelector('form button[type=submit]'));
      }, null, { timeout: 5000, polling: 100 })
      .then(() => true, () => false);
    const focused = await p.evaluate(() => document.activeElement === document.querySelector('form input'));
    check('name form: fits the strip a sideways phone keyboard leaves, and the field keeps its focus', fits && focused, `fits ${fits}, focused ${focused}`);
    await shut(ctx);
  }
  // ИГРАЙ КАТО ГОСТ: in with one press, under a name the server gives; the same browser,
  // back on the title screen, comes back in as the same guest with the button that names it
  {
    const { ctx, p, ok } = await opened();
    const guestIn = async () => {
      await p.waitForSelector('form [data-guest]', { timeout: 5000 }).catch(() => {});
      const label = await p.textContent('form [data-who]').catch(() => '');
      await p.click('form [data-guest]').catch(() => {});
      const name = await p
        .waitForFunction(() => window.__game.shared && window.__me.name, null, { timeout: 20000, polling: 100 })
        .then((h) => h.jsonValue(), () => '');
      if (name) await putPaperAway(p);
      return { label, name };
    };
    const first = await guestIn();
    const banner = await p.evaluate(() => window.__me.messages.banner?.title ?? '');
    await reloaded(p);
    await p.waitForFunction(() => window.__game && window.__renderer && window.__me.ui.buttons.length > 0, null, { timeout: 60000 }).catch(() => {});
    const b = await p.evaluate(() => {
      const b = window.__me.ui.buttons.find((b) => b.id === 'shared');
      return b && { x: b.rect.x + b.rect.w / 2, y: b.rect.y + b.rect.h / 2 };
    });
    if (b) await p.mouse.click(b.x, b.y);
    const again = await guestIn();
    check(
      'guest: in with one press as „Гост …“, and back from the title screen as the same guest',
      ok && /^Гост \d+$/.test(first.name) && first.label === 'Играй веднага' && banner === 'ИГРАЕШ КАТО ГОСТ' && again.name === first.name && again.label === first.name,
      `${first.label} → ${first.name} (${banner}); ${again.label} → ${again.name}`,
    );
    await shut(ctx);
  }

  // Ана's browser holds the note of a page that was playing and ended without a goodbye (a phone killed the tab)
  const a = await join('Ана', () => {
    if (!sessionStorage.getItem('smoke.crumb')) localStorage.setItem('poligona.crumb', JSON.stringify({ since: Date.now() - 95000, at: Date.now() - 5000, shown: true, playing: true, bye: false, note: { step: 3, fps: 24, touch: true } }));
    sessionStorage.setItem('smoke.crumb', '1');
  });
  // every banner Ана's page shows, as the server tells it (an achievement's says what was done)
  await a.p.evaluate(() => {
    window.__smokeBanners = [];
    setInterval(() => {
      const m = window.__me.messages.banner;
      if (m && !window.__smokeBanners.some((x) => x.title === m.title && x.subtitle === m.subtitle)) window.__smokeBanners.push({ title: m.title, subtitle: m.subtitle, detail: m.detail });
    }, 100);
  });
  // Боби's password has digits in it
  const b = await join('Боби', null, 'zelen42');
  check('shared world: the menu offers it, НОВ ИГРАЧ with a name and a password (letters, or letters and digits) and you are in your car', a.ok && b.ok, run.gameLog.trim().split('\n').slice(-2).join(' | '));
  check('players: НОВ ИГРАЧ makes the name with its password, and says so', a.banner === 'НОВ ИГРАЧ' && /joined: Ана \(new\)/.test(run.gameLog), JSON.stringify({ banner: a.banner }));
  // what the form says when something is wrong: every case its own words
  {
    const t = await opened();
    const playing = await ask(t.p, 'боби', 'zelen42');
    const unknown = await ask(t.p, 'Никой', 'kotkata');
    const easy = await ask(t.p, 'Цеци', 'qwerty', true);
    const easyDigits = await ask(t.p, 'Цеци', 'qwerty123', true);
    const digits = await ask(t.p, 'Цеци', '20112012', true);
    const short = await ask(t.p, 'Цеци', 'kotka', true);
    const latin = await ask(t.p, 'Цеци', 'котката', true);
    const taken = await ask(t.p, 'АНА', 'plovdivski', true);
    // the name is put right without typing the password again
    const kept = await t.p.inputValue('form input[name=password]').catch(() => '');
    const said = { playing, unknown, easy, easyDigits, digits, short, latin, taken, kept };
    check(
      'players: the form says plainly what is wrong: the name plays now, no such player, a password too easy (with digits too), digits alone, too short, not Latin, the name taken (the password typed stays)',
      /„боби“ вече играе/i.test(playing) && /Няма играч „Никой“/.test(unknown) && /познава лесно/.test(easy) && /познава лесно/.test(easyDigits) && /добави и букви/.test(digits) && /от 6 до 12/.test(short) && /латински/.test(latin) && /„АНА“ е заето/.test(taken) && kept === 'plovdivski',
      JSON.stringify(said),
    );
    await shut(t.ctx);
  }
  const goneLine = run.gameLog.split('\n').find((l) => l.startsWith('[gone]')) ?? '';
  check('a page that ended without a word (a phone killed the tab): the next one tells the server, once', /"step":3/.test(goneLine) && /"played":90/.test(goneLine) && run.gameLog.split('[gone]').length === 2, goneLine);
  check('shared world: the server counts both players', (await health())?.players === 2, JSON.stringify(await health()));
  // the tiles, the places and the map are answered by a process of their own (server/files.ts), so they never stop the world
  const mapFrom = async (port) => fetch(`http://127.0.0.1:${port}/api/map/index.json`).then((r) => r.status, () => 0);
  const filesOwn = { own: await mapFrom(gamePort + 2000), world: await mapFrom(gamePort), says: (await health())?.files };
  check('the game server answers the map from a process of its own (and from the world\'s, should that be down)', filesOwn.own === 200 && filesOwn.world === 200 && filesOwn.says === 'own process', JSON.stringify(filesOwn));
  await b.p.waitForFunction(() => window.__game.slots.some((s) => s.name === 'Ана' && s.player.vehicle), null, { timeout: 5000 }).catch(() => {});
  const seen = await b.p.evaluate(() => {
    const ana = window.__game.slots.find((s) => s.name === 'Ана');
    return ana?.player.vehicle ? { x: ana.player.vehicle.x, y: ana.player.vehicle.y } : null;
  });
  check('shared world: each sees the other by name', !!seen && (await a.p.evaluate(() => window.__game.slots.some((s) => s.name === 'Боби'))));

  // the server counts a player's stats and tells their page what changed; the page saves them
  await a.p.waitForFunction(() => (window.__me.stats.n.time ?? 0) > 1 && (window.__me.stats.seen.district?.length ?? 0) > 0 && (window.__me.stats.seen.region?.length ?? 0) > 0 && (window.__me.stats.seen.achievement?.length ?? 0) > 0, null, { timeout: 10000 }).catch(() => {});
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
    })), null, { timeout: 15000, polling: 200 })
    .then((h) => h.jsonValue(), async () => ({ none: await a.p.evaluate(() => window.__smokeBanners) }));
  check("shared world: an achievement's banner says under its name what was done", !!achBanner?.detail, JSON.stringify(achBanner));
  // Ана goes by one she earned: the server hears it, keeps it, and Боби sees it under her name
  {
    const id = await a.p.evaluate(() => {
      const id = window.__me.stats.seen.achievement?.find((a) => a.startsWith('hood.in.')) ?? '';
      window.__me.controls.intend({ do: 'title', id });
      return id;
    });
    await a.p.waitForFunction((id) => window.__me.title === id, id, { timeout: 5000 }).catch(() => {});
    await b.p.waitForFunction((id) => window.__game.slots.find((s) => s.name === 'Ана')?.title === id, id, { timeout: 5000 }).catch(() => {});
    const her = await b.p.evaluate(() => {
      const ana = window.__game.slots.find((s) => s.name === 'Ана');
      return { title: ana?.title ?? '', words: ana ? (window.__game.achievements.get(ana.title)?.name ?? '') : '' };
    });
    const mine = await a.p.evaluate(() => window.__me.title);
    // one not earned is refused
    await a.p.evaluate(() => window.__me.controls.intend({ do: 'title', id: 'air.ceiling' }));
    await a.p.waitForTimeout(400);
    const still = await a.p.evaluate(() => window.__me.title);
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
    await a.p.waitForFunction(() => window.__me.state === 'paused' && window.__me.ui.buttons.some((b) => b.id === 'players'), null, { timeout: 5000 }).catch(() => {});
    await click(a.p, 'players');
    await a.p.waitForFunction((id) => window.__me.page.open === 'players' && window.__me.ui.buttons.some((b) => b.id === `player:${id}`), bobiId, { timeout: 5000 }).catch(() => {});
    const listed = await a.p.evaluate(() => window.__me.ui.buttons.filter((b) => b.id.startsWith('player:')).length);
    await a.p.screenshot({ path: `${outDir}/9a-players.jpg`, type: 'jpeg', quality: 80 });
    await click(a.p, `player:${bobiId}`);
    await a.p.waitForFunction((id) => window.__me.page.who === id, bobiId, { timeout: 5000 }).catch(() => {});
    await a.p.waitForTimeout(300);
    await a.p.screenshot({ path: `${outDir}/9b-profile.jpg`, type: 'jpeg', quality: 80 });
    const his = await a.p.evaluate((id) => window.__game.slots.find((s) => s.id === id)?.profile.read() ?? null, bobiId);
    const own = await b.p.evaluate(() => window.__me.profile.read());
    await click(a.p, 'page_back');
    await a.p.waitForFunction(() => !window.__me.page.who, null, { timeout: 5000 }).catch(() => {});
    const back = await a.p.evaluate(() => ({ open: window.__me.page.open, who: window.__me.page.who }));
    await click(a.p, 'page_back');
    await a.p.waitForFunction(() => !window.__me.page.open, null, { timeout: 5000 }).catch(() => {});
    await a.p.keyboard.press('Escape');
    await a.p.waitForFunction(() => window.__me.state === 'playing' && !window.__me.halted, null, { timeout: 5000 }).catch(() => {});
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
  const moved = await a.p.evaluate(async () => {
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
    for (let i = 0; i < 600 && !(s.ready(x, y) && s.pending === 0); i++) await tick();
    // a cell left behind goes one a frame
    for (let i = 0; i < 60; i++) await tick();
    const there = { ready: s.ready(x, y), held: [...w.cellKeys].length, kept: [...w.cellKeys].filter((k) => before.has(k)).length, walls: w.buildingGrid.queryRadius(x, y, 200 * 14).length };
    // and back to the player, where the page's own frames keep it
    s.update = update;
    for (let i = 0; i < 900 && !(s.ready(f.x, f.y) && s.pending === 0); i++) await new Promise((r) => setTimeout(r, 16));
    await new Promise((r) => setTimeout(r, 500));
    // playing on, nothing on the page asks for a route or a pavement: the road graphs (the server's work) are never built here
    // nor does it look for a place by its name (it holds part of the map: the server tells it where things are)
    return { ...there, before: before.size, back: s.ready(f.x, f.y), graphs: w.navs !== null, asked: w.asks - asks };
  });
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
    let step = 0, touched = -1, pushed = -1, deepest = 0, base = null, stoodStill = 0;
    // Sample after the live step, including the glides and contact correction.
    const client = window.__client, advance = client.step;
    client.step = (dt) => {
      advance.call(client, dt);
      trail[step] = drawn();
      deepest = Math.max(deepest, depth());
      if (touched < 0 && step > 40 && depth(0.05 * 14) > 0) {
        touched = step;
        // shoved from where it stood a moment before the touch; and it did stand there, well before
        base = trail[step - 4];
        stoodStill = far(trail[step - 10], trail[step - 40]);
        for (let k = step - 3; k < step && pushed < 0; k++) if (far(trail[k], base) > 0.03) pushed = k;
      }
      if (touched >= 0 && pushed < 0 && far(trail[step], base) > 0.03) pushed = step;
      step++;
    };
    // back off to a run-up with the nose on Боби's car, then drive straight into it
    let stuck = 0, charge = false, since = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < 40000) {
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
      // a knock, not a wreck: the cars start as random top cars, and one flat out from 22 m can catch fire
      inp.hold('up', go && charge && v.speed < 15 * 14);
      inp.hold('left', go && (charge ? d < -0.03 : d > 0.03));
      inp.hold('right', go && (charge ? d > 0.03 : d < -0.03));
      if (touched >= 0 && step - touched > 90) break;
    }
    for (const k of ['up', 'down', 'left', 'right']) inp.hold(k, false);
    client.step = advance;
    if (touched < 0) return { why: "Ана never reached Боби's car" };
    return { lagSteps: pushed < 0 ? null : pushed - touched, deep: +(deepest / 14).toFixed(3), shoved: +far(drawn(), base).toFixed(2), stoodStill: +stoodStill.toFixed(3) };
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

  const from = await b.p.evaluate(() => {
    const v = window.__game.slots.find((s) => s.name === 'Ана')?.player.vehicle;
    return v ? { x: v.x, y: v.y } : null;
  });
  // backing away from the crash
  await a.p.evaluate(() => window.__me.input.hold('down'));
  // the name is read while the car is still near (a name is not drawn from far off)
  await a.p.waitForTimeout(700);
  const tags = await b.p.evaluate(() => window.__renderer.scene.tags.group.children.filter((c) => c.visible).length);
  await a.p.waitForTimeout(2300);
  await a.p.evaluate(() => window.__me.input.hold('down', false));
  await b.p.waitForTimeout(500);
  const watched = await b.p.evaluate(({ from, tags }) => {
    const ana = window.__game.slots.find((s) => s.name === 'Ана');
    const v = ana?.player.vehicle;
    return { moved: v && from ? Math.hypot(v.x - from.x, v.y - from.y) / 14 : 0, tags };
  }, { from, tags });
  await b.p.screenshot({ path: `${outDir}/9-shared-world.jpg`, type: 'jpeg', quality: 80 });
  check('shared world: one drives, the other sees the car go, with the name over it', watched.moved > 8 && watched.tags >= 1, `${watched.moved.toFixed(1)} m, ${watched.tags} names`);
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
  await b.p.keyboard.press('c');
  await b.p.waitForFunction(() => window.__me.photo.open, null, { timeout: 5000 }).catch(() => {});
  await b.p.waitForTimeout(500);
  const bFrom = await bobiCar();
  await b.p.keyboard.down('w');
  await b.p.waitForTimeout(1500);
  const inPhoto = await own();
  const bTo = await bobiCar();
  await b.p.keyboard.press('c');
  await b.p.waitForFunction(() => !window.__me.photo.open && window.__me.player.vehicle?.input.throttle === 1, null, { timeout: 5000 }).catch(() => {});
  const afterPhoto = await own();
  await b.p.keyboard.up('w');
  const stood = bFrom && bTo ? Math.hypot(bTo.x - bFrom.x, bTo.y - bFrom.y) / 14 : -1;
  check(
    'shared world: in photo mode the car stands while its driver holds the gas, and drives again after',
    inPhoto.open && inPhoto.halted && inPhoto.throttle === 0 && inPhoto.brake === 1 && stood >= 0 && stood < 0.3 && !afterPhoto.open && afterPhoto.throttle === 1,
    JSON.stringify({ inPhoto, stood: +stood.toFixed(2), afterPhoto }),
  );

  // a picture Боби takes is kept by the server, for him alone: Ана's album does not have it
  // (the car stands first: photo mode is not offered while it drives)
  await b.p.waitForFunction(() => Math.abs(window.__me.player.vehicle?.speed ?? 0) < 0.05 * 14, null, { timeout: 10000 }).catch(() => {});
  await b.p.keyboard.press('c');
  await b.p.waitForFunction(() => window.__me.photo.open, null, { timeout: 5000 }).catch(() => {});
  await b.p.keyboard.press('Space');
  await b.p.waitForFunction(inAlbum, null, { timeout: 60000 }).catch(() => {});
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
  // F until it is done (a press may land while the page is busy): `until` is checked in the page
  const pressUntil = async (page, key, until, ms = 12000) => {
    for (const end = Date.now() + ms; Date.now() < end; ) {
      if (await page.evaluate(until)) return true;
      await page.keyboard.press(key);
      await page.waitForTimeout(400);
    }
    return page.evaluate(until);
  };
  await b.p.waitForFunction(() => Math.abs(window.__me.player.vehicle?.speed ?? 0) < 14, null, { timeout: 5000 }).catch(() => {});
  const outOwn = await pressUntil(b.p, 'f', () => !window.__me.player.vehicle);
  const why = await b.p.evaluate(() => ({ speed: +((window.__me.player.vehicle?.speed ?? 0) / 14).toFixed(1), toasts: window.__me.messages.toasts.map((t) => t.text), photo: window.__me.photo.open, halted: window.__me.halted, state: window.__me.state, dialog: window.__me.dialog.active }));
  const walked = await Promise.resolve(outOwn).then(async (out) => out && b.p.waitForFunction((src) => {
    const me = window.__me, p = me.player, v = eval(src)();
    if (!v) return false;
    const c = Math.cos(v.angle), s = Math.sin(v.angle), dx = p.x - v.x, dy = p.y - v.y;
    const d = Math.hypot(Math.max(0, Math.abs(dx * c + dy * s) - v.halfL), Math.max(0, Math.abs(-dx * s + dy * c) - v.halfW)) / 14;
    // running at it; stuck on something (a parked car, a wall) for a moment, round it to one side
    const w = (window.__walk ??= { x: p.x, y: p.y, t: performance.now(), off: 0 });
    if (performance.now() - w.t > 1000) {
      w.off = Math.hypot(p.x - w.x, p.y - w.y) < 0.8 * 14 ? (w.off ? 0 : 1.1) : 0;
      Object.assign(w, { x: p.x, y: p.y, t: performance.now() });
    }
    p.lookYaw = Math.atan2(v.y - p.y, v.x - p.x) + w.off;
    // beside it, and F would take it: not a car parked nearer
    const there = me.vehicleUse.nearest(2.6 * 14) === v;
    me.input.hold('up', !there);
    me.input.hold('run', d > 3);
    return there;
  }, anaCar.toString(), { timeout: 30000, polling: 50 }).then(() => true, () => false));
  await b.p.evaluate(() => (window.__me.input.hold('up', false), window.__me.input.hold('run', false)));
  await pressUntil(b.p, 'f', () => !!window.__me.player.vehicle);
  const inBeside = await a.p.waitForFunction(() => {
    const v = window.__me.player.vehicle;
    return !!v && window.__game.slots.find((s) => s.name === 'Боби')?.player.vehicle === v;
  }, null, { timeout: 5000 }).then(() => true, () => false);
  const rideFrom = await a.p.evaluate(() => ({ x: window.__me.player.vehicle.x, y: window.__me.player.vehicle.y }));
  // he holds the gas and the wheel, she drives: the car goes her way, with him in it
  await b.p.keyboard.down('a');
  await a.p.keyboard.down('w');
  await a.p.waitForTimeout(2000);
  await a.p.keyboard.up('w');
  await b.p.keyboard.up('a');
  const riding = await b.p.evaluate(() => ({ driving: !!window.__me.driving, inCar: !!window.__me.player.vehicle }));
  await b.p.keyboard.press('f');
  await b.p.waitForTimeout(300);
  const heldIn = await b.p.evaluate(() => !!window.__me.player.vehicle);
  await a.p.keyboard.down(' ');
  await a.p.waitForFunction(() => Math.abs(window.__me.player.vehicle.speed) < 0.5 * 14, null, { timeout: 8000 }).catch(() => {});
  await a.p.keyboard.up(' ');
  const rode = await a.p.evaluate((from) => {
    const v = window.__me.player.vehicle, bobi = window.__game.slots.find((s) => s.name === 'Боби');
    return { moved: Math.hypot(v.x - from.x, v.y - from.y) / 14, with: bobi ? Math.hypot(bobi.player.x - v.x, bobi.player.y - v.y) / 14 : -1 };
  }, rideFrom);
  const gotOff = await pressUntil(b.p, 'f', () => !window.__me.player.vehicle);
  check(
    'shared world: one gets into another\'s car beside them and only rides, out again once it stands',
    walked && inBeside && !riding.driving && riding.inCar && heldIn && rode.moved > 2.5 && rode.with >= 0 && rode.with < 1.5 && gotOff,
    JSON.stringify({ why, walked, inBeside, riding, heldIn, moved: +rode.moved.toFixed(1), with: +rode.with.toFixed(2), gotOff }),
  );
  // together, as the server counted it and told each page: they met, she carried him, he rode with her, her car bumped his
  await a.p.waitForFunction(() => (window.__me.stats.n.carry ?? 0) > 0 && (window.__me.stats.seen.player?.length ?? 0) > 0, null, { timeout: 5000 }).catch(() => {});
  await b.p.waitForFunction(() => (window.__me.stats.n.ride ?? 0) > 0, null, { timeout: 5000 }).catch(() => {});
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
    const click = async (p, id) => {
      const r = await p.evaluate((id) => window.__me.ui.buttons.find((b) => b.id === id)?.rect, id);
      if (r) await p.mouse.click(r.x + r.w / 2, r.y + r.h / 2);
      return !!r;
    };
    const pause = async (p, want) => {
      await p.keyboard.press('Escape');
      await p.waitForFunction((id) => window.__me.state === 'paused' && window.__me.ui.buttons.some((b) => b.id === id), want, { timeout: 5000 }).catch(() => {});
    };
    const resume = async (p) => {
      await p.keyboard.press('Escape');
      await p.waitForFunction(() => window.__me.state === 'playing' && !window.__me.halted, null, { timeout: 5000 }).catch(() => {});
    };
    // a round is for players on foot: Ана gets out of her car
    for (let k = 0; k < 20 && (await a.p.evaluate(() => !!window.__me.player.vehicle)); k++) {
      await a.p.keyboard.press('f');
      await a.p.waitForTimeout(400);
    }
    for (const p of [a.p, b.p]) {
      await pause(p, 'ice');
      await click(p, 'ice');
      await p.waitForFunction(() => window.__me.icePlay, null, { timeout: 5000 }).catch(() => {});
      if (p === b.p) await resume(p);
    }
    await a.p.waitForFunction(() => window.__me.ui.buttons.some((b) => b.id === 'tag'), null, { timeout: 5000 }).catch(() => {});
    const offered = await click(a.p, 'tag');
    await a.p.waitForTimeout(500);
    const said = await a.p.evaluate(() => ({ toasts: window.__me.messages.toasts.map((t) => t.text), banner: window.__me.messages.banner?.subtitle ?? '' }));
    await resume(a.p);
    const team = (p) => p.waitForFunction(() => window.__me.tagTeam > 0, null, { timeout: 8000 }).then(() => p.evaluate(() => window.__me.tagTeam)).catch(() => 0);
    const teams = [await team(a.p), await team(b.p)];
    const aId = await a.p.evaluate(() => window.__me.id);
    const flake = await b.p.evaluate((id) => !!window.__game.slots.find((s) => s.id === id)?.icePlay, aId);
    await a.p.screenshot({ path: `${outDir}/9c-freeze-tag.jpg`, type: 'jpeg', quality: 80 });
    // both off again: out of the round, which ends
    for (const p of [a.p, b.p]) {
      await pause(p, 'ice');
      await click(p, 'ice');
      await p.waitForFunction(() => !window.__me.icePlay && !window.__me.tagTeam, null, { timeout: 5000 }).catch(() => {});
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
    await t.p.waitForFunction(() => window.__me.player.cash > 0, null, { timeout: 10000 }).catch(() => {});
    const now = await t.p.evaluate(() => ({ name: window.__me.name, cash: window.__me.player.cash }));
    const one = (await health())?.players;
    check('players: the same device on a new line takes over its name from a line gone quiet, with what the player has', said === 'in' && now.name === 'Ана' && now.cash >= cash && one === 2 && /Ана came back on a new line/.test(run.gameLog), JSON.stringify({ said, ...now, was: cash, players: one, kept: !!kept }));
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
    // Let the first one-second wait (PLAYERS.slow[1]) expire. Prepare the form before
    // the next wait begins so that a slow frame during a click cannot use up that wait.
    await t.p.waitForTimeout(1100);
    await fillForm(t.p, 'ана', 'kotkata');
    // two more wrong ones at once, straight over the line: the second is not even checked, this machine waits (the name is not shut)
    const raw = await t.p.evaluate(async () => {
      const once = (msg) =>
        new Promise((done) => {
          const ws = new WebSocket(new URL('ws', location.href).href.replace(/^http/, 'ws'));
          ws.onopen = () => ws.send(JSON.stringify(msg));
          ws.onmessage = (e) => {
            const m = JSON.parse(e.data);
            if (m.t === 'refused' || m.t === 'welcome') (done(m), ws.close());
          };
          ws.onerror = () => done({ t: 'error' });
        });
      const out = [];
      for (const password of ['kotkaty', 'kotkatz']) out.push(await once({ t: 'join', name: 'Ана', password, touch: false }));
      return out;
    });
    let slowed = '';
    const right = await (async () => {
      let said = await sendForm(t.p);
      for (let i = 0; i < 4 && /Много грешни пароли/.test(said); i++) {
        slowed = said;
        await t.p.waitForTimeout((Number(said.match(/(\d+) с/)?.[1] ?? 1) + 0.3) * 1000);
        said = await ask(t.p, 'ана', 'kotkata');
      }
      return said;
    })();
    check(
      'players: wrong passwords slow down the machine they come from, a little more each time, and the form says how long; the name is never shut',
      raw.some((r) => r.reason === 'slow' && r.wait >= 1) && /Много грешни пароли оттук\. Опитай пак след \d+ с/.test(slowed) && right === 'in',
      JSON.stringify({ raw, slowed, right }),
    );
    await t.p.waitForFunction(() => (window.__me.stats.n.time ?? 0) > 0, null, { timeout: 10000 }).catch(() => {});
    const back = await t.p.evaluate(() => ({
      name: window.__me.name, time: window.__me.stats.n.time ?? 0, earned: window.__me.stats.seen.achievement?.length ?? 0, banner: window.__me.messages.banner?.title ?? '',
      devices: localStorage.getItem('poligona-nights-devices') ?? '',
      // the password itself is never kept in the browser
      kept: Object.keys(localStorage).some((k) => localStorage.getItem(k)?.includes('kotkata')),
    }));
    const files = existsSync(`${outDir}/players`) ? readdirSync(`${outDir}/players`).length : 0;
    const kept = (await health())?.kept;
    check(
      'players: ВХОД with a wrong password is refused; the right one, on another device, brings the progress the server kept, and the device keeps a key for it, never the password',
      /Грешна парола за „ана“/.test(wrong) && right === 'in' && back.name === 'Ана' && back.time >= told.time && back.earned >= told.earned && back.banner !== 'НОВ ИГРАЧ' && /^\{"ана":"[\w-]{10,}"\}$/.test(back.devices) && !back.kept && files >= 2 && kept?.failed === 0,
      JSON.stringify({ wrong, right, ...back, files, kept }),
    );
    anaDevice = { name: await t.p.evaluate(() => localStorage.getItem('poligona-nights-name')), devices: back.devices, time: back.time };
    // she closed her page in her car somewhere in the city: she comes back there, in the same car (not at the start)
    const here = await toldPlace(t.p, anaLeft);
    check('players: closing the page and coming back, a player is where they were, in the same car', (anaLeft?.x || anaLeft?.y) && apart(here, anaLeft) < 6 && here.car === anaLeft?.car, JSON.stringify({ left: anaLeft, here, metres: +apart(here, anaLeft).toFixed(1) }));
    // she drives on a little, then the server stops (as a deploy stops it) and starts again: it wrote where she was as it stopped
    // (on until she is a few metres on: a page just come back may take a moment before the car answers)
    await t.p.evaluate(() => window.__me.input.hold('up', true));
    await t.p
      .waitForFunction((was) => { const b = window.__me.player.vehicle ?? window.__me.player; return Math.hypot(b.x - was.x, b.y - was.y) > 4 * 14; }, here, { timeout: 6000, polling: 100 })
      .catch(() => {});
    await t.p.evaluate(() => window.__me.input.hold('up', false));
    await t.p.waitForTimeout(3000);
    const moved = await toldPlace(t.p);
    // her line goes with the server: what this page says meanwhile is no error of the game
    closing.add(t.p);
    await t.p.evaluate(() => (window.__before = true));
    const stopped = await restartServer();
    // the page that lost its line loads again by itself once the server answers, and goes straight back in under her name
    const again = await t.p
      .waitForFunction(() => !window.__before && window.__client && window.__me?.name === 'Ана' && !document.querySelector('form'), null, { timeout: 30000, polling: 200 })
      .then(() => 'in', () => 'not back');
    const after = await toldPlace(t.p, moved);
    const paper = await t.p.evaluate(() => window.__me.page.open);
    check(
      'players: the server stops and starts again: the page comes back in by itself with its key (never slowed by the wrong passwords from here), where the player was when it stopped, in the same car, with no paper over it',
      stopped === 0 && !paper && again === 'in' && apart(moved, here) > 2 && apart(after, moved) < 6 && after.car === moved.car,
      JSON.stringify({ stopped, again, paper, drove: +apart(moved, here).toFixed(1), metres: +apart(after, moved).toFixed(1), car: [moved.car, after.car] }),
    );
    await shut(t.ctx);
  }

  // a new player on the device Ана played on: ▶ ИГРАЙ plays as her, and „Нов акаунт“ starts from nothing
  {
    const t = await opened(({ name, devices }) => {
      localStorage.setItem('poligona-nights-name', name);
      localStorage.setItem('poligona-nights-devices', devices);
    }, anaDevice);
    await t.p.waitForSelector('form [data-play]', { timeout: 5000 }).catch(() => {});
    const playsAs = await t.p.textContent('form [data-who]').catch(() => '');
    const ways = await t.p.evaluate(() => ['[data-play]:not([data-guest])', '[data-guest]', '[data-side=login]', '[data-side=make]'].every((q) => (document.querySelector(`form .join-pick ${q}`)?.getBoundingClientRect().height ?? 0) > 0));
    // her name typed on the form asks for no password either
    await t.p.click('form [data-side=login]:visible').catch(() => {});
    await t.p.fill('form input[name=name]', 'ана').catch(() => {});
    const form = await t.p.getAttribute('form input[name=password]', 'placeholder').catch(() => '');
    const said = await askIn(t.p, 'Вики', 'plovdivski', true);
    await t.p.waitForFunction(() => (window.__me.stats.n.time ?? 0) > 0, null, { timeout: 10000 }).catch(() => {});
    const viki = await t.p.evaluate(() => ({ name: window.__me.name, banner: window.__me.messages.banner?.title ?? '', time: window.__me.stats.n.time ?? 0, earned: window.__me.stats.seen.achievement ?? [], met: window.__me.stats.seen.player ?? [], quests: window.__me.quests.completed.size }));
    check(
      'players: a device Ана played on offers ▶ ИГРАЙ as her, and a guest, another account and a new one beside it; her name typed asks for no password; a new player on it starts from nothing (none of her stats or achievements)',
      playsAs === 'Ана' && ways && form === 'не е нужна тук' && said === 'in' && viki.name === 'Вики' && viki.banner === 'НОВ ИГРАЧ' && viki.time < anaDevice.time / 2 && !viki.earned.includes('two.meet1') && viki.met.length === 0 && viki.quests === 0,
      JSON.stringify({ playsAs, ways, form, said, ...viki, earned: viki.earned.length, her: anaDevice.time }),
    );
    await shut(t.ctx);
  }

  // a phone lying sideways: the name is typed on the game's own keyboard (the phone's would cover the page)
  {
    const ctx = await device({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const p = await ctx.newPage();
    watch(p);
    await p.goto(`${shared0}&touch=1`);
    await p.waitForFunction(() => window.__game && window.__renderer && window.__me.ui.buttons.length > 0, null, { timeout: 60000 }).catch(() => {});
    await p.evaluate(() => localStorage.removeItem('poligona-nights-name'));
    const play = await p.evaluate(() => {
      const b = window.__me.ui.buttons.find((b) => b.id === 'shared');
      return b && { x: b.rect.x + b.rect.w / 2, y: b.rect.y + b.rect.h / 2 };
    });
    if (play) await p.touchscreen.tap(play.x, play.y);
    await p.waitForSelector('form [data-side=make]:visible', { timeout: 5000 }).catch(() => {});
    await p.tap('form [data-side=make]:visible').catch(() => {});
    const form = await p.waitForSelector('form [data-key]', { timeout: 5000 }).then(() => true, () => false);
    await p.evaluate(() => (document.querySelector('form input').value = ''));
    for (const k of ['д', 'и', 'space', 'layout', 'b', 'erase', '7']) await p.tap(`form [data-key="${k}"]`).catch(() => {});
    const typed = await p.evaluate(() => {
      const f = document.querySelector('form input');
      const keys = [...document.querySelectorAll('form [data-key]')];
      const g = document.querySelector('form [data-back]')?.getBoundingClientRect();
      return {
        value: f?.value, readOnly: !!f?.readOnly, fits: keys.length > 30 && keys.every((k) => { const r = k.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.height >= 28; }),
        guest: !!g && g.height >= 24 && g.top >= 0 && g.bottom <= innerHeight,
      };
    });
    await p.screenshot({ path: `${outDir}/10-phone-name.jpg`, type: 'jpeg', quality: 80 });
    check('phone: the name is typed on the game\'s own keyboard, which fits a sideways screen beside the fields, „Назад“ in sight', form && typed.value === 'Ди 7' && typed.readOnly && typed.fits && typed.guest, JSON.stringify(typed));
    // the password on the same keyboard, turned to digits and small Latin letters, typed once and in sight
    const make = await p.evaluate(() => document.querySelector('form')?.dataset.stage === 'make');
    // НАПРЕД leads from the name to the password
    await p.tap('form button[type=submit]').catch(() => {});
    for (const k of [...'kotka7']) await p.tap(`form [data-key="${k}"]`).catch(() => {});
    const pad = await p.evaluate(() => {
      const f = document.querySelector('form input[name=password]');
      const keys = [...document.querySelectorAll('form [data-key]')];
      return {
        password: f?.value, met: document.querySelectorAll('form .join-rules .met').length, readOnly: !!f?.readOnly, shown: f?.type === 'text',
        keys: keys.length, letters: keys.every((k) => /^[a-z0-9]$/.test(k.dataset.key) || k.dataset.key === 'erase'),
        fits: keys.every((k) => { const r = k.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.height >= 28; }),
      };
    });
    await p.screenshot({ path: `${outDir}/10b-phone-password.jpg`, type: 'jpeg', quality: 80 });
    check('phone: a new player types the password once on the same keyboard, in sight, digits and small Latin letters only, what it needs ticked, and it fits', make && pad.password === 'kotka7' && pad.met === 3 && pad.readOnly && pad.shown && pad.keys === 37 && pad.letters && pad.fits, JSON.stringify({ make, ...pad }));
    await p.tap('form button[type=submit]').catch(() => {});
    const joined = await p
      .waitForFunction(() => window.__game.shared && window.__me.name === 'Ди 7', null, { timeout: 20000, polling: 100 })
      .then(() => true, () => false);
    if (joined) await putPaperAway(p);
    check('phone: СЪЗДАЙ takes a new player into the shared world under that name', joined);
    // the players page by touch: ❚❚, ИГРАЧИТЕ, their own row opens their profile, НАЗАД back to the list, НАЗАД to the pause screen
    const tapOn = async (id) => {
      const r = await p.evaluate((id) => (window.__me.ui.buttons.find((b) => b.id === id) ?? window.__me.ui.touch?.buttons.find((b) => b.def.id === id))?.rect, id);
      if (r) await p.touchscreen.tap(r.x + r.w / 2, r.y + r.h / 2);
      return !!r;
    };
    const waitOn = (fn, arg = null) => p.waitForFunction(fn, arg, { timeout: 10000, polling: 50 }).catch(() => {});
    const meId = await p.evaluate(() => window.__me.id);
    await waitOn(() => window.__me.ui.touch?.buttons.some((b) => b.def.id === 'pause'));
    // a tap in the moments after joining may land before the pad listens: again until it pauses
    for (let i = 0; i < 8 && !(await p.evaluate(() => window.__me.state === 'paused')); i++) {
      await tapOn('pause');
      await p.waitForFunction(() => window.__me.state === 'paused', null, { timeout: 1500, polling: 50 }).catch(() => {});
    }
    await waitOn(() => window.__me.state === 'paused' && window.__me.ui.buttons.some((b) => b.id === 'players'));
    const listed = await tapOn('players');
    await waitOn((id) => window.__me.page.open === 'players' && window.__me.ui.buttons.some((b) => b.id === `player:${id}`), meId);
    await tapOn(`player:${meId}`);
    await waitOn((id) => window.__me.page.who === id, meId);
    await p.waitForTimeout(200);
    await p.screenshot({ path: `${outDir}/10c-phone-profile.jpg`, type: 'jpeg', quality: 80 });
    const shown = await p.evaluate(() => ({ open: window.__me.page.open, who: window.__me.page.who }));
    await tapOn('page_back');
    await waitOn(() => window.__me.page.open === 'players' && !window.__me.page.who);
    const list = await p.evaluate(() => window.__me.page.open);
    await tapOn('page_back');
    await waitOn(() => !window.__me.page.open);
    check('phone: the pause screen opens the players page, a row its profile, НАЗАД back to the list and the pause screen', listed && shown.open === 'players' && shown.who === meId && list === 'players' && !(await p.evaluate(() => window.__me.page.open)), JSON.stringify({ listed, shown, list }));
    await shut(ctx);
  }
}
