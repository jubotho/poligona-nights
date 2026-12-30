export async function story(ctx) {
  const { game, steps, page, until, drawn, play, check, shot } = ctx;
  // ---- phone booth → dialog → mission
  await game(() => { const g = window.__game, me = window.__me, ph = g.booths.find((p) => me.interaction.rings.has(p.id)); me.player.place(ph.x + 10, ph.y, 0); });
  await steps(3);
  await page.keyboard.press('f');
  await until(() => window.__me.dialog.active);
  check('the booth\'s phone opens a dialog', await game(() => window.__me.dialog.active));
  await shot('3-dialog');
  for (let i = 0; i < 40 && (await game(() => window.__me.dialog.active)); i++) {
    await page.keyboard.press('Space');
    await play(150);
    await page.keyboard.press('1');
    await play(150);
  }
  const quest = await game(() => ({ id: window.__me.quests.active?.def.id ?? '', gps: window.__me.gps.target()?.label ?? '' }));
  check('mission starts', quest.id !== '', quest.id);
  check('GPS points at the objective', quest.gps === 'ЦЕЛ');

  // ---- the projection: screen ↔ world
  await game(() => { window.__me.player.lookPitch = -0.2; });
  await play(300);
  const aim = await game(() => {
    const g = window.__game, me = window.__me, p = me.player;
    // a spot 10 m ahead, where the hero looks
    const tx = p.x + Math.cos(p.lookYaw) * 140, ty = p.y + Math.sin(p.lookYaw) * 140;
    const s = me.camera.worldToScreen(tx, ty);
    const w = me.camera.screenToWorld(s.x, s.y);
    return Math.hypot(w.x - tx, w.y - ty) / 14;
  });
  check('screen ↔ world round trip', aim < 0.2, `${aim.toFixed(3)} m`);

  // ---- a trip to hospital fails the mission, then you come round
  const death = await game(() => {
    const g = window.__game, me = window.__me;
    me.player.invuln = 0;
    me.life.damage(999, 'smoke');
    const down = me.life.downKind;
    const banner = me.messages.banner?.title ?? '';
    for (let i = 0; i < 300; i++) g.step(1 / 60);
    const out = me.messages.banner;
    return { down, after: me.life.downKind, hp: me.player.health, quest: me.quests.active?.def.id ?? '', banner, out: out ? [out.title, out.subtitle, out.detail] : [] };
  });
  check('hospital → back on the street', death.down === 'dead' && death.after === '' && death.hp > 0);
  check('hospital fails the mission', death.quest === '' && death.banner === 'МИСИЯТА СЕ ПРОВАЛИ');
  check('out of hospital: told out of where, what had happened and the bill', death.out[0] === 'ИЗПИСАХА ТЕ' && /^от ./.test(death.out[1] ?? '') && /сметката е \$\d+|застраховката плати/.test(death.out[2] ?? ''), JSON.stringify(death.out));

  // ---- the taxi job on the real map: steal the cab, pick Doncho up at Gabco, then park at
  // the hotel and get out (F): Doncho climbs out with you and that is the drop-off
  const back = await game(() => ({ x: window.__me.player.x, y: window.__me.player.y }));
  const cabRun = await game(() => {
    const g = window.__game, me = window.__me, qs = me.quests;
    const run = (n) => { for (let i = 0; i < n; i++) g.step(1 / 60); };
    const park = (x, y, angle) => Object.assign(me.player.vehicle, { x, y, px: x, py: y, angle, pangle: angle, vx: 0, vy: 0, speed: 0 });
    qs.completed.add('tsarigradsko_boost');
    if (!qs.start('yellow_cab_hustle')) return { stage: 'start' };
    run(5);
    const cab = g.vehicles.find((v) => v.tag === 'cab_spare');
    me.player.place(cab.x + 3 * 14, cab.y, 0);
    me.vehicleUse.enter(cab);
    run(30);
    if (qs.active?.index !== 1) return { stage: 'steal' };
    const gabco = g.world.resolveAnchor(qs.active.def.steps[1].at);
    park(gabco.x, gabco.y, gabco.angle);
    for (let i = 0; i < 1200 && !me.player.vehicle.passengers.length; i++) run(1);
    if (qs.active?.index !== 2 || !me.player.vehicle.passengers.length) return { stage: 'pick up' };
    const drop = g.world.resolveAnchor(qs.active.def.steps[3].at);
    park(drop.x, drop.y, drop.angle);
    run(3);
    return { stage: 'parked', drop: drop.label };
  });
  check('taxi job: cab stolen, Doncho on board, parked at the drop-off', cabRun.stage === 'parked', JSON.stringify(cabRun));
  await page.keyboard.press('f');
  await until(() => !window.__me.player.vehicle);
  const dropOff = await game(() => {
    const g = window.__game, me = window.__me;
    me.quests.active.timer = 0.05; // the gang cars' 40 s chase, skipped
    for (let i = 0; i < 10; i++) g.step(1 / 60);
    return { done: me.quests.completed.has('yellow_cab_hustle'), banner: me.messages.banner?.title ?? '', quest: me.quests.active?.def.id ?? '' };
  });
  check('taxi job: getting out at the hotel drops Doncho off', dropOff.done && dropOff.banner === 'МИСИЯТА Е ИЗПЪЛНЕНА', JSON.stringify(dropOff));
  // back where the hospital left you, nobody after you (the stolen cab put the police on you)
  await game((p) => { window.__me.wanted.clear(); window.__me.player.place(p.x, p.y, 0); }, back);

  // ---- into Пламен's shop through its real door, buy a medkit, back out to the street
  await game(() => {
    const g = window.__game, me = window.__me, r = g.rooms.list[0];
    me.player.place(r.outside.x, r.outside.y, r.outside.angle + Math.PI);
    me.player.health = 30;
    me.player.cash = Math.max(me.player.cash, 1000);
  });
  await steps(3);
  await page.keyboard.press('f');
  await until(() => window.__me.player.indoor !== '');
  const inShop = await game(() => ({ room: window.__me.player.indoor, seller: window.__game.npcs.some((n) => n.alive && n.indoor && n.talk) }));
  check('a door leads into the shop, the seller behind the counter', inShop.room !== '' && inShop.seller, JSON.stringify(inShop));
  await game(() => {
    const g = window.__game, me = window.__me, s = g.npcs.find((n) => n.alive && n.indoor && n.talk);
    // up to the counter, in front of the seller
    me.player.place(s.x + (me.indoors.here.ix * -1.6 * 14), s.y + (me.indoors.here.iy * -1.6 * 14), s.angle + Math.PI);
  });
  await steps(3);
  await page.keyboard.press('f');
  await until(() => window.__me.dialog.active);
  await shot('3b-shop');
  const cash0 = await game(() => window.__me.player.cash);
  // an achievement earned meanwhile (a street, a neighbourhood, a first blaster) pays its own cash: what they all paid so far
  const prizes = () => game(() => (window.__me.stats.seen.achievement ?? []).reduce((sum, id) => sum + (window.__game.achievements.get(id)?.cash ?? 0), 0));
  const prizes0 = await prizes();
  // each key waits for the game to take it (headless frames can be slow)
  const ready = () => until(() => window.__me.dialog.awaitingChoice);
  // a click on the answer of that number (0 first), where it is drawn
  const clickChoice = async (n) => {
    await until((n) => window.__me.dialog.awaitingChoice && !!window.__me.ui.choiceRects[n], 10000, n);
    const r = await game((n) => window.__me.ui.choiceRects[n], n);
    if (!r) throw new Error(`no answer ${n} on the screen`);
    await page.mouse.click(r.x + r.w / 2, r.y + r.h / 2);
  };
  // talks on (Space) until the answer whose label starts with `label` is offered, then clicks it on the shelf
  const pick = async (label) => {
    const find = () => game((label) => (window.__me.dialog.awaitingChoice ? window.__me.dialog.choices.findIndex((c) => c.label.startsWith(label)) + 1 : 0), label);
    let n = await find();
    for (let i = 0; i < 12 && n < 1; i++) {
      await page.keyboard.press('Space');
      await play(150);
      n = await find();
    }
    if (n < 1) throw new Error(`no answer «${label}»`);
    await clickChoice(n - 1);
  };
  await ready();
  await pick('Животи');
  await until(() => window.__me.dialog.nodeId === 'g_lives');
  await pick('Аптечка');
  await until(() => window.__me.player.health === 100);
  const bought = await game(() => ({ hp: window.__me.player.health, cash: window.__me.player.cash }));
  bought.paid = (await prizes()) - prizes0;
  check('the seller sells a medkit: money for health', bought.hp === 100 && bought.cash === cash0 - 100 + bought.paid, JSON.stringify({ cash0, ...bought }));
  // a sports car: back to the counters, the sports cars, the cheapest one
  await game(() => { window.__me.player.cash = 20000; });
  await pick('Спортни коли');
  await until(() => window.__me.dialog.nodeId === 'g_sport');
  const sports = await game(() => window.__me.dialog.choices.filter((c) => c.price).map((c) => c.label));
  await pick(sports[0]);
  await until(() => window.__me.player.cash < 20000);
  const sold = await game(() => ({ cash: window.__me.player.cash, cars: window.__game.vehicles.filter((v) => v.alive).map((v) => v.def.name) }));
  check('the seller sells a sports car, parked outside', sports.length >= 5 && sold.cars.includes(sports[0]), JSON.stringify({ sports: sports.length, first: sports[0], cash: sold.cash }));
  // a frost blaster is sold once: asked for again, the seller says they have it and the money stays
  const toBlasters = async () => {
    await pick('Ледени бластери');
    await until(() => window.__me.dialog.nodeId === 'g_frost');
  };
  await toBlasters();
  // (one they have not got yet: the steps before this one may have given them some)
  const blaster = await game(() => { const me = window.__me; return me.dialog.choices.find((c) => c.item && !me.inventory.has(c.item))?.label ?? ''; });
  const had = await game(() => window.__me.arsenal.owned.length);
  await pick(blaster);
  await until((n) => window.__me.arsenal.owned.length > n, 10000, had);
  const once = await game(() => ({ cash: window.__me.player.cash, owned: window.__me.arsenal.owned.join(), held: window.__me.arsenal.held }));
  once.prizes = await prizes();
  await toBlasters();
  await pick(blaster);
  await until(() => window.__me.dialog.nodeId === 'owned_frost');
  const twice = await game(() => ({ node: window.__me.dialog.nodeId, cash: window.__me.player.cash, owned: window.__me.arsenal.owned.join() }));
  twice.prizes = await prizes();
  check(
    'a frost blaster is sold once: asked for again, the seller says they have it and the money stays',
    !!blaster && once.owned.split(',').length === had + 1 && once.owned.endsWith(`,${once.held}`) && twice.node === 'owned_frost' && twice.cash - once.cash === twice.prizes - once.prizes && twice.owned === once.owned,
    JSON.stringify({ blaster, had, once, twice }),
  );
  // F closes the shelf as it opened it
  await page.keyboard.press('f');
  await until(() => !window.__me.dialog.active);
  await game(() => { const g = window.__game, me = window.__me, r = me.indoors.here; me.player.place(r.inside.x, r.inside.y, r.inside.angle + Math.PI); });
  await steps(3);
  await page.keyboard.press('f');
  await until(() => window.__me.player.indoor === '');
  check('back out on the street', (await game(() => window.__me.player.indoor)) === '' && !(await game(() => window.__me.dialog.active)));

  // ---- the inventory: I opens it over the game, what was bought is in it, a card takes the snowballs in hand, I goes back to play
  await page.keyboard.press('i');
  await until(() => window.__me.page.open === 'inventory' && window.__me.ui.buttons.some((b) => b.id === 'item:snowball'));
  await shot('3c-inventory');
  const bag = await game(() => {
    const me = window.__me;
    return {
      state: me.state, tabs: me.ui.buttons.filter((b) => b.id.startsWith('bag_tab_')).length, held: me.arsenal.held,
      card: me.ui.buttons.find((b) => b.id === 'item:snowball')?.rect, cars: me.garage.snapshot().length,
    };
  });
  if (bag.card) await page.mouse.click(bag.card.x + bag.card.w / 2, bag.card.y + bag.card.h / 2);
  await until(() => window.__me.arsenal.held === 'snowball');
  const inHand = await game(() => window.__me.arsenal.held);
  await page.keyboard.press('i');
  await until(() => window.__me.state === 'playing');
  // and play goes on: the mouse is taken back once, or the browser would drop it and the game pause again
  await play(700);
  check(
    'the inventory: I opens it, the blaster and the car bought are in it, a card takes the snowballs in hand, I goes back to play and play goes on',
    bag.state === 'paused' && bag.tabs === 5 && bag.held !== 'snowball' && !!bag.card && bag.cars >= 1 && inHand === 'snowball' && (await game(() => window.__me.state)) === 'playing',
    JSON.stringify({ ...bag, inHand }),
  );
  // ---- clothes: the jacket got is drawn on the hero, its card takes it off again
  await game(() => { const me = window.__me; me.inventory.add('jacket'); me.wardrobe.putOn('jacket'); });
  const layers = () => { let n = 0; window.__renderer.scene.actors.real.group.traverseVisible((o) => { if (o.isSkinnedMesh && o.geometry.getAttribute('lay')) n++; }); return n; };
  await drawn(layers, 60000);
  const dressed = await game(layers);
  await shot('3d-jacket');
  await page.keyboard.press('i');
  await until(() => window.__me.page.open === 'inventory');
  const wardrobe = await game(() => { const b = window.__me.ui.buttons.find((b) => b.id === 'bag_tab_1')?.rect; return b && [b.x + b.w / 2, b.y + b.h / 2]; });
  if (wardrobe) await page.mouse.click(...wardrobe);
  await until(() => window.__me.ui.buttons.some((b) => b.id === 'item:jacket'));
  const jacket = await game(() => { const b = window.__me.ui.buttons.find((b) => b.id === 'item:jacket')?.rect; return b && [b.x + b.w / 2, b.y + b.h / 2]; });
  // its picture first: the next colour
  const picture = await game(() => { const b = window.__me.ui.buttons.find((b) => b.id === 'colour:jacket')?.rect; return b && [b.x + b.w / 2, b.y + b.h / 2]; });
  if (picture) await page.mouse.click(...picture);
  await until(() => window.__me.wardrobe.on.some((w) => w.color));
  const colour = await game(() => window.__me.wardrobe.on[0]?.color ?? '');
  if (jacket) await page.mouse.click(...jacket);
  await until(() => !window.__me.wardrobe.has('jacket'));
  await page.keyboard.press('i');
  await until(() => window.__me.state === 'playing');
  await play(700);
  await drawn(`!(${layers})()`);
  const off = await game(() => ({ on: window.__me.wardrobe.on.length, mine: window.__me.inventory.has('jacket') }));
  check('clothes: a jacket got is drawn on the hero, its picture in the inventory changes its colour, its card takes it off, and it stays theirs', dressed === 1 && !!colour && off.on === 0 && off.mine && (await game(layers)) === 0, JSON.stringify({ dressed, colour, ...off }));
  // the steps after this one start with snowballs alone
  await game(() => { const me = window.__me; for (const id of me.arsenal.owned.slice(1)) me.inventory.take(id); delete me.flags.gear; delete me.flags.gearOff; delete me.flags.gearColors; });

  // ---- a burger restaurant on Цариградско: in, a cone at the till, out again
  await game(() => {
    const g = window.__game, me = window.__me, r = g.rooms.room('shose_south');
    me.player.place(r.outside.x, r.outside.y, r.outside.angle + Math.PI);
    me.player.health = 50;
  });
  await steps(3);
  await page.keyboard.press('f');
  await until(() => window.__me.player.indoor === 'shose_south');
  const inDiner = await game(() => ({ people: window.__game.npcs.filter((n) => n.alive && n.indoor === 'shose_south').length }));
  check('a burger restaurant: in through its door, its crew and guests inside', inDiner.people >= 5, JSON.stringify(inDiner));
  await game(() => {
    const g = window.__game, me = window.__me, r = me.indoors.here, s = g.npcs.find((n) => n.alive && n.indoor === me.player.indoor && n.talk);
    me.player.place(s.x - r.ix * 1.6 * 14, s.y - r.iy * 1.6 * 14, s.angle + Math.PI);
  });
  await steps(3);
  await page.keyboard.press('f');
  await until(() => window.__me.dialog.active);
  await shot('3c-diner');
  const cash1 = await game(() => window.__me.player.cash);
  const prizes1 = await prizes();
  await clickChoice(await game(() => window.__me.dialog.choices.findIndex((c) => c.next === 'got_cone')));
  await until(() => window.__me.player.health > 50);
  const ate = await game(() => ({ hp: window.__me.player.health, cash: window.__me.player.cash }));
  check('orders at the till: a cone for $2, a little health', ate.hp > 50 && ate.cash === cash1 - 2 + ((await prizes()) - prizes1), JSON.stringify({ cash1, ...ate }));
  await page.keyboard.press('f');
  await until(() => !window.__me.dialog.active);
  await game(() => { const g = window.__game, me = window.__me, r = me.indoors.here; me.player.place(r.inside.x, r.inside.y, r.inside.angle + Math.PI); });
  await steps(3);
  await page.keyboard.press('f');
  await until(() => window.__me.player.indoor === '');
  check('out of the restaurant onto Цариградско', (await game(() => window.__me.player.indoor)) === '');

  // ---- home: in by its door, the safe opens with F, everything goes in with a press and a thousand comes back with another
  const pocket = await game(() => {
    const g = window.__game, me = window.__me, r = g.rooms.list.find((o) => o.def.own);
    me.player.place(r.outside.x, r.outside.y, r.outside.angle + Math.PI);
    const was = me.player.cash;
    // more than the money that comes by itself tops up to: the sums stay as put
    me.player.cash = 6000;
    return was;
  });
  await steps(3);
  await page.keyboard.press('f');
  await until(() => !!window.__me.indoors.here?.def.own);
  await game(() => {
    const me = window.__me, r = me.indoors.here, safe = r.uses[0], lz = safe.z - safe.d / 2 - 0.6;
    me.player.place(r.x + (r.rx * safe.x + r.ix * lz) * 14, r.y + (r.ry * safe.x + r.iy * lz) * 14, r.inside.angle);
  });
  await steps(3);
  await page.keyboard.press('f');
  await until(() => window.__me.dialog.active && !!window.__me.dialog.node?.card);
  await page.keyboard.press('1');
  await until(() => window.__me.home.safe === 6000);
  await shot('3c-safe');
  await clickChoice(await game(() => window.__me.dialog.choices.findIndex((c) => c.effects?.[0]?.do === 'safeTake' && c.effects[0].amount === 1000)));
  await until(() => window.__me.player.cash === 1000);
  const atHome = await game(() => { const me = window.__me; return { cash: me.player.cash, safe: me.home.safe, place: me.player.indoor, room: me.indoors.here?.def.id, open: me.dialog.active }; });
  check('home: a flat of their own behind its door, the safe takes the money in and gives some back', atHome.safe === 5000 && atHome.cash === 1000 && atHome.open && atHome.place !== atHome.room, JSON.stringify(atHome));
  await game((pocket) => {
    const me = window.__me;
    me.dialog.end();
    me.indoors.exit();
    // as it was before the visit
    me.home.take(me.home.safe);
    me.player.cash = pocket;
  }, pocket);
  await steps(3);

  // ---- the line: a second booth of their own, F at it, the district's booth picked on the map over the card, and
  // five seconds and $200 later they stand there
  const line0 = await game(() => {
    const g = window.__game, me = window.__me, home = g.booths[0];
    const a = g.world.resolveAnchor({ kind: 'rel', u: 0.75, v: 0.3, snap: 'curb' });
    g.booths.push({ id: 'smoke_far', name: 'Далече', x: a.x, y: a.y, angle: a.angle, label: '' });
    g.story.push({ id: 'smoke_far_job', title: 'far', tagline: '', giver: g.story[0].giver, booth: 'smoke_far', requires: [], reward: 0, offer: g.story[0].offer, steps: [{ type: 'SURVIVE_TIMER', seconds: 600, text: 'wait' }], completeText: '', failText: '' });
    me.quests.completed.add('smoke_far_job');
    me.wanted.clear();
    const was = me.player.cash;
    me.player.cash = 1000;
    me.player.place(a.x + Math.cos(a.angle) * 18, a.y + Math.sin(a.angle) * 18, a.angle + Math.PI);
    return { was, owns: me.quests.owns(home.id), story: me.quests.active && !me.quests.active.def.yields ? me.quests.active.def.id : '' };
  });
  await steps(3);
  await page.keyboard.press('f');
  await until(() => window.__me.line.open && window.__me.ui.choiceMarks.length > 0);
  await shot('3d-line');
  const mark = await game(() => window.__me.ui.choiceMarks[0].rect);
  await page.mouse.click(mark.x + mark.w / 2, mark.y + mark.h / 2);
  await until(() => !!window.__me.line.jump && window.__me.interaction.prompt.startsWith('Затвори'));
  // (coming out in a part of town not seen before pays its own prize: counted apart, as at the shop)
  const linePrizes = await prizes();
  const dialling = await game(() => ({ prompt: window.__me.interaction.prompt, cash: window.__me.player.cash, look: !!window.__me.line.look }));
  // (half way: the screen is the flight over the streets)
  await until(() => (window.__me.line.look?.t ?? 9) > 4 || !window.__me.line.jump, 20000);
  await shot('3e-line-flight');
  await until(() => !window.__me.line.jump, 20000);
  const line = await game((line0) => {
    const g = window.__game, me = window.__me, home = g.booths[0], p = me.player;
    const out = { there: Math.hypot(p.x - home.x, p.y - home.y) / 14, cash: p.cash, banner: me.messages.banner?.title ?? '' };
    // as it was before the trip
    g.booths.pop();
    g.story.pop();
    me.quests.completed.delete('smoke_far_job');
    p.cash = line0.was;
    return out;
  }, line0);
  const fare = dialling.cash + ((await prizes()) - linePrizes) - line.cash;
  check('the line: from a booth of their own to another, picked on the map, in five seconds for $200', line0.owns && line.there < 4 && fare > 150 && fare <= 200 && line.banner === 'ЛИНИЯТА' && dialling.look, JSON.stringify({ line0, dialling, line, fare }));
  await steps(3);

  // ---- a supermarket of a chain: a banana from the till into the bag, eaten outside with X, its peel thrown behind
  await game(() => {
    const g = window.__game, me = window.__me, r = g.rooms.list.find((o) => o.def.chain);
    me.player.place(r.outside.x, r.outside.y, r.outside.angle + Math.PI);
    me.player.cash = Math.max(me.player.cash, 100);
  });
  await steps(3);
  await page.keyboard.press('f');
  await until(() => !!window.__me.indoors.here?.def.chain);
  await game(() => {
    const g = window.__game, me = window.__me, r = me.indoors.here, s = g.npcs.find((n) => n.alive && n.indoor === me.player.indoor && n.talk);
    me.player.place(s.x - r.ix * 1.6 * 14, s.y - r.iy * 1.6 * 14, s.angle + Math.PI);
  });
  await steps(3);
  await shot('3d-supermarket');
  await page.keyboard.press('f');
  await until(() => window.__me.dialog.active);
  // three of them, a press each: the shop adds a food of its own (`MARKET.gift`)
  for (let n = 1; n <= 3; n++) {
    await page.keyboard.press('1');
    await until((n) => window.__me.inventory.count('banana') >= n, 5000, n);
  }
  await shot('3d-shelf');
  const inBag = await game(() => window.__me.inventory.count('banana'));
  const foods = await game(() => window.__me.inventory.of('food').reduce((n, i) => n + window.__me.inventory.count(i.id), 0));
  await game(() => {
    const me = window.__me;
    me.dialog.end();
    me.indoors.exit();
    // the gift would be the next bite: only the bananas stay
    for (const i of me.inventory.of('food')) if (i.id !== 'banana') me.inventory.take(i.id, me.inventory.count(i.id));
  });
  await steps(3);
  await page.keyboard.press('x');
  await until(() => window.__me.eating.active.length > 0);
  await shot('3e-ate');
  const fed = await game(() => { const me = window.__me; return { active: me.eating.active.map((a) => a.id).join(), told: me.eating.told, jump: me.player.boost.jump, peels: me.inventory.count('peel') }; });
  // a moment between two bites (`EATING.pause`)
  await steps(40);
  await page.keyboard.press('x');
  await until(() => window.__game.ice.list.some((p) => p.peel));
  check(
    'a supermarket: three bananas are three presses at the till and bring a gift, X eats it outside and jumps higher, X again throws the peel behind',
    inBag >= 3 && foods === 4 && fed.active === 'banana' && fed.told === 'banana' && fed.jump === 4 && fed.peels >= 1 && (await game(() => window.__game.ice.list.some((p) => p.peel))),
    JSON.stringify({ inBag, foods, ...fed }),
  );
  // what comes after starts with nothing eaten
  await game(() => { window.__me.eating.reset(); window.__game.ice.list.length = 0; });
}
