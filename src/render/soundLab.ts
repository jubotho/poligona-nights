import { AudioSynth } from '../core/AudioSynth';
import { HORN_IDS } from '../data/sounds';
import { VEHICLES, type EngineVoice } from '../data/vehicles';

/**
 * The sound lab (soundlab.html): every horn and engine the cars have, to listen to and judge.
 * An engine is driven here by hand or through its gears the way `Vehicle` drives the note.
 */
const audio = new AudioSynth();
const $ = (id: string): HTMLElement => document.getElementById(id)!;
const rpmInput = $('rpm') as HTMLInputElement;
let bank = '';
let gas = false;
let pulling = -1;
let speed = 0;

const button = (parent: HTMLElement, label: string, onClick: (b: HTMLButtonElement) => void): HTMLButtonElement => {
  const b = document.createElement('button');
  b.textContent = label;
  b.onclick = () => {
    audio.unlock();
    onClick(b);
  };
  parent.appendChild(b);
  return b;
};

// the first touch anywhere starts the sound and loads the recordings, before any button is pressed
document.addEventListener('pointerdown', () => audio.unlock(), { capture: true });

HORN_IDS.forEach((id, i) => button($('horns'), id, () => audio.horn(undefined, undefined, 0.8, i, 1)));

// one button for each engine voice the cars have, named after the cars that have it
const voices = new Map<string, { voice: EngineVoice; cars: string[] }>();
for (const v of VEHICLES) {
  if (!v.engine.range) continue;
  const key = JSON.stringify(v.engine);
  const had = voices.get(key);
  if (had) had.cars.push(v.name);
  else voices.set(key, { voice: v.engine, cars: [v.name] });
}
for (const [key, { cars }] of voices)
  button($('engines'), cars.slice(0, 3).join(', '), (el) => {
    bank = key;
    for (const o of $('engines').children) o.classList.toggle('on', o === el);
  });
$('gas').onclick = () => {
  audio.unlock();
  gas = !gas;
  $('gas').classList.toggle('on', gas);
};
$('pull').onclick = () => {
  audio.unlock();
  pulling = 0;
  speed = 0;
};
$('stop').onclick = () => {
  bank = '';
  pulling = -1;
  for (const o of $('engines').children) o.classList.remove('on');
};

let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  let rpm = Number(rpmInput.value);
  let load = gas ? 1 : 0;
  let gear = 0;
  if (pulling >= 0 && bank) {
    // the game's pseudo gearbox (Vehicle.ts): full throttle for eight seconds, then coast
    pulling += dt;
    load = pulling < 8 ? 1 : 0;
    speed = Math.max(0, Math.min(1, speed + (load ? dt / 8 : -dt / 5)));
    const gears = 6;
    gear = Math.min(gears - 1, Math.floor(speed * gears));
    rpm = 0.18 + (speed * gears - gear) * 0.5 + speed * 0.32 + load * 0.08;
    rpmInput.value = String(rpm);
    if (pulling > 14) pulling = -1;
  }
  const voice = voices.get(bank)?.voice;
  audio.setEngine(!!bank && !!voice, rpm, load, voice, gear);
  audio.update(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
