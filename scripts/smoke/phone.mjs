import { writeFileSync, readFileSync } from 'node:fs';
import { hands } from './setup.mjs';
import { picture, viewOf, sameView, beforeMonument, monumentCard, taken, inAlbum } from './photos.mjs';

/** A landscape phone: only third person, on-screen controls, fingers (touches sent through CDP). */
export async function phoneChecks(run) {
  const { root, device, watch, game0, check, outDir, shut } = run;
  const ctx = await device({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  // the phone's share sheet, as a phone's browser offers it (headless has none): it notes what it was given
  await ctx.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: (d) => !!d?.files?.length });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (d) => {
        const f = d.files[0];
        window.__shared = { name: f.name, type: f.type, size: f.size, n: (window.__shared?.n ?? 0) + 1 };
      },
    });
  });
  const phone = await ctx.newPage();
  watch(phone);
  await phone.bringToFront();
  const cdp = await ctx.newCDPSession(phone);
  const finger = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  const tap = async (p, id) => {
    await finger('touchStart', [{ ...p, id }]);
    await finger('touchEnd', []);
  };
  const pg = (fn, arg) => phone.evaluate(fn, arg);
  const { play, until: wait, drawn } = hands(phone);
  // The pad is laid out at the start of a frame: for a frame after a step changes what the
  // player is doing (seated, on foot) it still holds the buttons of before. So a button is
  // waited for, up to `ms` (0: the pad as it is now, to tell that a button is not there).
  const button = async (id, ms = 3000) => {
    if (ms) await drawn((id) => window.__me.ui.touch?.buttons.some((b) => b.def.id === id), ms, id);
    return pg((id) => {
      const b = window.__me.ui.touch?.buttons.find((b) => b.def.id === id);
      return b ? { x: b.rect.x + b.rect.w / 2, y: b.rect.y + b.rect.h / 2, label: b.label } : null;
    }, id);
  };
  const speed = () => pg(() => Math.abs(window.__me.player.vehicle?.speed ?? 0) / 14);

  // the step this phone settled on last time: the view starts there
  await ctx.addInitScript(() => localStorage.setItem('poligona.quality.phone', '2'));
  await phone.goto(`${game0}&touch=1`);
  await drawn(() => window.__game && window.__renderer, 60000);
  const boot = await pg(() => ({ touch: window.__me.input.touch, views: window.__me.views.list.map((v) => v.id).join() }));
  check('phone: on-screen controls, third person only', boot.touch && boot.views === 'phone', boot.views);
  check('phone: the view starts at the quality step the device last settled on', (await pg(() => window.__renderer.qualityStep)) === 2);
  const start = await pg(() => {
    const b = window.__me.ui.buttons.find((b) => b.id === 'new');
    return b && { x: b.rect.x + b.rect.w / 2, y: b.rect.y + b.rect.h / 2 };
  });
  await tap(start, 1);
  await wait(() => window.__me.page.greeting && window.__me.ui.buttons.some((b) => b.id === 'page_back'));
  await phone.screenshot({ path: `${outDir}/8-phone-paper.jpg`, type: 'jpeg', quality: 80 });
  await run.putPaperAway(phone);
  await wait(() => window.__me.state === 'playing' && window.__me.ui.touch?.mode === 'car');
  const gas = await button('gas');
  await finger('touchStart', [{ ...gas, id: 2 }]);
  await wait(() => Math.abs(window.__me.player.vehicle?.speed ?? 0) > 4 * 14);
  const right = await button('steer_right');
  await finger('touchStart', [{ ...gas, id: 2 }, { ...right, id: 3 }]);
  await wait(() => window.__me.player.vehicle?.input.steer === 1, 3000);
  const driving = { kmh: (await speed()) * 3.6, steer: await pg(() => window.__me.player.vehicle?.input.steer) };
  await phone.screenshot({ path: `${outDir}/8-phone-driving.jpg`, type: 'jpeg', quality: 80 });
  await finger('touchEnd', []);
  check('phone: GAS and ▶ drive and steer', driving.kmh > 10 && driving.steer === 1, `${driving.kmh.toFixed(0)} km/h, steer ${driving.steer}`);
  // the camera while driving: the shared world does not stop for a picture, so the car must stand first
  const moving = (await speed()) * 3.6;
  await tap(await button('photo'), 19);
  await wait(() => /Спри/.test(window.__me.messages.toasts.at(-1)?.text ?? ''), 3000);
  const refused = await pg(() => ({ open: window.__me.photo.open, toast: window.__me.messages.toasts.at(-1)?.text }));
  check('phone: photo mode is not offered while the car drives, a notice says to stop', !refused.open && /Спри/.test(refused.toast ?? ''), `${moving.toFixed(0)} km/h: ${refused.toast}`);
  // no brake in a car: the drift pulls the handbrake, and held on once it stands the car backs
  const drift = await button('drift');
  const noBrake = (await button('brake', 0)) === null;
  await finger('touchStart', [{ ...drift, id: 4 }]);
  await wait(() => window.__me.player.vehicle?.input.handbrake, 3000);
  const pulled = await pg(() => window.__me.player.vehicle?.input.handbrake);
  await wait(() => (window.__me.player.vehicle?.speed ?? 0) < -1 * 14, 15000);
  const backs = await pg(() => (window.__me.player.vehicle?.speed ?? 0) / 14);
  await finger('touchEnd', []);
  check('phone: ДРИФТ alone pulls the handbrake, stops the car and then backs it', noBrake && pulled && backs < -0.5, `${backs.toFixed(1)} m/s`);
  // the page is covered with a thumb still down (a call, the app switcher): no lift will come, so it lets go by itself
  await finger('touchStart', [{ ...right, id: 5 }]);
  await wait(() => window.__me.input.isDown('right'), 3000);
  const heldBefore = await pg(() => window.__me.input.isDown('right'));
  await pg(() => window.dispatchEvent(new Event('pagehide')));
  await wait(() => !window.__me.input.isDown('right'), 3000);
  check('phone: a page that is covered lets go of the held buttons', heldBefore && !(await pg(() => window.__me.input.isDown('right'))));
  await finger('touchEnd', []);
  // the wheel is the ◀ ▶ on screen alone: a phone turned like a wheel steers nothing
  await pg(() => (window.__smokeTilt = setInterval(() => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 30, gamma: 25 })), 30)));
  await play(600);
  const wheel = await pg(() => {
    const ids = window.__me.ui.touch.buttons.map((b) => b.def.id);
    return { ids, steer: window.__me.player.vehicle?.input.steer, stick: window.__me.input.stick.x };
  });
  await pg(() => clearInterval(window.__smokeTilt));
  check('phone: steering is only the ◀ ▶ on screen, turning the phone steers nothing', wheel.ids.includes('steer_left') && wheel.ids.includes('steer_right') && !wheel.ids.includes('tilt') && wheel.steer === 0 && wheel.stick === 0, JSON.stringify(wheel));
  await phonePhoto(run, phone, finger, tap, pg, { play, wait, drawn }, button);
  const out = await button('get_out');
  check('phone: a GET OUT button while driving', out?.label === 'СЛЕЗ');
  await tap(out, 5);
  await wait(() => !window.__me.player.vehicle);
  await wait(() => window.__me.ui.touch?.buttons.some((b) => b.def.id === 'act'), 3000);
  const act = await button('act');
  check('phone: GET OUT leaves the car, the action button offers it back', !(await pg(() => !!window.__me.player.vehicle)) && /ВЛЕЗ/.test(act?.label ?? ''), act?.label);
  await tap(act, 6);
  await wait(() => !!window.__me.player.vehicle);
  check('phone: the action button gets back in', await pg(() => !!window.__me.player.vehicle));
  await tap(await button('get_out'), 7);
  await wait(() => !window.__me.player.vehicle && window.__me.ui.touch?.mode === 'foot');
  // walk: a thumb on the stick, pushed forward
  const stick = await pg(() => window.__me.ui.touch.stick);
  const p0 = await pg(() => (window.__smokeFrom = { x: window.__me.player.x, y: window.__me.player.y }));
  await finger('touchStart', [{ x: stick.x, y: stick.y, id: 8 }]);
  await finger('touchMove', [{ x: stick.x, y: stick.y - stick.r, id: 8 }]);
  await wait(() => Math.hypot(window.__me.player.x - window.__smokeFrom.x, window.__me.player.y - window.__smokeFrom.y) > 3 * 14, 5000);
  await phone.screenshot({ path: `${outDir}/9-phone-walking.jpg`, type: 'jpeg', quality: 80 });
  const ran = await pg(() => window.__me.player.wantRun);
  await finger('touchEnd', []);
  const walked = await pg((p0) => Math.hypot(window.__me.player.x - p0.x, window.__me.player.y - p0.y) / 14, p0);
  check('phone: the stick walks', walked > 2, `${walked.toFixed(1)} m`);
  // ---- a phone's crowd wears each body's light mesh, the hero the whole one (REAL_PEOPLE.light, REAL_PEOPLE.hero)
  await pg(() => {
    // someone ten metres ahead, in case nobody is near: their body is asked for
    const g = window.__game, pl = window.__me.player;
    const n = g.npcs.filter((o) => o.alive).sort((a, b) => Math.hypot(a.x - pl.x, a.y - pl.y) - Math.hypot(b.x - pl.x, b.y - pl.y))[0];
    if (n) Object.assign(n, { x: pl.x + Math.cos(pl.lookYaw) * 140, y: pl.y + Math.sin(pl.lookYaw) * 140, vx: 0, vy: 0 });
  });
  await drawn(() => {
    const real = window.__renderer.scene.actors.real;
    return real.bodies.has('male_adult_01') && real.bodies.size > 1;
  }, 60000);
  const worn = await pg(() =>
    [...window.__renderer.scene.actors.real.bodies].map(([id, b]) => {
      let triangles = 0;
      b.scene.traverse((o) => {
        if (o.isSkinnedMesh) triangles = o.geometry.index.count / 3;
      });
      return { id, triangles };
    }),
  );
  const bodies = JSON.parse(readFileSync(`${root}src/data/peopleModels.json`, 'utf8')).bodies;
  check(
    "phone: the crowd wears each body's light mesh, the hero the whole one",
    worn.length > 1 && worn.every((w) => w.triangles === (w.id === 'male_adult_01' ? bodies[w.id].triangles : bodies[w.id].light.triangles)),
    worn.map((w) => `${w.id} ${w.triangles}`).join(', '),
  );
  // the stick pushed to its edge runs; СКОК jumps
  check('phone: the stick pushed to its edge runs', ran === true);
  const jumpBtn = await button('jump');
  check('phone: a JUMP button on foot', jumpBtn?.label === 'СКОК', jumpBtn?.label);
  await tap(jumpBtn, 13);
  await wait(() => window.__me.player.z > 0, 3000);
  check('phone: JUMP jumps', await pg(() => window.__me.player.z > 0 || window.__me.player.vz !== 0));
  // someone with a job: the action button offers to talk to them
  const metPhone = await pg(() => {
    const g = window.__game, me = window.__me;
    const job = me.encounters.meet(6, 40, false);
    const n = job && g.npcs.find((o) => o.alive && o.hails === me.id);
    if (n) me.player.place(n.x + 2 * 14, n.y, Math.PI);
    return !!n;
  });
  await wait(() => /говори/i.test(window.__me.ui.touch?.buttons.find((b) => b.def.id === 'act')?.label ?? ''), 3000);
  const talkBtn = await button('act');
  check('phone: someone with a job, the action button talks to them', metPhone && /говори/i.test(talkBtn?.label ?? ''), talkBtn?.label);
  if (talkBtn) await tap(talkBtn, 14);
  await wait(() => window.__me.dialog.active, 3000);
  check('phone: ... and their offer opens', await pg(() => window.__me.dialog.active));
  await pg(() => window.__me.dialog.end());
  // a shop's shelf: a tap buys one and the shelf stays, a tap on the goodbye closes it
  await pg(() => { window.__me.player.cash = 500; window.__me.dialog.start('shop_billa'); });
  const answer = async (last) => {
    await drawn(() => window.__me.ui.choiceRects.length > 5 && window.__me.ui.choiceRects.length === window.__me.dialog.choices.length, 5000);
    return pg((last) => { const r = window.__me.ui.choiceRects.at(last ? -1 : 0); return { x: r.x + r.w / 2, y: r.y + r.h / 2, h: r.h }; }, last);
  };
  const first = await answer(false);
  for (let n = 1; n <= 2; n++) {
    await tap(first, 20 + n);
    await wait((n) => window.__me.inventory.count('banana') >= n, 3000, n);
  }
  await phone.screenshot({ path: `${outDir}/9-phone-shelf.jpg`, type: 'jpeg', quality: 80 });
  const shelf = await pg(() => ({ bananas: window.__me.inventory.count('banana'), open: window.__me.dialog.active }));
  await tap(await answer(true), 23);
  await wait(() => !window.__me.dialog.active, 3000);
  check('phone: a tap on the shelf buys one, the goodbye closes it', shelf.bananas === 2 && shelf.open && first.h >= 40 && !(await pg(() => window.__me.dialog.active)), JSON.stringify({ ...shelf, h: first.h }));
  // (the bag as it was: the eating step below has its own food)
  await pg(() => { const me = window.__me; me.dialog.end(); me.inventory.take('banana', me.inventory.count('banana')); });
  // look: a drag on the right turns the view
  const yaw0 = await pg(() => window.__me.player.lookYaw);
  await finger('touchStart', [{ x: 600, y: 150, id: 9 }]);
  for (let i = 1; i <= 4; i++) await finger('touchMove', [{ x: 600 + i * 25, y: 150, id: 9 }]);
  await play(400);
  await finger('touchEnd', []);
  const turned = (await pg(() => window.__me.player.lookYaw)) - yaw0;
  check('phone: a drag turns the view', turned > 0.3, `${turned.toFixed(2)} rad`);
  // the minimap opens the map, ✕ closes it, ❚❚ pauses
  const mm = await pg(() => window.__me.ui.minimapRect);
  await tap({ x: mm.x + mm.w / 2, y: mm.y + mm.w / 2 }, 10);
  await wait(() => window.__me.mapOpen);
  const opened = await pg(() => window.__me.mapOpen);
  await tap(await button('close_map'), 11);
  await wait(() => !window.__me.mapOpen);
  check('phone: the minimap opens the map, ✕ closes it', opened && !(await pg(() => window.__me.mapOpen)));
  // on foot, far from the car from here on
  await phoneMonument(run, phone, tap, pg, { play, wait, drawn }, button);
  await tap(await button('pause'), 12);
  await wait(() => window.__me.state === 'paused');
  check('phone: ❚❚ pauses', (await pg(() => window.__me.state)) === 'paused');
  // the pause screen fits the sideways screen, its buttons above the map data's credits
  const pauseFits = await pg(() => {
    const ids = ['resume', 'stats', 'achievements', 'album', 'mute', 'diag', 'cap', 'discord', 'viber'];
    const bs = window.__me.ui.buttons.filter((b) => ids.includes(b.id));
    return { n: bs.length, bottom: Math.max(...bs.map((b) => b.rect.y + b.rect.h)), h: window.innerHeight };
  });
  await phone.screenshot({ path: `${outDir}/11a-phone-pause.jpg`, type: 'jpeg', quality: 80 });
  check('phone: the pause screen fits the screen', pauseFits.n === 9 && pauseFits.bottom <= pauseFits.h - 24, JSON.stringify(pauseFits));
  const menuButton = (id) =>
    pg((id) => {
      const b = window.__me.ui.buttons.find((b) => b.id === id);
      return b && { x: b.rect.x + b.rect.w / 2, y: b.rect.y + b.rect.h / 2 };
    }, id);
  // DISCORD and VIBER open their invites beside the game, which stays as it is (nothing is asked of them: the pages are ours)
  for (const [id, host, finger] of [['discord', 'https://discord.gg/', 15], ['viber', 'https://invite.viber.com/', 16]]) {
    await phone.context().route(`${host}**`, (r) => r.fulfill({ contentType: 'text/html', body: 'ok' }));
    const beside = phone.context().waitForEvent('page', { timeout: 5000 }).catch(() => null);
    const at = await menuButton(id);
    if (at) await tap(at, finger);
    const invite = await beside;
    await invite?.waitForLoadState().catch(() => {});
    const url = invite?.url() ?? '';
    await invite?.close();
    check(`phone: ${id.toUpperCase()} opens the invite beside the game`, url.startsWith(host) && (await pg(() => window.__me.state)) === 'paused', url);
  }
  const statsAt = await menuButton('stats');
  if (statsAt) await tap(statsAt, 13);
  await wait(() => window.__me.page.open === 'stats' && window.__me.ui.buttons.some((b) => b.id === 'page_back'));
  const phoneStats = await pg(() => window.__me.page.open === 'stats');
  await phone.screenshot({ path: `${outDir}/11b-phone-stats.jpg`, type: 'jpeg', quality: 80 });
  const backAt = await menuButton('page_back');
  if (backAt) await tap(backAt, 14);
  await wait(() => !window.__me.page.open);
  check('phone: the pause screen opens the stats page and НАЗАД closes it', phoneStats && !(await pg(() => window.__me.page.open)) && (await pg(() => window.__me.state)) === 'paused');
  const achAt = await menuButton('achievements');
  if (achAt) await tap(achAt, 15);
  await wait(() => window.__me.page.open === 'achievements' && window.__me.ui.buttons.some((b) => b.id === 'ach_tab_1'));
  const tabAt = await menuButton('ach_tab_1');
  if (tabAt) await tap(tabAt, 16);
  await wait(() => window.__me.page.tab === 1);
  await phone.screenshot({ path: `${outDir}/11c-phone-achievements.jpg`, type: 'jpeg', quality: 80 });
  const phoneAch = await pg(() => ({ open: window.__me.page.open, tab: window.__me.page.tab }));
  // the title on the top right opens the list of titles; one of theirs touched is put on (a whole tab's, given here)
  await pg(() => window.__me.tally.found('achievement', 'all.road', ''));
  const titlesAt = await menuButton('titles');
  if (titlesAt) await tap(titlesAt, 18);
  await wait(() => window.__me.page.titles && window.__me.ui.buttons.some((b) => b.id.startsWith('title:') && b.id.length > 6));
  const pickAt = await menuButton(await pg(() => window.__me.ui.buttons.find((b) => b.id.startsWith('title:') && b.id.length > 6)?.id ?? ''));
  if (pickAt) await tap(pickAt, 19);
  await wait(() => !!window.__me.title);
  await phone.screenshot({ path: `${outDir}/11d-phone-titles.jpg`, type: 'jpeg', quality: 80 });
  check('phone: ТИТЛА on the achievements page opens the list of titles, and one touched is put on', await pg(() => window.__me.page.titles && !!window.__me.title));
  const titlesBack = await menuButton('page_back');
  if (titlesBack) await tap(titlesBack, 20);
  await wait(() => !window.__me.page.titles);
  const achBack = await menuButton('page_back');
  if (achBack) await tap(achBack, 17);
  await wait(() => !window.__me.page.open);
  check('phone: the pause screen opens the achievements page, a tab, and НАЗАД closes it', phoneAch.open === 'achievements' && phoneAch.tab === 1 && !(await pg(() => window.__me.page.open)), JSON.stringify(phoneAch));
  // the frame cap by touch: a phone begins with it on, КАДРИ on the pause screen lifts it and puts it back, and the browser keeps what was said
  const capOf = () => pg(() => ({ on: window.__me.ui.cap, kept: localStorage.getItem('poligona.cap') }));
  const capBegan = await capOf();
  const capAt = await menuButton('cap');
  if (capAt) await tap(capAt, 71);
  await wait(() => localStorage.getItem('poligona.cap') === '0', 5000);
  const capLifted = await capOf();
  if (capAt) await tap(capAt, 72);
  await wait(() => localStorage.getItem('poligona.cap') === '1', 5000);
  const capBack = await capOf();
  check(
    'phone: frames are capped from the start, and КАДРИ on the pause screen lifts the cap and puts it back',
    !!capAt && capBegan.on === true && capLifted.on === false && capLifted.kept === '0' && capBack.on === true && capBack.kept === '1',
    JSON.stringify({ capBegan, capLifted, capBack }),
  );
  // the diagnostics panel by touch: ДАННИ on the pause screen, then back to play with it on screen
  const diagAt = await menuButton('diag');
  if (diagAt) await tap(diagAt, 18);
  await wait(() => window.__renderer.diag.on);
  const resumeAt = await menuButton('resume');
  if (resumeAt) await tap(resumeAt, 19);
  await wait(() => window.__me.state === 'playing' && window.__renderer.diag.reading !== null, 5000);
  await play(1200);
  await phone.screenshot({ path: `${outDir}/11d-phone-diagnostics.jpg`, type: 'jpeg', quality: 80 });
  const phoneDiag = await pg(() => ({ on: window.__renderer.diag.on, state: window.__me.state, fps: window.__renderer.diag.reading?.fps ?? 0 }));
  check('phone: ДАННИ on the pause screen shows the diagnostics panel over the game', !!diagAt && phoneDiag.on && phoneDiag.state === 'playing' && phoneDiag.fps > 0, JSON.stringify(phoneDiag));

  // ---- the inventory: the bag under the camera opens it, a card under a finger takes a blaster in hand, НАЗАД goes back to play
  await pg(() => window.__me.inventory.add('blizzard'));
  await wait(() => window.__me.ui.touch?.buttons.some((b) => b.def.id === 'bag'), 5000);
  await tap(await button('bag'), 41);
  await wait(() => window.__me.page.open === 'inventory' && window.__me.ui.buttons.some((b) => b.id === 'item:blizzard'));
  await phone.screenshot({ path: `${outDir}/13-phone-inventory.jpg`, type: 'jpeg', quality: 80 });
  // every card and button a finger can press, all of them on the screen
  const bag = await pg(() => {
    const me = window.__me;
    const bs = me.ui.buttons;
    return {
      state: me.state, tabs: bs.filter((b) => b.id.startsWith('bag_tab_')).length,
      low: Math.min(...bs.map((b) => b.rect.h)), bottom: Math.max(...bs.map((b) => b.rect.y + b.rect.h)), right: Math.max(...bs.map((b) => b.rect.x + b.rect.w)),
      w: window.innerWidth, h: window.innerHeight,
    };
  });
  const cardAt = await menuButton('item:blizzard');
  if (cardAt) await tap(cardAt, 42);
  await wait(() => window.__me.arsenal.held === 'blizzard');
  const held = await pg(() => window.__me.arsenal.held);
  // the cars' tab, then back
  const carsAt = await menuButton('bag_tab_4');
  if (carsAt) await tap(carsAt, 43);
  await wait(() => window.__me.page.bag === 4);
  const onCars = await pg(() => window.__me.page.bag);
  const bagBack = await menuButton('page_back');
  if (bagBack) await tap(bagBack, 44);
  // play again, its buttons back on the screen
  await wait(() => window.__me.state === 'playing' && window.__me.ui.touch?.buttons.some((b) => b.def.id === 'pause'), 5000);
  check(
    'phone: the bag opens the inventory, its cards fit the screen and a finger, one takes a blaster in hand, НАЗАД goes back to play',
    bag.state === 'paused' && bag.tabs === 5 && bag.low >= 44 && bag.bottom <= bag.h && bag.right <= bag.w && held === 'blizzard' && onCars === 4 && (await pg(() => window.__me.state)) === 'playing',
    JSON.stringify({ ...bag, held, onCars }),
  );

  // ---- something to eat in the bag: its button is there, and eats it
  await pg(() => window.__me.inventory.add('apple'));
  await wait(() => window.__me.ui.touch?.buttons.some((b) => b.def.action === 'eat'), 5000);
  await tap(await button(await pg(() => window.__me.ui.touch?.buttons.find((b) => b.def.action === 'eat')?.def.id)), 45);
  await wait(() => window.__me.eating.active.length > 0);
  await phone.screenshot({ path: `${outDir}/13b-phone-ate.jpg`, type: 'jpeg', quality: 80 });
  const ate = await pg(() => window.__me.eating.active.map((a) => a.id).join());
  check('phone: ХАПНИ eats what is in the bag', ate === 'apple', ate);
  await pg(() => window.__me.eating.reset());

  // ---- a gum: СКОК held flies under its bubble, let go comes down (when it bursts is no matter here: not before that)
  await pg(() => {
    const me = window.__me;
    me.inventory.add('gum');
    me.eating.eat('gum');
    me.eating.active[0].bursts = 55;
  });
  await finger('touchStart', [{ ...(await button('jump')), id: 46 }]);
  await wait(() => window.__me.player.z > 5 * 14, 8000);
  await phone.screenshot({ path: `${outDir}/13c-phone-gum.jpg`, type: 'jpeg', quality: 80 });
  const flying = await pg(() => ({ z: window.__me.player.z / 14, air: window.__me.player.air }));
  await finger('touchEnd', []);
  await wait(() => window.__me.player.vz < 0, 3000);
  const sinks = await pg(() => window.__me.player.vz < 0);
  await pg(() => window.__me.eating.active.forEach((a) => (a.bursts = 0)));
  await wait(() => window.__me.player.z === 0 && !window.__me.player.fling, 12000);
  const down = await pg(() => ({ z: window.__me.player.z, air: window.__me.player.air, chewing: window.__me.eating.active.length, whole: window.__me.player.health === window.__me.player.maxHealth }));
  check('phone: with a gum СКОК held flies, let go comes down, and after the burst they land unhurt', flying.z > 5 && flying.air === 1 && sinks && down.z === 0 && down.air === 0 && down.chewing === 0 && down.whole, JSON.stringify({ flying, sinks, down }));
  await shut(ctx);
}

/** Photo mode on a phone, in the stopped car: the camera button, a drag, a pinch, the shutter, ✕; then the album, and its picture to the share sheet. */
async function phonePhoto({ check, outDir }, phone, finger, tap, pg, { play, wait, drawn }, button) {
  await wait(() => Math.abs(window.__me.player.vehicle?.speed ?? 0) < 0.05 * 14, 8000);
  await play(600);
  const before = await pg(viewOf);
  await tap(await button('photo'), 20);
  await wait(() => window.__me.photo.open && window.__me.ui.touch?.mode === 'photo');
  await play(300);
  const ids = await pg(() => window.__me.ui.touch?.buttons.map((b) => b.def.id).join());
  check('phone: the camera button opens photo mode, with only a shutter and ✕ on screen', (await pg(() => window.__me.photo.open)) && ids === 'shutter,close_photo', ids);
  // one finger turns the camera round the car, two pinch it nearer
  const o0 = await pg(() => ({ yaw: window.__me.photo.yaw, dist: window.__me.photo.dist }));
  await finger('touchStart', [{ x: 300, y: 200, id: 21 }]);
  for (let i = 1; i <= 5; i++) {
    await finger('touchMove', [{ x: 300 + i * 30, y: 200, id: 21 }]);
    await play(60);
  }
  await finger('touchEnd', []);
  await play(200);
  const turned = (await pg(() => window.__me.photo.yaw)) - o0.yaw;
  await finger('touchStart', [{ x: 360, y: 200, id: 22 }]);
  await play(150);
  await finger('touchStart', [{ x: 360, y: 200, id: 22 }, { x: 440, y: 200, id: 23 }]);
  await play(150);
  for (let i = 1; i <= 5; i++) {
    await finger('touchMove', [{ x: 360 - i * 20, y: 200, id: 22 }, { x: 440 + i * 20, y: 200, id: 23 }]);
    await play(60);
  }
  await finger('touchEnd', []);
  await play(200);
  const o1 = await pg(() => ({ yaw: window.__me.photo.yaw, dist: window.__me.photo.dist }));
  check('phone: in photo mode a drag turns the camera, two fingers bring it nearer (without turning it)', turned > 0.4 && o1.dist < o0.dist * 0.8 && Math.abs(o1.yaw - o0.yaw - turned) < 0.05, `${turned.toFixed(2)} rad, ${o0.dist.toFixed(1)} → ${o1.dist.toFixed(1)} m`);
  await phone.screenshot({ path: `${outDir}/12-phone-photo-mode.jpg`, type: 'jpeg', quality: 80 });
  // the shutter: the picture goes into the album, and the mode leaves by itself: the view is back as it was
  await tap(await button('shutter'), 24);
  await drawn(inAlbum, 60000);
  await play(500);
  const last = await pg(taken);
  const after = await pg(viewOf);
  check('phone: the shutter takes the picture into the album and leaves by itself, the view back as it was', last?.fate === 'album' && last.kept === 'kept' && !last.open && sameView(before, after), JSON.stringify({ last, before, after }));
  await tap(await button('photo'), 25);
  await wait(() => window.__me.photo.open && window.__me.ui.touch?.mode === 'photo');
  await tap(await button('close_photo'), 26);
  await wait(() => !window.__me.photo.open);
  check('phone: ✕ leaves photo mode', !(await pg(() => window.__me.photo.open)));

  // the album, from the pause screen: the picture, handed to the share sheet
  const press = async (id, finger) => {
    await wait((id) => window.__me.ui.buttons.some((b) => b.id === id), 10000, id);
    const at = await pg((id) => {
      const r = window.__me.ui.buttons.find((b) => b.id === id)?.rect;
      return r && { x: r.x + r.w / 2, y: r.y + r.h / 2, h: r.h };
    }, id);
    if (at) await tap(at, finger);
    return at?.h ?? 0;
  };
  await wait(() => window.__me.ui.touch?.buttons.some((b) => b.def.id === 'pause'), 5000);
  await tap(await button('pause'), 41);
  await wait(() => window.__me.state === 'paused');
  await press('album', 42);
  await drawn(() => window.__me.page.open === 'album' && window.__me.album.state === 'here');
  await play(500);
  await phone.screenshot({ path: `${outDir}/12c-phone-album.jpg`, type: 'jpeg', quality: 80 });
  await press(`picture:${last?.id}`, 43);
  await wait(() => window.__me.album.open !== '');
  await play(500);
  await phone.screenshot({ path: `${outDir}/12d-phone-album-picture.jpg`, type: 'jpeg', quality: 80 });
  const high = await press('picture_save', 44);
  await drawn(() => !!window.__shared, 10000);
  const shared = await pg(async (id) => {
    const bytes = new Uint8Array(await (await window.__renderer.photos.album.shelf.get(id, false)).arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { saved: window.__renderer.photos.album.saved, given: window.__shared ?? null, jpeg: btoa(bin) };
  }, last?.id ?? '').catch(() => null);
  let file = null;
  if (shared) {
    writeFileSync(`${outDir}/12-photo-phone.jpg`, Buffer.from(shared.jpeg, 'base64'));
    file = picture(readFileSync(`${outDir}/12-photo-phone.jpg`), last.tiles);
    delete shared.jpeg;
  }
  check(
    'phone: СВАЛИ in the album hands the picture to the share sheet: twice the screen\'s pixels a side, seamless and not blank',
    high >= 44 && !!shared && shared.saved === 'shared' && /^poligona-.*\.jpg$/.test(shared.given?.name ?? '') && shared.given?.type === 'image/jpeg' && shared.given.size > 30000 && file.w === last.w && file.h === last.h && file.w > 2390 && file.w <= 2400 && Math.abs(file.w / file.h - 844 / 390) < 0.01 && file.spread > 6 && last.tiles > 1 && file.seams.length === 0,
    `${high} px; ${JSON.stringify(shared)} ${JSON.stringify(file)}`,
  );
  await press('page_back', 45);
  await wait(() => window.__me.album.open === '');
  await press('page_back', 46);
  await wait(() => !window.__me.page.open);
  await press('resume', 47);
  await wait(() => window.__me.state === 'playing' && window.__me.ui.touch?.buttons.some((b) => b.def.id === 'pause'), 5000);
}

/** A monument on a phone: told to photograph it by the camera button (no key named), the shutter, the card, its ОК tapped. */
async function phoneMonument({ check, outDir }, phone, tap, pg, { play, wait, drawn }, button) {
  const near = await pg(beforeMonument, 6);
  // the plate names it, the camera button glows (it is on screen to glow: the pad of the frame after the map closed)
  await wait(() => window.__me.sightHint.now()?.name === 'Димитър Списаревски' && window.__me.ui.touch?.buttons.some((b) => b.def.glows === 'sight'), 5000);
  const urged = await pg(() => (window.__me.sightHint.now()?.name === 'Димитър Списаревски' && window.__me.ui.touch?.buttons.some((b) => b.def.glows === 'sight') ? 'glows' : ''));
  await play(400);
  await phone.screenshot({ path: `${outDir}/14-phone-monument.jpg`, type: 'jpeg', quality: 80 });
  await tap(await button('photo'), 30);
  await wait(() => window.__me.photo.open && window.__me.ui.touch?.mode === 'photo');
  await pg((yaw) => {
    window.__me.photo.yaw = yaw;
    window.__me.photo.pitch = -0.15;
  }, near?.yaw ?? 0);
  await play(300);
  await tap(await button('shutter'), 31);
  await wait(() => !!window.__me.dialog.node?.card, 20000);
  // a tap on the card: the rest of its words at once
  for (let i = 0; i < 6 && !(await pg(() => window.__me.dialog.awaitingChoice)); i++) {
    const r = await pg(() => window.__me.ui.dialogRect);
    if (r) await tap({ x: r.x + r.w / 2, y: r.y + 30 }, 32 + i);
    await play(500);
  }
  const card = await pg(monumentCard);
  await phone.screenshot({ path: `${outDir}/12b-phone-monument-card.jpg`, type: 'jpeg', quality: 80 });
  const ok = await pg(() => window.__me.ui.choiceRects[0]);
  if (ok) await tap({ x: ok.x + ok.w / 2, y: ok.y + ok.h / 2 }, 40);
  await wait(() => !window.__me.dialog.active);
  // play again: the on-screen buttons back (the next step taps one)
  await wait(() => window.__me.ui.touch?.buttons.some((b) => b.def.id === 'pause'), 5000);
  const seen = await pg((id) => (window.__me.stats.seen.monument ?? []).includes(id), near?.id ?? '');
  check('phone: near a monument the camera button glows, its picture opens its card, a tap on ОК closes it', !!near && urged === 'glows' && card?.title === 'Димитър Списаревски' && !!ok && seen && !(await pg(() => window.__me.dialog.active)), JSON.stringify({ near, urged, card, ok: !!ok, seen }));
}
