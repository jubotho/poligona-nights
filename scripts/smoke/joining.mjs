import { PATIENCE, playersOf } from './players.mjs';

/** Coming into the shared world, in a world of its own: the menu, a guest, what the form says, wrong passwords, the server starting again, a phone's keyboard. */
export async function joiningChecks(run) {
  const { check, device, watch, outDir, shut, reloaded, closing, putPaperAway } = run;
  const world = await run.openWorld('joining');
  if (!world) return check('joining: the game server is built', false, 'no dist-server/main.js (npm run check builds it)');
  const { toldPlace, goOn, stand, bannered, apart, opened, fillForm, sendForm, ask, join } = playersOf(run, world);
  // the page as a player opens it: one way in, the shared world, and Enter takes it
  {
    const ctx = await device({ viewport: { width: 960, height: 600 } });
    const p = await ctx.newPage();
    watch(p);
    await p.goto(world.url);
    await p.waitForFunction(() => window.__game && window.__renderer && window.__me.ui.buttons.length > 0, null, { timeout: PATIENCE }).catch(() => {});
    const ids = await p.evaluate(() => window.__me.ui.buttons.map((b) => b.id).join());
    await p.screenshot({ path: `${outDir}/8-menu.jpg`, type: 'jpeg', quality: 80 });
    await p.keyboard.press('Enter');
    const form = await p.waitForSelector('form [data-play]', { timeout: PATIENCE }).then(() => true, () => false);
    check('menu: a player is offered only the shared world (and the Discord and the Viber), and Enter asks who plays (▶ ИГРАЙ first)', ids === 'shared,discord,viber' && form, ids);
    await p.click('form [data-side=login]:visible').catch(() => {});
    await p.waitForSelector('form input', { timeout: PATIENCE }).catch(() => {});
    // a phone lying sideways with its keyboard up leaves a strip this high: the field and ВЛЕЗ fit
    // in it, and the field keeps its focus (losing it puts the keyboard away the moment it comes up)
    await p.focus('form input');
    await p.setViewportSize({ width: 960, height: 90 });
    const fits = await p
      .waitForFunction(() => {
        const inside = (el) => { const r = el?.getBoundingClientRect(); return !!r && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight; };
        return inside(document.querySelector('form input')) && inside(document.querySelector('form button[type=submit]'));
      }, null, { timeout: PATIENCE, polling: 100 })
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
      await p.waitForSelector('form [data-guest]', { timeout: PATIENCE }).catch(() => {});
      const label = await p.textContent('form [data-who]').catch(() => '');
      await p.click('form [data-guest]').catch(() => {});
      const name = await p
        .waitForFunction(() => window.__game.shared && window.__me.name, null, { timeout: PATIENCE, polling: 100 })
        .then((h) => h.jsonValue(), () => '');
      if (name) await putPaperAway(p);
      return { label, name };
    };
    const first = await guestIn();
    const banner = await bannered(p, 'ИГРАЕШ КАТО ГОСТ');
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

  // someone who plays while the others try the form (her password has digits in it)
  const v = await join('Вяра', null, 'zelen42');
  check('joining: НОВ ИГРАЧ with a name and a password, and you are in your car', v.ok && v.banner === 'НОВ ИГРАЧ', v.banner);
  // what the form says when something is wrong: every case its own words
  {
    const t = await opened();
    const playing = await ask(t.p, 'вяра', 'zelen42');
    const unknown = await ask(t.p, 'Никой', 'kotkata');
    const easy = await ask(t.p, 'Цеци', 'qwerty', true);
    const easyDigits = await ask(t.p, 'Цеци', 'qwerty123', true);
    const digits = await ask(t.p, 'Цеци', '20112012', true);
    const short = await ask(t.p, 'Цеци', 'kotka', true);
    const latin = await ask(t.p, 'Цеци', 'котката', true);
    const taken = await ask(t.p, 'ВЯРА', 'plovdivski', true);
    // the name is put right without typing the password again
    const kept = await t.p.inputValue('form input[name=password]').catch(() => '');
    const said = { playing, unknown, easy, easyDigits, digits, short, latin, taken, kept };
    check(
      'players: the form says plainly what is wrong: the name plays now, no such player, a password too easy (with digits too), digits alone, too short, not Latin, the name taken (the password typed stays)',
      /„вяра“ вече играе/i.test(playing) && /Няма играч „Никой“/.test(unknown) && /познава лесно/.test(easy) && /познава лесно/.test(easyDigits) && /добави и букви/.test(digits) && /от 6 до 12/.test(short) && /латински/.test(latin) && /„ВЯРА“ е заето/.test(taken) && kept === 'plovdivski',
      JSON.stringify(said),
    );
    await shut(t.ctx);
  }
  await shut(v.ctx);
  // a wrong password slows down where it came from, never the name (`PLAYERS.slow`)
  {
    const t = await opened();
    const wrong = await ask(t.p, 'вяра', 'zelen43');
    // The form is made ready before the last wrong ones, and those go straight over the line, each after the wait
    // of the one before: three wrong in all, so that the wait the form is to tell of is four seconds, not one that
    // is over before a busy page has sent it. The one after them is not even checked (the name is not shut).
    await fillForm(t.p, 'вяра', 'zelen42');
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
      for (let wrong = 1; out.length < 12; ) {
        const m = await once({ t: 'join', name: 'Вяра', password: `kotkaty${out.length}`, touch: false });
        out.push(m);
        if (m.reason === 'password') wrong++;
        else if (wrong >= 3) break;
        else await new Promise((r) => setTimeout(r, (m.wait ?? 1) * 1000 + 100));
      }
      return out;
    });
    let slowed = '';
    const right = await (async () => {
      let said = await sendForm(t.p);
      for (let i = 0; i < 4 && /Много грешни пароли/.test(said); i++) {
        slowed = said;
        await t.p.waitForTimeout((Number(said.match(/(\d+) с/)?.[1] ?? 1) + 0.3) * 1000);
        said = await ask(t.p, 'вяра', 'zelen42');
      }
      return said;
    })();
    check(
      'players: wrong passwords slow down the machine they come from, a little more each time, and the form says how long; the name is never shut',
      /Грешна парола за „вяра“/.test(wrong) && raw.some((r) => r.reason === 'slow' && r.wait >= 1) && /Много грешни пароли оттук\. Опитай пак след \d+ с/.test(slowed) && right === 'in',
      JSON.stringify({ wrong, raw, slowed, right }),
    );
    const here = await toldPlace(t.p);
    // she drives on a little, then the server stops (as a deploy stops it) and starts again: it wrote where she was as it stopped
    await goOn(t.p, 5);
    await stand(t.p);
    await t.p.waitForTimeout(500);
    const moved = await toldPlace(t.p);
    // her line goes with the server: what this page says meanwhile is no error of the game
    closing.add(t.p);
    await t.p.evaluate(() => (window.__before = true));
    const stopped = await world.restart();
    // the page that lost its line loads again by itself once the server answers, and goes straight back in under her name
    const again = await t.p
      .waitForFunction(() => !window.__before && window.__client && window.__me?.name === 'Вяра' && !document.querySelector('form'), null, { timeout: 2 * PATIENCE, polling: 200 })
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

  // a phone lying sideways: the name is typed on the game's own keyboard (the phone's would cover the page)
  {
    const ctx = await device({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const p = await ctx.newPage();
    watch(p);
    await p.goto(`${world.url}&touch=1`);
    await p.waitForFunction(() => window.__game && window.__renderer && window.__me.ui.buttons.length > 0, null, { timeout: 60000 }).catch(() => {});
    await p.evaluate(() => localStorage.removeItem('poligona-nights-name'));
    const play = await p.evaluate(() => {
      const b = window.__me.ui.buttons.find((b) => b.id === 'shared');
      return b && { x: b.rect.x + b.rect.w / 2, y: b.rect.y + b.rect.h / 2 };
    });
    if (play) await p.touchscreen.tap(play.x, play.y);
    await p.waitForSelector('form [data-side=make]:visible', { timeout: PATIENCE }).catch(() => {});
    await p.tap('form [data-side=make]:visible').catch(() => {});
    const form = await p.waitForSelector('form [data-key]', { timeout: PATIENCE }).then(() => true, () => false);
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
      .waitForFunction(() => window.__game.shared && window.__me.name === 'Ди 7', null, { timeout: PATIENCE, polling: 100 })
      .then(() => true, () => false);
    if (joined) await putPaperAway(p);
    check('phone: СЪЗДАЙ takes a new player into the shared world under that name', joined);
    // the players page by touch: ❚❚, ИГРАЧИТЕ, their own row opens their profile, НАЗАД back to the list, НАЗАД to the pause screen
    const tapOn = async (id) => {
      const r = await p.evaluate((id) => (window.__me.ui.buttons.find((b) => b.id === id) ?? window.__me.ui.touch?.buttons.find((b) => b.def.id === id))?.rect, id);
      if (r) await p.touchscreen.tap(r.x + r.w / 2, r.y + r.h / 2);
      return !!r;
    };
    const waitOn = (fn, arg = null) => p.waitForFunction(fn, arg, { timeout: PATIENCE, polling: 50 }).catch(() => {});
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
