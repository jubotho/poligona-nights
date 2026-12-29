export async function jobs(ctx) {
  const { game, steps, check, page, shot, until, play } = ctx;
  // ---- someone on the street with a job: a mark over their head; F, yes, find what they
  // lost in the yard, bring it back (the job is made up from src/data/jobs.ts on the real map)
  const met = await game(() => {
    const g = window.__game, me = window.__me;
    me.wanted.clear();
    const lm = g.world.findLandmark('кв. Полигона'), home = g.world.findSafeSpawn(lm.x, lm.y);
    me.player.place(home.x, home.y, 0);
    me.encounters.reset();
    const job = me.encounters.meet(8, 60, false, 'lost_thing');
    const n = job && g.npcs.find((o) => o.alive && o.hails === me.id);
    if (!n) return { job: !!job };
    // the blue arrow leads to them from afar
    me.player.place(n.x + 60 * 14, n.y, Math.PI);
    const far = me.gps.side();
    const arrow = far?.label === 'ПОРЪЧКА' && Math.hypot(far.x - n.x, far.y - n.y) < 1;
    me.player.place(n.x + 2 * 14, n.y, Math.PI);
    me.player.lookYaw = Math.PI;
    return { job: true, id: job.quest.id, giver: n.character, talk: n.talk, arrow };
  });
  await steps(3);
  const hail = await game(() => window.__me.interaction.prompt);
  check('someone with a job stands on the street, a mark over their head, a blue arrow to them', met.job && met.arrow && /Говори/.test(hail), `${JSON.stringify(met)} ${hail}`);
  await play(400);
  await shot('3d-job');
  await page.keyboard.press('f');
  await until(() => window.__me.dialog.awaitingChoice);
  await page.keyboard.press('1');
  for (let i = 0; i < 10 && (await game(() => window.__me.dialog.active)); i++) {
    await page.keyboard.press('Space');
    await play(150);
  }
  const took = await game(() => {
    const g = window.__game, me = window.__me, q = me.quests.active, m = me.quests.marker(), pk = g.pickups.find((p) => p.active && p.tag.startsWith(q?.def.id ?? '-'));
    const side = me.gps.side(), main = me.gps.main();
    return { id: q?.def.id ?? '', step: q?.def.steps[q.index].type ?? '', ring: m ? m.radius / 14 : 0, item: !!pk, blue: !!side?.side && side.x === m?.x, red: !!main };
  });
  check('saying yes starts the job: a ring to search, the thing somewhere in it', took.id === met.id && took.step === 'FIND_ITEM' && took.ring > 10 && took.item && took.blue && !took.red, JSON.stringify(took));
  const found = await game(() => {
    const g = window.__game, me = window.__me, q = me.quests.active, pk = g.pickups.find((p) => p.active && p.tag.startsWith(q.def.id));
    me.player.place(pk.x, pk.y, 0);
    for (let i = 0; i < 20; i++) g.step(1 / 60);
    const n = g.npcs.find((o) => o.alive && o.tag === q.def.id + '.giver');
    if (n) me.player.place(n.x + 1.5 * 14, n.y, Math.PI);
    for (let i = 0; i < 20; i++) g.step(1 / 60);
    return { done: !me.quests.active, banner: me.messages.banner?.title ?? '', jobs: me.stats.n.jobs ?? 0, hails: g.npcs.some((o) => o.alive && o.hails === me.id) };
  });
  check('found and brought back: the job is done and paid', found.done && found.banner === 'ПОРЪЧКАТА Е ИЗПЪЛНЕНА' && found.jobs === 1 && !found.hails, JSON.stringify(found));

  // ---- the newer kinds of job: a car found in a search ring (with its keys: no theft), a wait
  // in the pharmacy, places looked at on a night round
  const more = await game(() => {
    const g = window.__game, me = window.__me, M = 14;
    const run = (n) => { for (let i = 0; i < n; i++) g.step(1 / 60); };
    const begin = (template) => {
      if (me.player.vehicle) me.vehicleUse.leave(true);
      me.wanted.clear();
      const lm = g.world.findLandmark('кв. Полигона'), home = g.world.findSafeSpawn(lm.x, lm.y);
      me.player.place(home.x, home.y, 0);
      me.encounters.reset();
      const job = me.encounters.meet(8, 60, false, template);
      return job && me.quests.start(job.quest.id) ? job : null;
    };
    const type = () => me.quests.active?.def.steps[me.quests.active.index].type ?? '';
    const out = {};
    // Sasho's car, parked somewhere in the ring
    let job = begin('lost_car');
    const ring = me.quests.marker();
    const car = job && g.vehicles.find((v) => v.tag === job.quest.id + '.car');
    out.car = { ring: ring ? ring.radius / M : 0, hidden: !!car && Math.hypot(car.x - ring.x, car.y - ring.y) > 1 };
    if (car) {
      me.player.place(car.x + 3 * M, car.y, 0);
      me.vehicleUse.enter(car);
      run(5);
      out.car.wanted = me.wanted.level;
      out.car.next = type();
      const back = me.quests.marker();
      car.x = back.x; car.y = back.y; car.vx = car.vy = 0;
      run(10);
      out.car.done = !me.quests.active;
    }
    // Bobi's syrup: get there, wait at the till, bring it back
    job = begin('night_pharmacy');
    if (job) {
      let m = me.quests.marker();
      me.player.place(m.x, m.y, 0);
      run(5);
      out.pharmacy = { wait: type() };
      run(60 * 4.5);
      out.pharmacy.back = type();
      m = me.quests.marker();
      me.player.place(m.x, m.y, 0);
      run(5);
      out.pharmacy.done = !me.quests.active;
    }
    // Zhoro's night round: stand near each place and look at it
    job = begin('street_check');
    if (job) {
      out.round = { looked: 0 };
      for (let k = 0; k < 3 && type() === 'LOOK_AT'; k++) {
        const m = me.quests.marker();
        me.player.place(m.x - 12 * M, m.y, 0);
        me.player.lookYaw = Math.PI; // away from it: nothing
        run(60 * 2.5);
        const stuck = type() === 'LOOK_AT' && me.quests.active.index === k;
        me.player.lookYaw = 0; // at it
        run(60 * 2.5);
        if (stuck) out.round.looked++;
      }
      const m = me.quests.marker();
      me.player.place(m.x, m.y, 0);
      run(5);
      out.round.done = !me.quests.active;
    }
    return out;
  });
  check('a lost car: a ring to search, its keys (no theft), driven back to its owner', more.car?.ring > 20 && more.car.hidden && more.car.wanted === 0 && more.car.next === 'DELIVER_VEHICLE' && more.car.done, JSON.stringify(more.car));
  check('the night pharmacy: a wait at the till, then back with the syrup', more.pharmacy?.wait === 'WAIT_AT' && more.pharmacy.back === 'GO_TO_LOCATION' && more.pharmacy.done, JSON.stringify(more.pharmacy));
  check('the night round: three places looked at (not looked away from), then reported', more.round?.looked === 3 && more.round.done, JSON.stringify(more.round));

  // ---- the places store (the game server's, faked here): a pharmacy open at 23:00 by its
  // hours (the odd ones; the even ones are shut), its photo pinned to the offer
  const store = await game(() => {
    const g = window.__game, me = window.__me;
    const nights = Array.from({ length: 7 }, () => [[1200, 1560]]);
    g.places.facts = { get: (id) => (id.startsWith('n') ? { id, name: 'Аптека ' + id, hours: Number(id.slice(1)) % 2 ? nights : [[], [], [], [], [], [], []], phone: null, address: null, photo: { small: '/icon.svg', large: '/icon.svg', author: 'Смоук' } } : null) };
    g.clock.set(23, true);
    if (me.player.vehicle) me.vehicleUse.leave(true);
    const lm = g.world.findLandmark('кв. Полигона'), home = g.world.findSafeSpawn(lm.x, lm.y);
    me.player.place(home.x, home.y, 0);
    me.encounters.reset();
    const job = me.encounters.meet(8, 60, false, 'night_pharmacy');
    const to = job?.quest.steps[0].at;
    const shown = job ? me.dialog.start(job.offer.id) : false;
    const photo = me.dialog.node?.photo;
    return { job: !!job, open: !!to && to.id % 2 === 1, shown, photo: photo?.src ?? '', caption: photo?.caption ?? '', text: me.dialog.node?.text ?? '' };
  });
  await play(600);
  await shot('7-job-photo');
  await game(() => {
    const g = window.__game, me = window.__me;
    me.dialog.end();
    me.encounters.reset();
    g.places.facts = null;
  });
  check('a job from the places store: a place open then, its photo pinned to the offer', store.job && store.open && store.shown && store.photo === '/icon.svg' && store.caption.startsWith('Аптека') && !store.text.includes('{'), JSON.stringify(store));
  // ---- the real neighbourhoods: walk into the one next door and it is named
  const hood = await game(() => {
    const g = window.__game, me = window.__me, M = 14;
    const run = (n) => { for (let i = 0; i < n; i++) g.step(1 / 60); };
    if (me.player.vehicle) me.vehicleUse.leave(true);
    const lm = g.world.findLandmark('кв. Полигона'), home = g.world.findSafeSpawn(lm.x, lm.y);
    me.player.place(home.x, home.y, 0);
    run(120);
    const start = g.world.districtAt(home.x, home.y);
    let other = null;
    for (let r = 150; r <= 1200 && !other; r += 150) {
      for (let a = 0; a < 16 && !other; a++) {
        const x = home.x + Math.cos((a / 16) * Math.PI * 2) * r * M, y = home.y + Math.sin((a / 16) * Math.PI * 2) * r * M;
        const n = g.world.districtAt(x, y);
        if (n && n !== start && g.world.inBounds(x, y)) {
          const p = g.world.findSafeSpawn(x, y);
          if (g.world.districtAt(p.x, p.y) === n) other = { p, n };
        }
      }
    }
    if (!other) return { start, other: '' };
    me.messages.clear();
    me.player.place(other.p.x, other.p.y, 0);
    run(150);
    return { start, other: other.n, told: me.messages.toasts.map((t) => t.text) };
  });
  check('the real neighbourhoods: walking into the next one names it', !!hood.start && !!hood.other && hood.told?.includes(hood.other), JSON.stringify(hood));

  // ---- jobs further out (to 3 km): a ride into another neighbourhood; an errand to one chain's shop
  const further = await game(() => {
    const g = window.__game, me = window.__me;
    const meet = (template) => {
      if (me.player.vehicle) me.vehicleUse.leave(true);
      const lm = g.world.findLandmark('кв. Полигона'), home = g.world.findSafeSpawn(lm.x, lm.y);
      me.player.place(home.x, home.y, 0);
      me.encounters.reset();
      return me.encounters.meet(8, 60, false, template);
    };
    g.clock.set(12, true);
    const ride = meet('cross_town');
    const to = ride && g.world.resolveAnchor(ride.quest.steps[0].at, false);
    const out = { ride: !!ride, from: ride ? g.world.districtAt(ride.giver.at.x, ride.giver.at.y) : '', to: to ? g.world.districtAt(to.x, to.y) : '' };
    const shop = meet('chain_errand');
    out.shop = shop ? shop.quest.steps[0].at.label ?? shop.quest.steps[0].at.name : '';
    me.encounters.reset();
    return out;
  });
  check('jobs further out: a ride into another neighbourhood, an errand to one chain\'s shop', further.ride && !!further.to && further.to !== further.from && /Фантастико|Kaufland|Billa|Lidl|Еконт|Спиди|Speedy|Econt|easybox|Box/i.test(further.shop), JSON.stringify(further));

  // ---- games on the street (the newer steps): a riddle with no marker, two pictures, posters
  // round three stops on foot, a lost cat asked after, a taxi followed to where it stops, a race
  const games = await game(() => {
    const g = window.__game, me = window.__me, M = 14;
    const run = (n) => { for (let i = 0; i < n; i++) g.step(1 / 60); };
    const step = () => (me.quests.active ? me.quests.active.def.steps[me.quests.active.index] : null);
    const at = (spec) => g.world.resolveAnchor(spec);
    const hint = () => me.quests.active?.hint ?? '';
    const begin = (template) => {
      if (me.player.vehicle) me.vehicleUse.leave(true);
      me.wanted.clear();
      if (me.quests.active) me.quests.fail('');
      const lm = g.world.findLandmark('кв. Полигона'), home = g.world.findSafeSpawn(lm.x, lm.y);
      for (let k = 0; k < 6; k++) {
        me.player.place(home.x, home.y, 0);
        me.encounters.reset();
        const job = me.encounters.meet(8, 60, false, template);
        if (job && me.quests.start(job.quest.id)) return job;
      }
      return null;
    };
    // a car of the player's own to drive (one taken off the street would be a theft, and the police would come)
    const ownCar = (x, y, angle) => {
      const car = g.spawnVehicle('golf', x, y, angle);
      car.playerOwned = true;
      me.vehicleUse.enter(car);
      return car;
    };
    const out = {};
    // the riddle: no marker and no arrow, how warm you are; on foot at the place it is solved
    if (begin('riddle_hunt')) {
      run(2);
      const to = at(step().at);
      out.riddle = { marker: !!me.quests.marker(), side: !!me.gps.side(), hint: hint(), text: me.quests.objectiveText() };
      me.player.place(to.x, to.y, 0);
      run(5);
      out.riddle.done = !me.quests.active;
    }
    // two pictures: one the wrong way is not it, one facing it is
    if (begin('photo_course')) {
      out.photo = { shots: 0, missed: false };
      const w = g.world;
      for (let k = 0; k < 2 && step()?.type === 'PHOTO_OF'; k++) {
        const t = at(step().at);
        const spot = (a, d) => ({ x: t.x - Math.cos(a) * d * M, y: t.y - Math.sin(a) * d * M });
        const clear = (a) => [15, 10].every((d) => !w.isInsideBuilding(spot(a, d).x, spot(a, d).y)) && !w.raycast(spot(a, 18).x, spot(a, 18).y, t.x, t.y);
        const yaw = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i * Math.PI) / 4).find(clear);
        if (yaw === undefined) break;
        const p = spot(yaw, 15);
        me.player.place(p.x, p.y, yaw);
        run(2);
        me.sightseeing.snap(yaw + Math.PI, -0.1, 3);
        run(1);
        if (hint() === 'Не се вижда на снимката — приближи се и го хвани в средата') out.photo.missed = true;
        me.sightseeing.snap(yaw, -0.1, 3);
        run(2);
        out.photo.shots++;
      }
      out.photo.done = !me.quests.active;
    }
    // posters: by car a stop does not count; on foot, all three in any order
    if (begin('concert_posters')) {
      const stops = step().stops.map(at).reverse();
      const car = ownCar(stops[0].x, stops[0].y, 0);
      run(3);
      out.posters = { byCar: hint(), counts: [] };
      me.vehicleUse.leave(true);
      car.alive = false;
      for (const s of stops) {
        me.player.place(s.x, s.y, 0);
        run(3);
        out.posters.counts.push(me.quests.active ? hint() : 'done');
      }
      out.posters.done = !me.quests.active;
    }
    // the lost cat: two neighbours asked (each says their line), then found and brought back
    if (begin('lost_cat')) {
      out.cat = { talks: [] };
      for (let k = 0; k < 2 && step()?.type === 'TALK_TO_NPC'; k++) {
        const n = g.npcs.find((o) => o.alive && o.tag === step().tag && o.owner === me.id);
        if (!n) break;
        // beside them, from another side if someone else stood nearer and no conversation opened
        for (const a of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) {
          me.player.place(n.x + Math.cos(a) * 1.2 * M, n.y + Math.sin(a) * 1.2 * M, a + Math.PI);
          run(2);
          me.interaction.interact();
          if (me.dialog.active) break;
          run(1);
        }
        const talk = { who: n.character, dialog: me.dialog.tree?.id ?? '', text: '' };
        // when no conversation opened: what stood in its way
        if (!talk.dialog) talk.why = { prompt: me.interaction.prompt, d: Math.round(Math.hypot(n.x - me.player.x, n.y - me.player.y) / M * 10) / 10, car: !!me.player.vehicle, dead: me.player.dead, frozen: me.player.frost.frozen, state: me.state, indoor: me.player.indoor, npc: { active: n.active, frozen: n.frost.frozen, state: n.state, brain: n.brain } };
        for (let i = 0; i < 600 && me.dialog.active; i++) {
          talk.text = me.dialog.node?.text ?? talk.text;
          if (me.dialog.awaitingChoice) me.dialog.choose(0);
          else me.dialog.advance();
          run(1);
        }
        out.cat.talks.push(talk);
        run(2);
      }
      out.cat.search = step()?.type ?? '';
      const pk = g.pickups.find((o) => o.active && o.tag === step()?.tag && o.owner === me.id);
      if (pk) me.player.place(pk.x, pk.y, 0);
      run(20);
      const back = me.quests.marker();
      if (back) me.player.place(back.x + 1.5 * M, back.y, 0);
      run(20);
      out.cat.done = !me.quests.active;
    }
    // the taxi: it waits for someone behind a wheel, then drives itself off; kept up with, it stops where it was going
    if (begin('taxi_suitcase')) {
      const taxi = g.vehicles.find((v) => v.alive && v.tag === step().tag && v.owner === me.id);
      out.taxi = { spawned: !!taxi };
      if (taxi) {
        const goal = at(step().at);
        const from = { x: taxi.x, y: taxi.y };
        run(60);
        out.taxi.waited = Math.hypot(taxi.x - from.x, taxi.y - from.y) / M < 2 && hint() === 'Качи се в кола и се приближи — още не е тръгнала' && taxi.driver === 'ai';
        const car = ownCar(taxi.x - Math.cos(taxi.angle) * 12 * M, taxi.y - Math.sin(taxi.angle) * 12 * M, taxi.angle);
        // kept up with: the player's car stood 14 m behind it every half second (never rammed into it;
        // a police car it is put onto is no crime of the player's)
        const behind = () => {
          // (never into another car there: both would burn, and the taxi with them)
          const bx = taxi.x - Math.cos(taxi.angle) * 14 * M, by = taxi.y - Math.sin(taxi.angle) * 14 * M;
          for (const o of g.vehicles) if (o !== taxi && o !== car && Math.hypot(o.x - bx, o.y - by) < 8 * M) o.alive = false;
          // (nor is a car parked along its way this scenario's: on a narrow street the taxi does not
          // get past one that stands in its lane, and knocks into it until it is a wreck: debt.md)
          for (const o of g.vehicles) if (o.parked && Math.hypot(o.x - taxi.x, o.y - taxi.y) < 15 * M) o.alive = false;
          Object.assign(car, { x: taxi.x - Math.cos(taxi.angle) * 14 * M, y: taxi.y - Math.sin(taxi.angle) * 14 * M, angle: taxi.angle, vx: 0, vy: 0, health: car.def.health });
          car.onFire = false;
          me.wanted.clear();
        };
        // the way it still has to go, along its route
        const ahead = () => {
          const b = taxi.brain;
          if (!b?.path.length) return Infinity;
          let d = 0, x = taxi.x, y = taxi.y;
          for (const n of b.path.slice(b.pathI)) [d, x, y] = [d + Math.hypot(n.x - x, n.y - y), n.x, n.y];
          return (d + Math.hypot(goal.x - x, goal.y - y)) / M;
        };
        run(30);
        behind();
        let t = 0;
        for (; t < 20 && !taxi.brain?.path.length; t += 0.5) [run(30), behind()];
        const first = ahead();
        // 30 s of it from when its route is known (asked of `g.routes`, a little each step: it may take a while)
        out.taxi.routeAt = t;
        for (const end = t + 30; t < end && step()?.type === 'FOLLOW'; t += 0.5) [run(30), behind()];
        out.taxi.drove = Math.round(first - ahead());
        // the rest of a long way round is skipped: it is put on its route's last stretch
        const b = taxi.brain;
        const last = b?.path[b.path.length - 2] ?? b?.path[0];
        if (last && step()?.type === 'FOLLOW') {
          // (nothing stands there: put into another car, both would burn)
          for (const o of g.vehicles) if (o !== taxi && o !== car && Math.hypot(o.x - last.x, o.y - last.y) < 100 * M) o.alive = false;
          const next = b.path.at(-1);
          Object.assign(taxi, { x: last.x, y: last.y, angle: next === last ? taxi.angle : Math.atan2(next.y - last.y, next.x - last.x), vx: 0, vy: 0, health: taxi.def.health });
          b.pathI = Math.max(0, b.path.length - 1);
        }
        for (; t < 120 && step()?.type === 'FOLLOW'; t += 0.5) [run(30), behind()];
        out.taxi.left = Math.round(Math.hypot(taxi.x - goal.x, taxi.y - goal.y) / M);
        out.taxi.secs = t;
        out.taxi.next = step()?.type ?? 'none';
      }
    }
    // the race: the count beside the rival, it drives off; the player at the finish first wins
    const race = begin('street_race');
    if (race) {
      const rival = g.vehicles.find((v) => v.alive && v.tag === step().tag && v.owner === me.id);
      out.race = { spawned: !!rival };
      if (rival) {
        const goal = at(step().at);
        const car = ownCar(rival.x + Math.cos(rival.angle + Math.PI / 2) * 4 * M, rival.y + Math.sin(rival.angle + Math.PI / 2) * 4 * M, rival.angle);
        run(30);
        out.race.count = hint();
        for (let i = 0; i < 600 && !me.quests.active?.started; i++) run(1);
        // no traffic in its way: the step is about the race, not a queue at a junction
        for (const o of g.vehicles) if (o !== car && o !== rival && o.brain?.kind === 'traffic' && Math.hypot(o.x - rival.x, o.y - rival.y) < 120 * M) o.alive = false;
        // what it drives in 8 s (along the streets: it may have to turn round first)
        let off = 0;
        for (let i = 0; i < 60 * 8; i++) {
          const x = rival.x, y = rival.y;
          run(1);
          off += Math.hypot(rival.x - x, rival.y - y) / M;
        }
        out.race.off = Math.round(off);
        car.x = goal.x;
        car.y = goal.y;
        car.vx = car.vy = 0;
        run(5);
        out.race.won = !me.quests.active && me.messages.banner?.title === 'ПОРЪЧКАТА Е ИЗПЪЛНЕНА';
      }
    }
    // the sleeping baby: over 40 km/h with them aboard, a warning (the next times, the end)
    if (begin('sleeping_baby')) {
      const giver = g.npcs.find((o) => o.alive && o.tag === step().withNpc && o.owner === me.id);
      out.baby = { limit: step().maxKmh, warned: '', giver: !!giver };
      // the car beside them, as after the talk, facing a way with 40 m clear of walls
      const w = g.world, from = giver ?? me.player;
      const yaw = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i * Math.PI) / 4).find((a) => !w.raycast(from.x, from.y, from.x + Math.cos(a) * 40 * M, from.y + Math.sin(a) * 40 * M)) ?? 0;
      const start = { x: from.x + Math.cos(yaw) * 3 * M, y: from.y + Math.sin(yaw) * 3 * M };
      const car = ownCar(start.x, start.y, yaw);
      // no other car on that way (a parked one there would stop it, a crash at 60 set it on fire)
      const clearCars = () => {
        for (const o of g.vehicles) if (o !== car && Math.hypot(o.x - car.x, o.y - car.y) < 60 * M) o.alive = false;
      };
      clearCars();
      // fast before they are aboard: nothing yet
      car.vx = Math.cos(car.angle) * (60 / 3.6) * M;
      car.vy = Math.sin(car.angle) * (60 / 3.6) * M;
      run(120);
      out.baby.early = me.quests.active?.strikes ?? -1;
      // back to pick them up: the car stands 3 m from them, on their way to it (else where it stood first), whole
      const a = Math.atan2(car.y - from.y, car.x - from.x);
      const back = { x: from.x + Math.cos(a) * 3 * M, y: from.y + Math.sin(a) * 3 * M };
      Object.assign(car, w.isInsideBuilding(back.x, back.y) ? start : back, { angle: yaw, vx: 0, vy: 0, health: car.def.health });
      car.onFire = false;
      // they climb in
      // (a car that stopped between them since then would be in their way)
      clearCars();
      for (let i = 0; i < 900 && !car.passengers.length; i++) {
        car.vx = car.vy = 0;
        run(1);
      }
      out.baby.aboard = car.passengers.length;
      // over the limit with them aboard, along that clear way again
      Object.assign(car, start, { angle: yaw, vx: 0, vy: 0 });
      clearCars();
      for (let i = 0; i < 360 && !out.baby.warned; i++) {
        car.vx = Math.cos(car.angle) * (60 / 3.6) * M;
        car.vy = Math.sin(car.angle) * (60 / 3.6) * M;
        g.step(1 / 60);
        if (/40 км\/ч/.test(hint())) out.baby.warned = hint();
      }
      out.baby.going = !!me.quests.active;
      me.quests.fail('');
    }
    if (me.player.vehicle) me.vehicleUse.leave(true);
    return out;
  });
  check('a sleeping baby: fast before they are aboard is nothing; over 40 km/h with them a warning, not yet the end', games.baby?.limit === 40 && games.baby.early === 0 && games.baby.aboard === 1 && !!games.baby.warned && games.baby.going, JSON.stringify(games.baby));
  check('a riddle: no marker, no arrow, how warm you are; on foot at the place it is solved', games.riddle && !games.riddle.marker && !games.riddle.side && /Студено|Хладно|Топло|Горещо/.test(games.riddle.hint) && games.riddle.done, JSON.stringify(games.riddle));
  check('two pictures for the course: one facing away does not count, one facing the place does', games.photo?.missed && games.photo.shots === 2 && games.photo.done, JSON.stringify(games.photo));
  check('posters round three stops: by car they do not count, on foot in any order they do', /Слез от колата/.test(games.posters?.byCar ?? '') && games.posters.counts.join() === '1 от 3,2 от 3,done' && games.posters.done, JSON.stringify(games.posters));
  check('the lost cat: two neighbours asked, each saying their line, then found and brought back', games.cat?.talks.length === 2 && games.cat.talks.every((t) => t.dialog.includes('.say') && t.text.length > 20) && games.cat.search === 'FIND_ITEM' && games.cat.done, JSON.stringify(games.cat));
  check('a taxi to follow: it waits for a driver, then drives itself to where it was going', games.taxi?.waited && games.taxi.drove > 50 && games.taxi.left < 15 && games.taxi.next === 'GO_TO_LOCATION', JSON.stringify(games.taxi));
  check('a race: the count beside the rival, it drives off, the first at the finish wins', /^\d…$/.test(games.race?.count ?? '') && games.race.off > 20 && games.race.won, JSON.stringify(games.race));

  // ---- a quest that branches: the second answer of a talk leads to its own step and its own ending
  const fork = await game(() => {
    const g = window.__game, me = window.__me;
    if (me.quests.active) me.quests.fail('');
    const lm = g.world.findLandmark('кв. Полигона'), home = g.world.findSafeSpawn(lm.x, lm.y);
    me.player.place(home.x, home.y, 0);
    const here = { kind: 'near', of: { kind: 'landmark', name: 'кв. Полигона', snap: 'none' }, dist: 4, bearing: 90, snap: 'open' };
    me.dialog.add({
      id: 'smoke.fork', start: 'a',
      nodes: {
        a: { speaker: 'lelya_maria', text: 'Виждал ли си Ники?', choices: [{ label: 'На игрището е', tone: 'accept', effects: [{ do: 'note', fact: 'told' }] }, { label: 'Не съм', tone: 'ask', next: 'b' }] },
        b: { speaker: 'lelya_maria', text: 'Добре. Ако го видиш, да се прибира.' },
      },
    });
    me.quests.offer({
      id: 'smoke.fork', title: 'Къде е Ники?', tagline: '', giver: 'lelya_maria', reward: 100, completeText: 'Спаси ме!', failText: '',
      endings: [{ if: 'told', completeText: 'Намерих го.', reward: 50 }],
      steps: [
        { type: 'TALK_TO_NPC', tag: 'smoke_maria', dialog: 'smoke.fork', text: 'Говори с леля Мария', onStart: [{ do: 'spawnNpc', tag: 'smoke_maria', npc: 'civilian', character: 'lelya_maria', at: here }] },
        { type: 'WAIT_AT', if: 'told', at: here, radius: 30, seconds: 600, text: 'Чакай' },
        { type: 'WAIT_AT', unless: 'told', at: here, radius: 30, seconds: 1, text: 'Постой при нея' },
      ],
    });
    window.__fork = { ended: null };
    me.bus.on('QUEST_COMPLETED', (e) => e.quest === 'smoke.fork' && (window.__fork.ended = { ending: e.ending, reward: e.reward }));
    const begun = me.story.begin('smoke.fork');
    for (let i = 0; i < 30; i++) g.step(1 / 60);
    const n = g.npcs.find((o) => o.alive && o.tag === 'smoke_maria' && o.owner === me.id);
    if (n) {
      me.player.place(n.x + 1.3 * 14, n.y, Math.PI);
      me.player.lookYaw = Math.PI;
    }
    return { begun, there: !!n };
  });
  await steps(3);
  await page.keyboard.press('f');
  await until(() => window.__me.dialog.awaitingChoice);
  const asked = await game(() => window.__me.dialog.choices.map((c) => c.label));
  await page.keyboard.press('2');
  for (let i = 0; i < 10 && (await game(() => window.__me.dialog.active)); i++) {
    await page.keyboard.press('Space');
    await play(150);
  }
  const forked = await game(() => {
    const g = window.__game, me = window.__me;
    const line = me.quests.objectiveText();
    for (let i = 0; i < 240 && me.quests.active; i++) g.step(1 / 60);
    const out = { line, facts: me.quests.active?.facts ?? null, ended: window.__fork.ended, said: [me.messages.pager?.text ?? '', ...me.messages.queue.map((m) => m.text)] };
    if (me.quests.active) me.quests.fail('');
    me.dialog.remove('smoke.fork');
    return out;
  });
  check('a quest that branches: the second answer in a talk leads to that answer\'s step and its own ending', fork.begun && fork.there && asked.length === 2 && forked.line === 'Постой при нея' && forked.ended?.ending === '' && forked.ended.reward === 100 && forked.said.includes('Спаси ме!') && !forked.said.includes('Намерих го.'), JSON.stringify({ fork, asked, forked }));
  // ---- an investigation: both are asked in any order, then the one walked up to is the choice
  const probe = await game(() => {
    const g = window.__game, me = window.__me, M = 14;
    const run = (n) => { for (let i = 0; i < n; i++) g.step(1 / 60); };
    const spot = (bearing) => ({ kind: 'near', of: { kind: 'landmark', name: 'кв. Полигона', snap: 'none' }, dist: 9, bearing, snap: 'open' });
    const say = (id, speaker, text) => me.dialog.add({ id, start: 'a', nodes: { a: { speaker, text } } });
    say('smoke.bobi', 'bobi', 'Не бях аз, питай Сашо.');
    say('smoke.sasho', 'sasho', 'На диета съм.');
    say('smoke.bobi.did', 'bobi', 'Добре де, едно парче.');
    say('smoke.sasho.did', 'sasho', 'Обиждаш ме.');
    me.quests.offer({
      id: 'smoke.probe', title: 'Кой изяде баницата?', tagline: '', giver: 'baba_pena', reward: 100, completeText: 'Никой.', failText: '',
      endings: [{ if: 'right', completeText: 'Боби!' }, { if: 'wrong', completeText: 'Сашо се сърди.' }],
      steps: [
        {
          type: 'ASK_ALL', text: 'Разпитай ги', people: [{ tag: 'smoke_bobi', dialog: 'smoke.bobi' }, { tag: 'smoke_sasho', dialog: 'smoke.sasho' }],
          onStart: [{ do: 'spawnNpc', tag: 'smoke_bobi', npc: 'tracksuit', character: 'bobi', at: spot(0) }, { do: 'spawnNpc', tag: 'smoke_sasho', npc: 'tracksuit', character: 'sasho', at: spot(180) }],
        },
        { type: 'CHOOSE_ONE', text: 'Кой беше?', people: [{ tag: 'smoke_bobi', dialog: 'smoke.bobi.did', note: 'right' }, { tag: 'smoke_sasho', dialog: 'smoke.sasho.did', note: 'wrong' }] },
      ],
    });
    const out = { begun: me.story.begin('smoke.probe'), heard: [], hints: [], ended: null };
    me.bus.on('QUEST_COMPLETED', (e) => e.quest === 'smoke.probe' && (out.ended = e.ending));
    run(20);
    const talk = (tag) => {
      const n = g.npcs.find((o) => o.alive && o.tag === tag && o.owner === me.id);
      if (!n) return '';
      for (const a of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) {
        me.player.place(n.x + Math.cos(a) * 1.2 * M, n.y + Math.sin(a) * 1.2 * M, a + Math.PI);
        run(2);
        me.interaction.interact();
        if (me.dialog.active) break;
        run(1);
      }
      const id = me.dialog.tree?.id ?? '';
      for (let i = 0; i < 600 && me.dialog.active; i++) {
        if (me.dialog.awaitingChoice) me.dialog.choose(0);
        else me.dialog.advance();
        run(1);
      }
      run(3);
      return id;
    };
    // the second of them first: the order is the player's
    out.heard.push(talk('smoke_sasho'));
    out.hints.push(me.quests.active?.hint ?? '');
    out.marker = me.quests.marker()?.kind ?? '';
    out.heard.push(talk('smoke_bobi'));
    out.step = me.quests.step()?.type ?? '';
    out.heard.push(talk('smoke_bobi'));
    run(5);
    if (me.quests.active) me.quests.fail('');
    for (const id of ['smoke.bobi', 'smoke.sasho', 'smoke.bobi.did', 'smoke.sasho.did']) me.dialog.remove(id);
    return out;
  });
  check('an investigation: two people asked in the player\'s own order, then the one walked up to is the choice and ends it their way', probe.begun && probe.heard.join() === 'smoke.sasho,smoke.bobi,smoke.bobi.did' && probe.hints[0] === '1 от 2' && probe.marker === 'person' && probe.step === 'CHOOSE_ONE' && probe.ended === 'right', JSON.stringify(probe));
  // ---- things to gather: three scattered round a spot, counted, the nearest marked; then carried at a walk
  const gather = await game(() => {
    const g = window.__game, me = window.__me, M = 14;
    const run = (n) => { for (let i = 0; i < n; i++) g.step(1 / 60); };
    const here = { kind: 'near', of: { kind: 'landmark', name: 'кв. Полигона', snap: 'none' }, dist: 4, bearing: 90, snap: 'open' };
    me.quests.offer({
      id: 'smoke.gather', title: 'Писмата', tagline: '', giver: 'doncho', reward: 100, completeText: 'Всичките!', failText: '',
      endings: [{ if: 'ran', completeText: 'Три от пет.' }],
      steps: [
        { type: 'COLLECT', tag: 'smoke_letters', text: 'Събери писмата', onStart: [{ do: 'spawnPickup', tag: 'smoke_letters', pickup: 'letter', at: here, count: 3, spread: 20 }] },
        { type: 'WAIT_AT', at: here, radius: 400, seconds: 30, onFoot: true, maxKmh: 14, orElse: [{ do: 'note', fact: 'ran' }], text: 'Носи ги кротко' },
      ],
    });
    // from well outside where they are scattered: none is taken by standing on it before they are counted
    const mid = g.world.findLandmark('кв. Полигона'), off = g.world.findSafeSpawn(mid.x + 70 * M, mid.y);
    me.player.place(off.x, off.y, 0);
    const out = { begun: me.story.begin('smoke.gather'), hints: [], marked: [], ended: null };
    me.bus.on('QUEST_COMPLETED', (e) => e.quest === 'smoke.gather' && (out.ended = e.ending));
    run(5);
    const mine = () => g.pickups.filter((p) => p.active && p.tag === 'smoke_letters' && p.owner === me.id);
    out.lie = mine().length;
    out.apart = Math.min(...mine().flatMap((a) => mine().filter((b) => b !== a).map((b) => Math.hypot(a.x - b.x, a.y - b.y) / M)));
    for (let k = 0; k < 3 && mine().length; k++) {
      const m = me.quests.marker(), pk = mine().sort((a, b) => Math.hypot(a.x - me.player.x, a.y - me.player.y) - Math.hypot(b.x - me.player.x, b.y - me.player.y))[0];
      out.marked.push(!!m && Math.hypot(m.x - pk.x, m.y - pk.y) < 1);
      me.player.place(pk.x, pk.y, 0);
      run(10);
      out.hints.push(me.quests.active?.hint ?? '');
    }
    out.step = me.quests.step()?.type ?? '';
    // out on the street, looking along it: room to run
    const lm = g.world.findLandmark('кв. Полигона'), home = g.world.findSafeSpawn(lm.x, lm.y);
    const road = g.world.nav.nearestEdge(home.x, home.y, 60 * M);
    const yaw = road ? Math.atan2(road.edge.dirY, road.edge.dirX) : 0;
    me.player.place(home.x, home.y, yaw);
    me.player.lookYaw = yaw;
    return out;
  });
  // carried at a run, by the real key: the limit is broken, forgiven, and it ends the other way
  await page.keyboard.down('Shift');
  await page.keyboard.down('w');
  await until(() => window.__me.quests.active?.facts.includes('ran') || !window.__me.quests.active, 20000);
  await page.keyboard.up('w');
  await page.keyboard.up('Shift');
  const carried = await game(() => {
    const g = window.__game, me = window.__me;
    const out = { facts: me.quests.active?.facts ?? null, eased: me.quests.active?.eased ?? null };
    if (me.quests.active) me.quests.active.timer = 0.05;
    for (let i = 0; i < 30 && me.quests.active; i++) g.step(1 / 60);
    if (me.quests.active) me.quests.fail('');
    return out;
  });
  const ended = await game(() => window.__me.quests.active === null);
  check('things to gather: three scattered apart, counted as they are taken, the nearest marked', gather.begun && gather.lie === 3 && gather.apart >= 4 && gather.marked.every(Boolean) && gather.hints.slice(0, 2).join() === '1 от 3,2 от 3' && gather.step === 'WAIT_AT', JSON.stringify(gather));
  check('carried at a walk: running breaks the limit, which is forgiven and noted, and the mission goes on to its other end', carried.facts?.includes('ran') && carried.eased === true && ended, JSON.stringify({ carried, ended }));
  // ---- tag: someone runs from the player and is caught up with on foot; then someone followed is lost, which only turns the story
  const tag = await game(() => {
    const g = window.__game, me = window.__me, M = 14;
    const run = (n) => { for (let i = 0; i < n; i++) g.step(1 / 60); };
    const yard = { kind: 'near', of: { kind: 'landmark', name: 'кв. Полигона', snap: 'none' }, dist: 6, bearing: 0, snap: 'curb' };
    const far = { kind: 'near', of: { kind: 'landmark', name: 'кв. Полигона', snap: 'none' }, dist: 90, bearing: 90, snap: 'curb' };
    me.quests.offer({
      id: 'smoke.tag', title: 'Гоненица', tagline: '', giver: 'doncho', reward: 100, completeText: 'Хвана го!', failText: '',
      endings: [{ if: 'lost', completeText: 'Изпусна го.' }],
      steps: [
        { type: 'CATCH', tag: 'smoke_runner', onFoot: true, text: 'Настигни го', onStart: [{ do: 'spawnNpc', tag: 'smoke_runner', npc: 'civilian', at: yard }] },
        { type: 'SHADOW', tag: 'smoke_runner', at: far, onFoot: true, orElse: [{ do: 'note', fact: 'lost' }], text: 'Проследи го' },
      ],
    });
    const out = { begun: me.story.begin('smoke.tag'), ended: null };
    me.bus.on('QUEST_COMPLETED', (e) => e.quest === 'smoke.tag' && (out.ended = e.ending));
    run(5);
    const n = g.npcs.find((o) => o.tag === 'smoke_runner');
    const from = { x: n.x, y: n.y };
    const apart = () => Math.hypot(n.x - me.player.x, n.y - me.player.y) / M;
    // the player walks up to them: they run
    me.player.place(n.x + 4 * M, n.y, 0);
    run(180);
    out.ran = Math.round(Math.hypot(n.x - from.x, n.y - from.y) / M);
    out.away = Math.round(apart());
    out.brain = n.brain;
    out.inWall = g.world.isInsideBuilding(n.x, n.y);
    out.mark = me.quests.marker()?.kind ?? '';
    // caught up with: the step is done, and the next one sends them walking as the player is beside them
    me.player.place(n.x + 1 * M, n.y, 0);
    run(5);
    out.caught = me.quests.step()?.type ?? '';
    // followed: the player stays behind and loses them, and the story only turns
    run(60);
    out.walks = n.brain;
    out.hint = me.quests.active?.hint ?? '';
    me.player.place(n.x + 200 * M, n.y, 0);
    run(60 * 9);
    return out;
  });
  check('tag: someone runs from the player by the pavements and is caught up with on foot', tag.begun && tag.ran >= 5 && tag.away >= 8 && tag.brain === 'runaway' && !tag.inWall && tag.mark === 'person' && tag.caught === 'SHADOW', JSON.stringify(tag));
  check('someone followed sets off when the player is near; lost from sight, the story only turns and ends its other way', tag.walks === 'walker' && tag.ended === 'lost', JSON.stringify(tag));
  // ---- what was done before is remembered: a quest that asks leaves how it ended, and a later one begins knowing it
  const memory = await game(() => {
    const g = window.__game, me = window.__me;
    const run = (n) => { for (let i = 0; i < n; i++) g.step(1 / 60); };
    const here = { kind: 'landmark', name: 'кв. Полигона', snap: 'none' };
    const stay = (text, extra = {}) => ({ type: 'WAIT_AT', at: here, radius: 5000, seconds: 0.1, text, ...extra });
    const then = { id: 'smoke.then', title: 'Вчера', tagline: '', giver: 'doncho', reward: 100, completeText: 'Добре.', failText: '', remembered: true, steps: [stay('Стой', { onStart: [{ do: 'note', fact: 'kind' }] })], endings: [{ if: 'kind', completeText: 'Мило.' }] };
    const now = { id: 'smoke.now', title: 'Днес', tagline: '', giver: 'doncho', reward: 100, completeText: 'Здравей.', failText: '', recalls: { met: 'smoke.then', kind: 'smoke.then:kind', cross: 'smoke.then:' }, steps: [stay('Стой')], endings: [{ if: 'kind', completeText: 'Пак ти!' }] };
    const out = { ends: [] };
    me.bus.on('QUEST_COMPLETED', (e) => e.quest.startsWith('smoke.') && out.ends.push(`${e.quest}:${e.ending}`));
    const play = (def) => {
      me.quests.offer(def);
      const begun = me.story.begin(def.id);
      const facts = [...(me.quests.active?.facts ?? [])];
      run(60);
      me.messages.banner = null;
      me.quests.withdraw(def.id);
      return begun ? facts : null;
    };
    out.fresh = play(now);
    out.first = play(then);
    out.kept = me.flags.questMemory;
    out.after = play(now);
    delete me.flags.questMemory;
    return out;
  });
  check('what was done before is remembered: a later mission begins knowing it, and ends as for someone known', JSON.stringify(memory.fresh) === '[]' && String(memory.kept).endsWith('smoke.then:kind') && JSON.stringify(memory.after) === '["met","kind"]' && memory.ends.join() === 'smoke.now:,smoke.then:kind,smoke.now:kind', JSON.stringify(memory));
  // ---- the city's goal of the day: a point is told, and when the city makes it who gave is paid
  const cityGoal = await game(() => {
    const g = window.__game, me = window.__me;
    const st = g.city.state;
    const out = { title: st.city.title, cash: me.player.cash, reward: st.city.reward };
    st.city = { ...st.city, goal: st.count + 2 };
    delete me.flags.cityGoal;
    g.city.chipIn(me, 1);
    out.toast = me.messages.toasts.at(-1)?.text ?? '';
    out.given = g.city.given(me);
    g.city.chipIn(me, 1);
    out.reached = st.reached;
    // told once the screen is free
    me.messages.banner = null;
    for (let i = 0; i < 5; i++) g.step(1 / 60);
    out.banner = me.messages.banner?.title ?? '';
    out.paid = me.player.cash - out.cash;
    me.messages.banner = null;
    return out;
  });
  check('the city\'s goal of the day: a point is told, and when the city makes it who gave is paid', cityGoal.given === 1 && /София/.test(cityGoal.toast) && cityGoal.reached && cityGoal.banner === 'СОФИЯ УСПЯ!' && cityGoal.paid === cityGoal.reward, JSON.stringify(cityGoal));
}
