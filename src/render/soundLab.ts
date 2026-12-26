import { AudioSynth } from '../core/AudioSynth';
import { CLIP_SOUNDS, ENGINE_SOUNDS, HIT_SOUNDS, HORN_IDS } from '../data/sounds';
import { CITY_SOUND } from '../data/citySounds';
import type { CityScene } from '../core/CitySound';
import { onAir } from '../core/radioDial';
import { CALLS, CALL_SIGNS, DISPATCHER, VEHICLE_WORDS, VOICES, colourClause, placeClause, plain, type CallId } from '../data/policeRadio';
import { ON_AIR, RADIO_TRACKS } from '../data/radio';
import { TEXT } from '../data/text';
import { VEHICLES, type EngineVoice } from '../data/vehicles';

/**
 * The sound lab (soundlab.html): the city by the hour, every recorded sound, and every horn
 * and engine the cars have, to listen to and judge.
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

// the city: the hour, the people, the traffic, where the player is and how they move
const scene: CityScene = { hour: 7, traffic: 1, people: 0.3, indoors: false, inCar: false, steps: 0 };
const slider = (id: string, set: (v: number) => void): void => {
  const el = $(id) as HTMLInputElement;
  el.oninput = () => set(Number(el.value));
};
slider('hour', (h) => {
  scene.hour = h;
  $('hourLabel').textContent = `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
});
slider('people', (v) => (scene.people = v));
slider('traffic', (v) => (scene.traffic = v));
/** A row of buttons in the page, one of which is chosen. */
const choice = (row: string, options: (() => void)[]): void =>
  [...$(row).children].forEach((el, i) => {
    (el as HTMLButtonElement).onclick = () => {
      audio.unlock();
      options[i]?.();
      for (const o of $(row).children) o.classList.toggle('on', o === el);
    };
  });
// on the street, in the car, in the shop
choice('where', [
  () => ((scene.indoors = false), (scene.inCar = false)),
  () => ((scene.indoors = false), (scene.inCar = true)),
  () => ((scene.indoors = true), (scene.inCar = false)),
]);
// standing, walking, running
choice('feet', [() => (scene.steps = 0), () => (scene.steps = 1), () => (scene.steps = 2)]);
for (const id of [...Object.keys(HIT_SOUNDS), ...Object.keys(CLIP_SOUNDS)])
  if (!CITY_SOUND.beds.some((b) => b.sound === id) && id !== CITY_SOUND.tyres && !CITY_SOUND.sirens.some((s) => s.id === id)) button($('samples'), id, () => audio.sample(id));
let siren = false;
let skid = false;
// one siren at a time: pressing the one playing stops it
for (const s of CITY_SOUND.sirens)
  button($('sirens'), s.name, (b) => {
    const was = b.classList.contains('on');
    for (const o of $('sirens').children) o.classList.remove('on');
    siren = !was;
    b.classList.toggle('on', siren);
    if (siren) audio.useSiren(s.id);
  });
// the car radio: a station as the car plays it; pressed again, its next track
let station = '';
/** The radio's own clock here: a press moves it on to the next track. */
let radioTime = 0;
for (const s of ON_AIR)
  button($('stations'), s.name, (b) => {
    const now = station === s.id ? onAir(s.id, radioTime) : null;
    radioTime = now ? radioTime + RADIO_TRACKS[s.tracks[now.index]!]!.length - now.at + 0.1 : radioTime;
    station = s.id;
    for (const o of $('stations').children) o.classList.toggle('on', o === b);
  });
// the police radio: each press one of a call's wordings, as the set in the car plays it
let wording = 0;
let call: { files: string[]; weak: number; officer: boolean } | null = null;
for (const id of Object.keys(CALLS) as CallId[]) {
  const def = CALLS[id];
  button($('calls'), id, () => {
    const who = def.who === DISPATCHER ? DISPATCHER : wording % 2 ? 'unit12' : 'unit14';
    const sign = CALL_SIGNS[who === 'unit12' ? 'unit12' : 'unit14'];
    const cars = Object.values(VEHICLE_WORDS);
    const slots: Record<string, string> = { '{car}': cars[(wording * 7) % cars.length]!, '{colour}': colourClause('white'), '{place}': placeClause($('calls').dataset.place!), '{me}': sign.me, '{unit}': sign.unit };
    const says = def.says[wording++ % def.says.length]!.map((t) => plain(slots[t] ?? t)).filter((t) => VOICES[who][t]);
    $('said').textContent = says.join(' ');
    call = says.length ? { files: says.map((t) => VOICES[who][t]![0]), weak: def.weak, officer: who !== DISPATCHER } : null;
  });
}
button($('stations'), TEXT.radio.off, () => {
  station = '';
  for (const o of $('stations').children) o.classList.remove('on');
});
$('skid').onclick = () => {
  audio.unlock();
  skid = !skid;
  $('skid').classList.toggle('on', skid);
};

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
// and one for each recorded engine, as it is, whichever car has it
for (const [id, rec] of Object.entries(ENGINE_SOUNDS)) voices.set(`rec:${id}`, { voice: { idle: 52, range: 250, rough: 0.2, gears: 8, loud: 1.2, recorded: id }, cars: [rec.name] });
const pick = (key: string, el: HTMLElement): void => {
  bank = key;
  for (const row of ['engines', 'recorded']) for (const o of $(row).children) o.classList.toggle('on', o === el);
};
for (const [key, { cars }] of voices) button($(key.startsWith('rec:') ? 'recorded' : 'engines'), cars.slice(0, 3).join(', '), (el) => pick(key, el));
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
  for (const row of ['engines', 'recorded']) for (const o of $(row).children) o.classList.remove('on');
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
  audio.setCity(scene);
  audio.setSiren(siren ? 0.8 : 0);
  audio.setSkid(skid ? 0.8 : 0);
  radioTime += dt;
  // asked for again until its recordings are here
  if (call && audio.policeCall(call, Math.random)) call = null;
  const plays = onAir(station, radioTime);
  const on = audio.setRadio(station, radioTime);
  const real = ON_AIR.find((s) => s.id === station && s.live);
  $('onair').textContent = plays ? `${plays.station.blurb} · ${TEXT.radio.track(plays.track.title, plays.track.artist)}` : real ? `${real.blurb} · ${audio.radioTitle || on}` : '';
  audio.update(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
