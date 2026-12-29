import { existsSync } from 'node:fs';

export async function street(ctx) {
  const { page, game0, game, reloaded, check, until, drawn, play, shot, steps, soundsHeard } = ctx;
  const press = async (id) => {
    await until((b) => window.__me.ui.buttons.some((o) => o.id === b), 10000, id);
    const r = await game((b) => window.__me.ui.buttons.find((o) => o.id === b)?.rect, id);
    if (r) await page.mouse.click(r.x + r.w / 2, r.y + r.h / 2);
  };
  await page.goto(game0);
  await page.waitForFunction(() => window.__game && window.__renderer, null, { timeout: 30000 });
  await game(() => localStorage.clear());
  await reloaded(page);
  await page.waitForFunction(() => window.__game && window.__renderer, null, { timeout: 30000 });
  const boot = await game(() => ({ state: window.__me.state, view: window.__me.views.current.id }));
  check('boots to the menu, in third person', boot.state === 'menu' && boot.view === 'shoulder', `view ${boot.view}`);

  // ---- new game: behind the wheel of your car on Tsarigradsko shose
  await page.keyboard.press('n');
  // the daily paper lies open: its first mission is theirs already, until they give it up; closing it is the way into play
  await until(() => window.__me.page.greeting && window.__me.ui.buttons.some((b) => b.id === 'daily:quick'));
  const paper = await game(() => ({ open: window.__me.page.open, state: window.__me.state, first: window.__me.daily.stateOf('quick'), second: window.__me.daily.stateOf('drive') }));
  await shot('0-paper');
  await press('daily:quick');
  await until(() => window.__me.daily.stateOf('quick') === 'open');
  const free = await game(() => ({ open: window.__me.page.open, first: window.__me.daily.stateOf('quick') }));
  await press('page_back');
  await until(() => window.__me.page.open === 'story' && window.__me.ui.buttons.some((b) => b.id === 'page_back'));
  const story = await game(() => ({ state: window.__me.state, cover: window.__me.page.story?.cover }));
  await shot('0-story');
  await press('page_back');
  await until(() => window.__me.state === 'playing');
  check('the daily paper lies open as you come in, its first mission yours to give up; closing it shows the picture of the story mission you have come to, and closing that starts play', paper.open === 'paper' && paper.state === 'paused' && paper.first === 'playing' && paper.second !== 'playing' && free.open === 'paper' && free.first === 'open' && story.state === 'paused' && !!story.cover && (await game(() => window.__me.state === 'playing' && !window.__me.page.open)), JSON.stringify({ paper, free, story }));
  await play(500);
  const start = await game(() => {
    const g = window.__game, me = window.__me;
    const car = me.vehicleUse.homeCar;
    return {
      state: me.state,
      inCar: me.player.vehicle === car,
      street: g.world.streetNameAt(me.player.x, me.player.y),
      car: car?.def.id,
      carName: car?.def.name,
      toCar: car ? Math.hypot(me.player.x - car.x, me.player.y - car.y) / 14 : -1,
    };
  });
  check('new game starts playing', start.state === 'playing');
  check('starts behind the wheel on Tsarigradsko shose', start.inCar && /Цариградско/.test(start.street ?? ''), `${start.car} on ${start.street}`);
  // ---- the keys for what they are doing are listed (a computer), and K shows fewer of them, none, all again (real key)
  const listed = async () => game(() => ({ level: window.__me.hints.level, keys: window.__me.hints.keys().map((k) => k.id) }));
  const keysAll = await listed();
  await page.keyboard.press('k');
  await until(() => window.__me.hints.level === 'main');
  const keysMain = await listed();
  await page.keyboard.press('k');
  await until(() => window.__me.hints.level === 'off');
  const keysOff = await listed();
  await page.keyboard.press('k');
  await until(() => window.__me.hints.level === 'all');
  check('at the wheel the keys are listed, the way out first; K shows only the main ones, none, then all again',
    keysAll.level === 'all' && keysAll.keys[0] === 'leave' && keysAll.keys.includes('drive') && keysAll.keys.includes('map')
      && keysMain.keys.includes('leave') && !keysMain.keys.includes('drive') && keysOff.keys.length === 0,
    JSON.stringify({ keysAll, keysMain, keysOff }));
  // the menu's background traffic is replaced on a new game: none of it may linger in 3D
  const ghosts = await game(() => {
    const a = window.__renderer.scene.actors;
    const live = new Set([...window.__game.vehicles, ...window.__game.npcs]);
    return [...a.vehicles.keys(), ...a.people.keys()].filter((e) => !live.has(e)).length;
  });
  check('no ghost cars or people in 3D after a new game', ghosts === 0, `${ghosts} stale views`);
  // real people: the clips and the hero's body, by the names peopleModels.json gives them
  await drawn(() => { const r = window.__renderer.scene.actors.real; return !r || r.failed || r.stats.bodies > 0; }, 20000);
  const real = await game(() => { const r = window.__renderer.scene.actors.real; return r && { ready: r.ready, bodies: r.stats.bodies, failed: r.failed }; });
  check('real people load: their clips and bodies, by their hashed names', !!real && real.ready && real.bodies > 0 && !real.failed, JSON.stringify(real));
  await shot('1-start');
  // (after the ghost check: these steps run without drawing, the 3D views catch up later)
  // the boulevard is never empty (WORLD_CONFIG.ambient.busyRoads)
  const boulevard = await game(() => {
    const g = window.__game, me = window.__me;
    const p = me.player;
    const on = () => g.vehicles.filter((v) => v.alive && v.brain?.kind === 'traffic' && /Цариградско/.test(v.brain.edge?.road.name ?? '') && Math.hypot(v.x - p.x, v.y - p.y) < 220 * 14).length;
    const now = on();
    for (let i = 0; i < 600; i++) g.step(1 / 60);
    return { now, later: on() };
  });
  check('Tsarigradsko is busy', boulevard.now >= 8 && boulevard.later >= 8, `${boulevard.now} cars at the start, ${boulevard.later} ten seconds later`);

  // ---- step out of it (real key)
  await page.keyboard.press('f');
  await until(() => !window.__me.player.vehicle);
  check('steps out of the car', true);

  // ---- walk to the car and drive it (real keys), on a street cleared of random traffic
  // so a chance collision cannot raise the heat and derail the steps after it
  await game(() => {
    const g = window.__game, me = window.__me, v = me.vehicleUse.homeCar;
    for (const o of g.vehicles) if (o !== v && Math.hypot(o.x - v.x, o.y - v.y) < 90 * 14) o.alive = false;
    for (const n of g.npcs) if (!n.tag && Math.hypot(n.x - v.x, n.y - v.y) < 90 * 14) n.alive = false;
    me.player.place(v.x - Math.sin(v.angle) * (v.halfW + 14), v.y + Math.cos(v.angle) * (v.halfW + 14), 0);
  });
  await steps(3);
  const prompt = await game(() => window.__me.interaction.prompt);
  check('[F] prompt for the car', prompt.includes(start.carName), prompt);
  const act = await game(() => window.__me.hints.keys()[0]);
  check('beside the car the list of keys says what F does here', act?.id === 'act' && act.context === true, JSON.stringify(act));
  await page.keyboard.press('f');
  await until(() => !!window.__me.player.vehicle);
  // hold the key, but advance the simulation directly: headless frames are slow
  await page.keyboard.down('w');
  await play(100);
  await steps(90);
  await page.keyboard.up('w');
  const drive = await game(() => ({ inCar: window.__me.player.vehicle?.def.id, km: window.__me.stats.n.drive ?? 0, stolen: window.__me.stats.n.taken ?? 0, wanted: window.__me.wanted.level }));
  check('drives your car', drive.inCar === start.car && drive.km > 2, `${drive.km.toFixed(1)} m`);
  check('own car is no theft', drive.stolen === 0, `wanted ${drive.wanted}`);
  // H blows the car's own horn, a recording
  await page.keyboard.press('h');
  const honked = await until(() => window.__me.player.vehicle?.hornTimer > 0, 3000).then((h) => !!h);
  const horn = await game(() => window.__me.player.vehicle?.def.horn);
  const heard = [...soundsHeard];
  check('H blows the car\'s own horn, a real recording', honked && heard.some((f) => f.startsWith(`/sounds/horns/${horn}.`)), `${horn} ${honked ? 'blown' : 'silent'}; fetched ${heard.length} sounds`);
  // its engine is a recording (loops of a real engine held at steady revs), once loaded
  const engine = await game(() => window.__me.player.vehicle?.def.engine.recorded);
  const revved = !engine || (await drawn(`window.__me.audio.heard.has('engine:${engine}')`, 8000).then((h) => !!h));
  check('the car\'s engine is a real recording', !!engine && revved, `${engine ?? 'synthesised'} ${revved ? 'heard' : 'silent'}`);
  // the radio is on from the moment you get in; Q turns the dial, and off is one of its places
  const dial = () => game(() => ({ on: window.__me.player.vehicle?.radio ?? '', now: window.__me.radio.words }));
  const first = await dial();
  await page.keyboard.press('q');
  const second = await until(`window.__me.player.vehicle?.radio !== '${first.on}'`, 3000).then((h) => !!h);
  const after = await dial();
  // the music itself is not in git (npm run build-radio): heard only where it is
  const music = first.on !== '' && existsSync('public/radio');
  const played = !music || (await drawn(`[...window.__me.audio.heard].some((id) => id.startsWith('radio:'))`, 8000).then((h) => !!h));
  check('the car has its radio on, and Q changes the station', first.on !== '' && first.now !== '' && second && played, `${first.on} (${first.now}) → ${after.on || 'off'}${music ? (played ? ', heard' : ', silent') : ', no music here'}`);
  // chased, the police are heard on the radio in the car, speaking of this very one
  const hunted = await game(() => {
    const me = window.__me;
    me.reportCrime('police_car_theft', me.player.x, me.player.y);
    return me.wanted.level;
  });
  // its recordings are asked for as a call is made, and it says nothing until they are here: a tenth of a second of the
  // world at a time, each time with the world standing until all that was asked for has come
  let spoke = false;
  for (let i = 0; i < 100 && !spoke; i++) {
    await steps(6);
    await drawn(() => ![...window.__me.audio.bank.buffers.values()].includes(null), 20000);
    spoke = await game(() => !!window.__me.policeRadio.words);
  }
  const words = await game(() => window.__me.policeRadio.words?.text ?? '');
  await game(() => window.__me.wanted.clear());
  check('chased in the car, the police radio is heard', hunted > 0 && spoke && words !== '', words || 'silent');
  // a car driving by is heard too, its own recorded engine
  await game(() => {
    const g = window.__game, v = window.__me.player.vehicle, M = 14;
    const o = g.spawnVehicle('golf', v.x - Math.sin(v.angle) * 6 * M, v.y + Math.cos(v.angle) * 6 * M, v.angle);
    o.driver = 'ai';
    o.input.throttle = 1;
    o.vx = Math.cos(v.angle) * 8 * M;
    o.vy = Math.sin(v.angle) * 8 * M;
    window.__passer = o;
  });
  const passed = await drawn(`window.__me.audio.heard.has('traffic-engine')`, 8000).then((h) => !!h);
  await game(() => { window.__passer.alive = false; });
  check('a car driving by is heard, its own recorded engine', passed, passed ? 'heard' : 'silent');

  // another player somewhere in the city: a grey arrow points to them, with their name
  const other = await game(() => {
    const g = window.__game, me = window.__me, f = me.focus(), M = 14;
    const o = g.addSlotAsIs({ input: new me.input.constructor(null), audio: me.audio, name: 'Мария' });
    o.state = 'playing';
    o.player.x = f.x + 120 * M;
    o.player.y = f.y - 60 * M;
    window.__other = o;
    return me.gps.players().map((a) => `${a.label} ${Math.round(a.metres)} m`);
  });
  await play(300);
  await shot('2-driving');
  await game(() => { window.__game.slots.splice(window.__game.slots.indexOf(window.__other), 1); });
  check('another player: a grey arrow points to them, with their name', other.length === 1 && other[0].startsWith('Мария'), JSON.stringify(other));

  // ---- a peaceful game: your car passes through people like ghosts, nobody falls or gets hurt
  const ghost = await game(() => {
    const g = window.__game, me = window.__me, v = me.player.vehicle;
    // what went before (a knock from the traffic) is not this step's
    me.wanted.clear();
    const n = g.spawnNpc('civilian', v.x + Math.cos(v.angle) * 4 * 14, v.y + Math.sin(v.angle) * 4 * 14, { tag: 'smoke_ghost' });
    n.brain = 'contact';
    const x0 = n.x, y0 = n.y;
    v.vx = Math.cos(v.angle) * 12 * 14;
    v.vy = Math.sin(v.angle) * 12 * 14;
    let through = false;
    for (let i = 0; i < 40; i++) {
      g.step(1 / 60);
      if (Math.hypot(v.x - n.x, v.y - n.y) < 1.2 * 14) through = true;
    }
    const out = { through, alive: n.alive, moved: Math.hypot(n.x - x0, n.y - y0) / 14, wanted: me.wanted.level };
    n.alive = false;
    return out;
  });
  check('your car passes through people', ghost.through && ghost.alive && ghost.moved < 0.3 && ghost.wanted === 0, `moved ${ghost.moved.toFixed(2)} m, wanted ${ghost.wanted}`);
  // brake to a stop with the real key (held only until the car stands: held longer it reverses), then step out
  await page.keyboard.down('s');
  await play(100);
  await game(() => {
    const g = window.__game, me = window.__me;
    for (let i = 0; i < 240 && Math.abs(me.player.vehicle?.speed ?? 0) > 0.5 * 14; i++) g.step(1 / 60);
  });
  await page.keyboard.up('s');
  await play(100);
  const stopped = await game(() => Math.abs(window.__me.player.vehicle?.speed ?? 0) / 14);
  await page.keyboard.press('f');
  await until(() => !window.__me.player.vehicle);
  check('gets out of the car', await game(() => !window.__me.player.vehicle), `at ${stopped.toFixed(1)} m/s`);

  // ---- on foot: W walks, Shift + W runs, Space jumps
  const footSpeed = () => game(() => {
    let top = 0;
    for (let i = 0; i < 40; i++) {
      window.__game.step(1 / 60);
      top = Math.max(top, Math.hypot(window.__me.player.vx, window.__me.player.vy) / 14);
    }
    return top;
  });
  await page.keyboard.down('w');
  await play(100);
  const walkSpeed = await footSpeed();
  // the hero's steps and the city around are real recordings
  const stepped = await drawn(() => window.__me.audio.heard.has('steps-walk'), 8000).then((h) => !!h);
  const city = await game(() => [...window.__me.audio.heard]);
  check('the street sounds real: steps, and the city around by the hour', stepped && city.some((id) => /traffic|city|birds|crickets/.test(id)), city.join(', '));
  await page.keyboard.down('Shift');
  await play(100);
  const runSpeed = await footSpeed();
  await page.keyboard.up('Shift');
  await page.keyboard.up('w');
  check('W walks, Shift runs', walkSpeed > 2.5 && runSpeed > walkSpeed * 1.6, `walk ${walkSpeed.toFixed(1)} m/s, run ${runSpeed.toFixed(1)} m/s`);
  await page.keyboard.press('Space');
  await until(() => window.__me.player.z > 0, 3000);
  const jump = await game(() => {
    const p = window.__me.player;
    let top = p.z;
    for (let i = 0; i < 90; i++) {
      window.__game.step(1 / 60);
      top = Math.max(top, p.z);
    }
    return { top: top / 14, landed: p.z === 0 };
  });
  check('Space jumps and lands again', jump.top > 0.3 && jump.landed, JSON.stringify(jump));

  // ---- money comes by itself, $5 a second up to $5000
  const income = await game(() => {
    const g = window.__game, me = window.__me, p = me.player, low = p.cash;
    for (let i = 0; i < 120; i++) g.step(1 / 60);
    const gained = p.cash - low;
    p.cash = 4998;
    for (let i = 0; i < 180; i++) g.step(1 / 60);
    return { gained, capped: p.cash };
  });
  check('$5 a second by itself, never past $5000', income.gained === 10 && income.capped === 5000, JSON.stringify(income));

  // ---- the police only arrest: an officer at arm's length puts the cuffs on, nobody shoots; it costs by the stars
  const arrest = await game(() => {
    const g = window.__game, me = window.__me, p = me.player;
    p.cash = 4000;
    me.wanted.setLevel(2);
    g.spawnNpc('cop', p.x + 14, p.y, { owner: me.id }); // an officer after this player
    let busted = false, stars = 0;
    for (let i = 0; i < 480 && !busted; i++) {
      stars = me.wanted.level;
      g.step(1 / 60);
      busted = me.life.downKind === 'busted';
    }
    const hp = p.health, held = p.cash;
    for (let i = 0; i < 300 && me.life.downKind; i++) g.step(1 / 60);
    const left = p.cash;
    for (let i = 0; i < 60; i++) g.step(1 / 60);
    return { busted, hp, held, left, stars, after: me.life.downKind, wanted: me.wanted.level };
  });
  check('police arrest you, unhurt', arrest.busted && arrest.hp === 100 && arrest.after === '' && arrest.wanted === 0, JSON.stringify(arrest));
  // (`fine` in `POLICE_RESPONSE`, by the stars at the moment of the arrest)
  check('an arrest costs by its stars: $3000 at two', arrest.stars === 2 && arrest.left === arrest.held - 3000, JSON.stringify(arrest));

  // ---- out of a car the officers nearly had (F), a moment to run: the bar holds, drawn over everything
  const outOfCar = await game(() => {
    const g = window.__game, me = window.__me, p = me.player, M = 14;
    p.invuln = 0;
    const v = g.spawnVehicle('golf', p.x + 3 * M, p.y, 0);
    window.__outCar = v;
    me.vehicleUse.enter(v);
    me.wanted.setLevel(2);
    const cop = g.spawnNpc('cop', v.x + 1.2 * M, v.y, { owner: me.id });
    for (let i = 0; i < 600 && me.wanted.bustProgress < 0.8; i++) {
      v.input.throttle = 0;
      v.input.brake = 1;
      cop.x = v.x + 1.2 * M;
      cop.y = v.y;
      g.step(1 / 60);
    }
    const inCar = me.wanted.bustProgress;
    me.controls.intend({ do: 'interact' }); // what F gives
    g.step(1 / 60);
    const out = !p.vehicle;
    const from = g.time;
    const off = me.bus.on('PLAYER_BUSTED', () => {
      window.__bustedAfter = g.time - from;
      off();
    });
    for (let i = 0; i < 40; i++) g.step(1 / 60);
    return { inCar, out, held: me.wanted.bustProgress, near: Math.hypot(cop.x - p.x, cop.y - p.y) / M };
  });
  await shot('4-arrest-out-of-car');
  const busted = await game(() => {
    const g = window.__game, me = window.__me;
    for (let i = 0; i < 300 && me.life.downKind !== 'busted'; i++) g.step(1 / 60);
    for (let i = 0; i < 300 && me.life.downKind; i++) g.step(1 / 60);
    window.__outCar.alive = false;
    return window.__bustedAfter ?? 0;
  });
  check('out of a car the police nearly had, a moment to run', outOfCar.out && outOfCar.inCar >= 0.8 && Math.abs(outOfCar.held - outOfCar.inCar) < 0.01 && busted > 1, `${outOfCar.out ? 'out' : 'still in'}: bar ${outOfCar.inCar.toFixed(2)} in the car, ${outOfCar.held.toFixed(2)} on foot 0.7 s later with the officer ${outOfCar.near.toFixed(1)} m away, arrested ${busted.toFixed(2)} s after stepping out`);
}
