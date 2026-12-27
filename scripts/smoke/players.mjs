/** How long (ms) a wait for something to come may take: a limit for what never comes. The server's world runs on by the clock, so a page on a busy machine is late, never wrong. */
export const PATIENCE = 45000;

/** What the scenarios of a shared world do as its players: come in by the menu's form, drive, press until it is done. `world` is the one they play in (`run.openWorld`). */
export function playersOf({ device, watch, putPaperAway }, world) {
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
      }, was, { timeout: PATIENCE, polling: 100 })
      .catch(() => {});
    return p.evaluate(placeOf);
  };
  /** A key until it is done: pressed again only once the press before had time to reach the server and its answer to come back. */
  const pressUntil = async (p, key, done, tries = 8) => {
    for (let i = 0; i < tries; i++) {
      if (await p.evaluate(done)) return true;
      await p.keyboard.press(key);
      if (await p.waitForFunction(done, null, { timeout: 3000, polling: 50 }).then(() => true, () => false)) return true;
    }
    return false;
  };
  /** A button of the page's own screens (`ui.buttons`) until what it does is done. */
  const clickUntil = async (p, id, done, tries = 8) => {
    for (let i = 0; i < tries; i++) {
      if (await p.evaluate(done)) return true;
      const r = await p.waitForFunction((id) => window.__me.ui.buttons.find((b) => b.id === id)?.rect, id, { timeout: PATIENCE, polling: 50 }).then((h) => h.jsonValue(), () => null);
      if (!r) return false;
      await p.mouse.click(r.x + r.w / 2, r.y + r.h / 2);
      if (await p.waitForFunction(done, null, { timeout: 3000, polling: 50 }).then(() => true, () => false)) return true;
    }
    return false;
  };
  /**
   * This page's player goes on (at the wheel, or on foot) until they are `metres` from where
   * they were, whichever way is open: held up by a wall or a car they try another. How far they got.
   */
  const goOn = (p, metres, back = false) => p.evaluate(async ({ metres, back, ms }) => {
    const me = window.__me, inp = me.input, M = 14;
    const body = () => me.player.vehicle ?? me.player;
    const from = { x: body().x, y: body().y };
    const far = (q) => Math.hypot(body().x - q.x, body().y - q.y) / M;
    let tries = 0, last = { ...from }, at = performance.now();
    for (const end = at + ms; performance.now() < end && far(from) < metres; ) {
      await new Promise((r) => requestAnimationFrame(r));
      const now = performance.now();
      if (now - at > 1500) {
        if (far(last) < 0.7) {
          tries++;
          back = !back;
          if (!me.player.vehicle) me.player.lookYaw += 1.9;
        }
        last = { x: body().x, y: body().y };
        at = now;
      }
      const wheel = !!me.player.vehicle;
      inp.hold('down', wheel && back);
      inp.hold('up', !wheel || !back);
      // twice held up both ways: with the wheel turned, one way and then the other
      inp.hold('left', wheel && tries > 1 && back === tries % 4 < 2);
      inp.hold('right', wheel && tries > 1 && back !== tries % 4 < 2);
    }
    for (const k of ['up', 'down', 'left', 'right']) inp.hold(k, false);
    return far(from);
  }, { metres, back, ms: PATIENCE });
  /** The handbrake until their car stands. */
  const stand = async (p) => {
    await p.keyboard.down(' ');
    await p.waitForFunction(() => Math.abs(window.__me.player.vehicle?.speed ?? 0) < 0.3 * 14, null, { timeout: PATIENCE, polling: 50 }).catch(() => {});
    await p.keyboard.up(' ');
  };
  /** Whether a banner with this title was shown on the page (waits for it). */
  const bannered = (p, title) => p.waitForFunction((t) => window.__smokeBanners.some((b) => b.title === t), title, { timeout: PATIENCE, polling: 100 }).then(() => title, () => p.evaluate(() => window.__smokeBanners.map((b) => b.title).join(', ')));
  const apart = (p, q) => (p && q ? Math.hypot(p.x - q.x, p.y - q.y) / 14 : Infinity);
  /** A browser of its own (another device) on the menu, its name form open. */
  const opened = async (before, arg) => {
    const ctx = await device({ viewport: { width: 960, height: 600 } });
    if (before) await ctx.addInitScript(before, arg);
    // every banner this page shows, as the server tells it: one lasts seconds, and a busy page may be looked at after them
    await ctx.addInitScript(() => {
      window.__smokeBanners = [];
      setInterval(() => {
        const m = window.__me?.messages.banner;
        if (m && !window.__smokeBanners.some((x) => x.title === m.title && x.subtitle === m.subtitle)) window.__smokeBanners.push({ title: m.title, subtitle: m.subtitle, detail: m.detail });
      }, 100);
    });
    const p = await ctx.newPage();
    watch(p);
    await p.goto(world.url);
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
    await p.waitForSelector('form[data-stage]:not([data-busy])', { timeout: PATIENCE }).catch(() => {});
    // on that side already (a refusal leaves the form open), or by its button
    if ((await p.getAttribute('form[data-stage]', 'data-stage', { timeout: 1000 }).catch(() => '')) !== side) await p.click(`form [data-side=${side}]:visible`, { timeout: PATIENCE }).catch(() => {});
    await p.waitForSelector('form input[name=password]', { timeout: PATIENCE }).catch(() => {});
    await p.fill('form input[name=name]', name, { timeout: PATIENCE }).catch(() => {});
    await p.fill('form input[name=password]', password, { timeout: PATIENCE }).catch(() => {});
  };
  const sendForm = async (p) => {
    // still on who plays: Enter there is ▶ ИГРАЙ, in as a guest
    if ((await p.getAttribute('form[data-stage]', 'data-stage', { timeout: PATIENCE }).catch(() => '')) === 'pick') return 'the form did not open';
    await p.keyboard.press('Enter');
    const said = await p
      .waitForFunction(() => {
        if (window.__game.shared) return 'in';
        const note = document.querySelector('form [data-note]');
        return note?.dataset.wrong === 'true' ? note.textContent : null;
      }, null, { timeout: PATIENCE, polling: 100 })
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
    await p.waitForFunction(() => window.__game.shared && window.__me.state === 'playing' && !!window.__me.player.vehicle, null, { timeout: PATIENCE, polling: 100 }).catch(() => {});
    const banner = await bannered(p, 'НОВ ИГРАЧ');
    return { ctx, p, banner, ok: ok && (await p.evaluate(() => window.__game.shared && !!window.__me.player.vehicle)) };
  };
  return { placeOf, toldPlace, pressUntil, clickUntil, goOn, stand, bannered, apart, opened, fillForm, sendForm, ask, askIn, join };
}
