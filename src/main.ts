import { TEXT } from './data/text';
import { Game } from './Game';
import { AudioSynth } from './core/AudioSynth';
import { InputManager } from './core/InputManager';
import { Renderer } from './render/Renderer';
import { loadWorldMap } from './world/MapLoader';

/** Simulation always advances in exactly these steps (60 Hz). */
const STEP = 1 / 60;
/** Never try to catch up more than this many steps in one frame (tab was hidden, etc.). */
const MAX_STEPS = 5;

declare global {
  interface Window {
    /** The running game, exposed for debugging and browser automation. */
    __game?: Game;
    __renderer?: Renderer;
  }
}

async function boot(): Promise<void> {
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const bootEl = document.getElementById('boot')!;
  const statusEl = document.getElementById('boot-status')!;
  const world = await loadWorldMap((msg) => (statusEl.textContent = msg));

  const input = new InputManager(canvas);
  const audio = new AudioSynth();
  input.onFirstGesture(() => audio.unlock());
  const renderer = new Renderer(canvas, world);
  // `?seed=123` replays the same randomness (tests, bug reports); otherwise a fresh one
  const seed = Number(new URLSearchParams(location.search).get('seed')) >>> 0 || (Math.random() * 2 ** 32) >>> 0;
  const game = new Game(world, input, audio, seed);
  game.camera.projector = renderer.scene.projector;
  window.__game = game;
  window.__renderer = renderer;
  window.addEventListener('resize', () => renderer.resize());
  // V switches between first and third person (src/data/views.ts)
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyV' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    game.messages.notify(TEXT.notice.view(game.views.next().label), '#28e0ff');
  });
  window.addEventListener('beforeunload', () => {
    if (game.state !== 'menu') game.session.save();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) audio.quiet();
  });
  bootEl.classList.add('hidden');
  canvas.focus();

  // ---- fixed-timestep loop: accumulate real time, step at 60 Hz, render interpolated
  let last = performance.now();
  let acc = 0;
  let fps = 60;
  const frame = (now: number): void => {
    const real = Math.min(0.25, (now - last) / 1000);
    last = now;
    if (real > 0) fps += (1 / real - fps) * 0.05;

    game.controls.frame(real);
    input.endFrame();
    acc += real;
    let steps = 0;
    while (acc >= STEP && steps < MAX_STEPS) {
      game.step(STEP);
      acc -= STEP;
      steps++;
    }
    if (steps === MAX_STEPS) acc = 0; // drop the backlog instead of spiralling
    audio.update(real);
    canvas.style.cursor = game.state === 'playing' && !game.mapOpen && !game.dialog.active ? 'none' : 'default';
    renderer.render(game, acc / STEP, fps);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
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
