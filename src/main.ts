import { TEXT } from './data/text';
import { Game } from './Game';
import type { Slot } from './game/Slot';
import { AudioSynth } from './core/AudioSynth';
import { InputManager } from './core/InputManager';
import { NetClient } from './net/NetClient';
import { SharedClient } from './net/SharedClient';
import { joinForm } from './render/join/JoinForm';
import type { Wrong } from './render/join/JoinForm';
import { forgetDevice, rememberDevice, rememberGuest, remembered } from './render/join/known';
import type { Asked } from './render/join/known';
import type { Refusal } from './net/protocol';
import { Renderer } from './render/Renderer';
import { openBeside } from './render/press';
import { leaveCrumbs } from './core/Breadcrumb';
import { reloadWhenBack } from './core/Reload';
import { COMMUNITY } from './data/community';
import { NET } from './data/net';
import { TOUCH_FIRST } from './core/Device';
import { FramePace } from './core/FramePace';
import { MAP_CELLS } from './data/map';
import { FRAME_CAP } from './data/quality';
import type { WorldTold } from './Game';
import { openMap } from './world/MapLoader';
import type { MapStream } from './world/MapStream';
import type { WorldMap } from './world/WorldMap';

/** Simulation always advances in exactly these steps (60 Hz). */
const STEP = 1 / 60;
/** Never try to catch up more than this many steps in one frame (tab was hidden, etc.). */
const MAX_STEPS = 5;
/** The name a page that lost its line to the shared world was playing under: the next page goes straight back in with it (once). */
const REJOIN_KEY = 'poligona.rejoin';

declare global {
  interface Window {
    /** The running game (the shared world), exposed for debugging and browser automation. */
    __game?: Game;
    /** The player at this browser: their hero, quests, police, messages, view. */
    __me?: Slot;
    __renderer?: Renderer;
    /** In the shared world: this browser's side of it (what it moves on ahead, what the server last said). */
    __client?: SharedClient;
    /** What keeps the map loaded round the player, when the page holds only a part of it. */
    __stream?: MapStream | null;
  }
}

/** A menu's button that leads out of the game, whatever is played; true = it was one. */
function wayOut(me: Slot, choice: string): boolean {
  if (choice !== 'discord' && choice !== 'viber') return false;
  // a phone held upright shows only that it wants turning: the button under that is not seen
  if (!me.ui.touch?.portrait) void openBeside(COMMUNITY[choice]);
  return true;
}

async function boot(): Promise<void> {
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const bootEl = document.getElementById('boot')!;
  const statusEl = document.getElementById('boot-status')!;
  // a player plays only in the shared world, and holds only the map round them; the game
  // alone stays for automated runs (`npm run smoke`, `showroom`), which drive it step by
  // step with no server and so need the whole map here
  const solo = new URLSearchParams(location.search).get('solo') === '1';
  // `?steps=hand`: the game alone draws and takes keys, but its world stands until the script steps it
  // (`Game.step`): what happens then never depends on how fast this machine draws (`scripts/smoke/setup.mjs`)
  const byHand = solo && new URLSearchParams(location.search).get('steps') === 'hand';
  // the server has another bake of the map by now (a deploy since this page loaded): its pieces
  // do not fit this page's, so the page loads itself again (not over and over: once in a while)
  const stale = (): void => {
    if (Date.now() - Number(sessionStorage.getItem('poligona.stale') ?? 0) < 20000) return;
    sessionStorage.setItem('poligona.stale', String(Date.now()));
    reloadWhenBack();
  };
  const { world, stream, id: mapId } = await openMap((msg) => (statusEl.textContent = msg), solo, { ...MAP_CELLS, ...(TOUCH_FIRST ? MAP_CELLS.phone : {}) }, stale);
  window.__stream = stream;

  const input = new InputManager(canvas);
  const audio = new AudioSynth();
  input.onFirstGesture(() => audio.unlock());
  const renderer = new Renderer(canvas, world);
  // `?seed=123` replays the same randomness (tests, bug reports); otherwise a fresh one
  const seed = Number(new URLSearchParams(location.search).get('seed')) >>> 0 || (Math.random() * 2 ** 32) >>> 0;
  const game = new Game(world, audio, seed);
  // a game alone finds the sights itself: loaded only then (the shared world's page is told how many)
  if (solo) game.sights.load((await import('./data/sightsData')).SIGHTS, world.roads);
  const me = game.addSlot({ input, audio });
  // stepped by hand, the world asks what the player sees as the game server does (`viewCone`): the drawn camera glides by the clock
  me.camera.projector = byHand ? { ...renderer.scene.projector, isVisible: me.camera.projector.isVisible } : renderer.scene.projector;
  me.session.sharedOnly = !solo;
  /** What this page plays: the game alone, or the shared world (then `client` stands in for its steps). */
  let cur: { game: Game; me: typeof me; client: SharedClient | null } = { game, me, client: null };
  window.__game = game;
  window.__me = me;
  window.__renderer = renderer;
  me.controls.menuHook = (choice) => {
    if (wayOut(me, choice)) return true;
    if (choice !== 'shared') return false;
    // the tap is a gesture: fill a phone's screen before its keyboard comes up for the name
    input.fillScreen();
    input.unlockPointer();
    join();
    return true;
  };
  const join = (back?: Asked): void => {
    void joinShared(world, mapId, input, audio, renderer, (next) => {
      cur = next;
      window.__game = next.game;
      window.__me = next.me;
      window.__client = next.client;
    }, back);
  };
  // the line was lost (the page long in the background, the server restarting): back in under the same name
  const back = sessionStorage.getItem(REJOIN_KEY);
  sessionStorage.removeItem(REJOIN_KEY);
  const known = !solo && back ? remembered(back) : null;
  if (known) join(known);
  window.addEventListener('resize', () => renderer.resize());
  // V switches between first and third person (src/data/views.ts)
  window.addEventListener('keydown', (e) => {
    // photo mode keeps the view it was opened from, to give it back as it was
    if (e.code !== 'KeyV' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || cur.me.photo.open) return;
    cur.me.messages.notify(TEXT.notice.view(cur.me.views.next().label), '#28e0ff');
  });
  window.addEventListener('beforeunload', () => {
    if (cur.me.state !== 'menu') cur.me.session.save();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) audio.quiet();
  });
  // the graphics were taken away: the page loads itself again once it is looked at (not
  // over and over, on a device that takes them every time)
  renderer.scene.onContextLost = () => {
    if (cur.me.state !== 'menu') cur.me.session.save();
    const again = (): void => {
      if (document.hidden || Date.now() - Number(sessionStorage.getItem('poligona.gl') ?? 0) < 30000) return;
      sessionStorage.setItem('poligona.gl', String(Date.now()));
      if (cur.client && cur.me.name) sessionStorage.setItem(REJOIN_KEY, cur.me.name);
      reloadWhenBack();
    };
    document.addEventListener('visibilitychange', again);
    again();
  };
  bootEl.classList.add('hidden');
  canvas.focus();

  // ---- the frame cap: on as this browser was left, or as its kind of device starts
  const pace = new FramePace(FRAME_CAP.fps, capKept() ?? (TOUCH_FIRST ? FRAME_CAP.on.phone : FRAME_CAP.on.computer));

  // ---- fixed-timestep loop: accumulate real time, step at 60 Hz, render interpolated
  let last = performance.now();
  let acc = 0;
  let looked = 0;
  let fps = 60;
  // a phone that kills the tab says nothing: the next page tells our server (automated runs do not)
  if (!solo) leaveCrumbs(() => ({ playing: cur.me.state === 'playing', touch: TOUCH_FIRST, step: renderer.qualityStep, fps: Math.round(fps), shared: cur.client !== null }));
  const frame = (now: number): void => {
    // the pause screen's switch, told how this browser has it the first time a player's state is seen
    const ui = cur.me.ui;
    if (ui.cap === null) ui.cap = pace.on;
    else if (ui.cap !== pace.on) keepCap((pace.on = ui.cap));
    // capped: a tick of the screen that comes too soon after the last frame is let pass
    if (!pace.draws(now)) {
      requestAnimationFrame(frame);
      return;
    }
    renderer.most = pace.rate;
    // never backwards: a frame's time can be earlier than the clock read before it (a page
    // just opened, a tab coming back), and time owed would stop the game until it is paid
    const real = Math.max(0, Math.min(0.25, (now - last) / 1000));
    last = now;
    const worked = performance.now();
    if (real > 0) fps += (1 / real - fps) * 0.05;

    const { me, client } = cur;
    // the map follows the player: cells coming into reach are asked for, the ones left behind let go
    if (stream) {
      const at = me.focus();
      stream.update(at.x, at.y);
    }
    // stepped by hand, the look settles behind a car by the world's time too, and stands while it stands
    me.controls.frame(real, byHand ? Math.max(0, me.g.time - looked) : real);
    looked = me.g.time;
    input.endFrame();
    // in the shared world a little faster or slower than the wall, to stay just ahead of the server
    acc += client ? client.pace(real) : byHand ? 0 : real;
    let steps = 0;
    while (acc >= STEP && steps < MAX_STEPS) {
      if (client) client.step(STEP);
      else cur.game.step(STEP);
      acc -= STEP;
      steps++;
    }
    // drop the backlog instead of spiralling, but not the part of a step left over: a slow page
    // that lost it every frame ran slower than the world for good
    if (steps === MAX_STEPS) acc = Math.min(acc, STEP);
    client?.frame(real);
    audio.update(real);
    canvas.style.cursor = me.photo.open ? 'grab' : me.state === 'playing' && !me.mapOpen && !me.dialog.active ? 'none' : 'default';
    // the diagnostics panel's main thread: the game's part of the frame, before the drawing
    renderer.diag.stepped(performance.now() - worked);
    renderer.render(me, byHand ? 1 : acc / STEP, fps);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

const CAP_KEY = 'poligona.cap';
/** The frame cap as the player left it in this browser (null: never switched). */
function capKept(): boolean | null {
  try {
    const v = localStorage.getItem(CAP_KEY);
    return v === null ? null : v === '1';
  } catch {
    return null;
  }
}
function keepCap(on: boolean): void {
  try {
    localStorage.setItem(CAP_KEY, on ? '1' : '0');
  } catch {
    // a browser that keeps nothing: the switch holds for this visit
  }
}

/**
 * Into the shared world: a name, the line to the game server, and a game of this page's
 * own that only shows what the server says (`SharedClient`). Leaving it reloads the page.
 */
async function joinShared(
  world: WorldMap,
  mapId: string,
  input: InputManager,
  audio: AudioSynth,
  renderer: Renderer,
  play: (cur: { game: Game; me: Game['slots'][number]; client: SharedClient }) => void,
  /** The name and this device's key for it, to go back in with unasked (a page that lost its line): asked as ever if refused. */
  back?: Asked,
): Promise<void> {
  const form = joinForm();
  let wrong: Wrong | undefined;
  for (;;) {
    // only the line was lost: the paper does not open again, and what they chose of it stays
    const again = back !== undefined;
    const asked = back ?? (await form.ask(wrong));
    back = undefined;
    if (!asked) return;
    let name = asked.name;
    const net = new NetClient();
    // a line that never opens, or a server that never answers, is given up on: the form says so
    const late = setTimeout(() => net.drop(), NET.joinWithin * 1000);
    if (!(await net.opened())) {
      clearTimeout(late);
      wrong = { error: TEXT.net.unreachable };
      continue;
    }
    let told: WorldTold | undefined;
    let you = 0;
    let serverMap = mapId,
      serverBuild = __BUILD__;
    let wait = 0,
      given = '',
      guest = false;
    const answer = await new Promise<Refusal | 'welcome' | 'closed'>((done) => {
      net.onMessage((m) => {
        if (m.t === 'welcome') {
          told = m.told;
          you = m.you;
          name = m.name;
          serverMap = m.map;
          serverBuild = m.build;
          given = m.device ?? '';
          guest = m.guest === true;
          done('welcome');
        } else if (m.t === 'refused') {
          wait = m.wait ?? 0;
          done(m.reason);
        }
      });
      void net.closed().then(() => done('closed'));
      // a new player starts from nothing: nothing of this browser's goes along
      const { make, password, device } = asked;
      net.send({ t: 'join', name, ...(make ? { make } : {}), ...(asked.guest ? { guest: true } : {}), ...(password !== undefined ? { password } : {}), ...(device ? { device } : {}), touch: input.touch, ...(again ? { back: true } : {}) });
    });
    clearTimeout(late);
    if (answer !== 'welcome') {
      net.close();
      // a name that no longer knows this device, or is no more, is no longer offered here
      if (asked.device && (answer === 'device' || answer === 'unknown')) forgetDevice(name);
      const typed = asked.guest ? {} : { name };
      const wrongs: Record<typeof answer, Wrong> = {
        full: { error: TEXT.net.full },
        slow: { error: TEXT.net.slow(Math.max(1, wait)) },
        here: { error: TEXT.net.here(name) },
        down: { error: TEXT.net.down },
        closed: { error: TEXT.net.unreachable },
        // put right on the form, on the side that can: a name taken or an easy password is a new player's
        name: { error: TEXT.net.badName, ...typed, at: 'name' },
        taken: { error: TEXT.net.taken(name), side: 'make', ...typed, at: 'name' },
        weak: { error: TEXT.net.weakPassword, side: 'make', ...typed, at: 'password' },
        unknown: { error: TEXT.net.unknown(name), side: 'login', ...typed, at: 'name' },
        password: { error: TEXT.net.wrongPassword(name), side: 'login', ...typed, at: 'password' },
        device: { error: TEXT.net.forgotten(name), side: 'login', ...typed, at: 'password' },
      };
      wrong = wrongs[answer];
      continue;
    }
    if (guest) rememberGuest(name, given);
    else rememberDevice(name, given);
    renderer.photos.album.sign(name, given);
    // the server is of another build than this page (a deploy since it loaded, or a page kept
    // from before): load the newest page, once a build, by an address no cache has kept.
    // In development the page is always the checkout's own, whatever the server was built from.
    if (!import.meta.env.DEV && serverBuild !== __BUILD__ && sessionStorage.getItem('poligona.build') !== serverBuild) {
      sessionStorage.setItem('poligona.build', serverBuild);
      const at = new URL(location.href);
      at.searchParams.set('v', serverBuild);
      location.replace(at.href);
      return;
    }
    // the server was rebuilt on a newer map since this page loaded: load the page again, once
    if (serverMap !== mapId && sessionStorage.getItem('poligona.map') !== serverMap) {
      sessionStorage.setItem('poligona.map', serverMap);
      location.reload();
      return;
    }
    form.close();
    const game = new Game(world, audio, 1, told);
    game.shared = true;
    const me = game.addSlotAsIs({ input, audio, name, id: you });
    me.camera.projector = renderer.scene.projector;
    me.state = 'playing';
    me.session.hasSave = true;
    me.controls.menuHook = (choice) => {
      if (wayOut(me, choice)) return true;
      if (choice !== 'leave') return false;
      me.session.save();
      location.reload();
      return true;
    };
    const client = new SharedClient(game, me, net, () => performance.now() / 1000);
    if (!again) client.onReady = () => me.page.greet();
    me.messages.notify(TEXT.net.joined(name), '#28e0ff');
    // lost: the page loads again once it can come back (on screen, online, the server answering) and goes straight back in
    void net.closed().then(() => {
      me.messages.notify(TEXT.net.lost, '#ff4d5e');
      me.session.save();
      sessionStorage.setItem(REJOIN_KEY, name);
      setTimeout(() => reloadWhenBack(), 2500);
    });
    // a line the browser still calls open but that has said nothing for long, while the page is on screen, is dead
    // (a phone's page frozen in the background: the server let it go, and no word of that reached the page)
    let shownAt = document.hidden ? Infinity : performance.now();
    document.addEventListener('visibilitychange', () => (shownAt = document.hidden ? Infinity : performance.now()));
    const watch = setInterval(() => {
      const now = performance.now();
      if (net.status === 'closed') clearInterval(watch);
      else if (now - shownAt > NET.silent * 1000 && now - net.heardAt > NET.silent * 1000) net.drop();
    }, 1000);
    audio.unlock();
    input.lockPointer();
    play({ game, me, client });
    return;
  }
}

boot().catch((err: unknown) => {
  console.error(err);
  const bootEl = document.getElementById('boot');
  const statusEl = document.getElementById('boot-status');
  if (bootEl && statusEl) {
    bootEl.classList.remove('hidden');
    bootEl.classList.add('error');
    statusEl.textContent = TEXT.loading.failed + (err instanceof Error ? err.message : String(err));
  }
});
