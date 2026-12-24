import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { colourName } from '../src/core/colourName';
import { SET_RATE, transmissionLength, transmit } from '../src/core/radioVoice';
import { CALLS, VEHICLE_WORDS, VOICES, clausesToRecord, placeClause, plain, type Speaker } from '../src/data/policeRadio';
import { VEHICLES } from '../src/data/vehicles';
import { PoliceRadio } from '../src/game/PoliceRadio';
import type { Slot } from '../src/game/Slot';
import { Rng } from '../src/core/math';
import { districts } from '../src/world/Districts';

/** A chase as the radio sees one: only what it reads of a player. */
function chase() {
  const heard: { files: readonly string[]; officer: boolean }[] = [];
  const vehicle = { id: 7, wreck: false, vx: 0, vy: 0, x: 0, y: 0, halfL: 22, color: '#eceeef', def: VEHICLES.find((v) => v.id === 'duster')! };
  const police = { alive: true, wreck: false, x: 400, y: 0, halfL: 24, brain: { faction: 'police' } };
  const s = {
    player: { vehicle: vehicle as typeof vehicle | null },
    wanted: { level: 0, seen: false, bustProgress: 0 },
    life: { downKind: '' },
    dialog: { active: false },
    camera: { jolt: 0 },
    focus: () => vehicle,
    audio: { policeCall: (c: { files: readonly string[]; officer: boolean }) => (heard.push(c), 2), policeHush: () => {}, policeSpeaking: true },
    g: { fx: { rng: new Rng(3) }, vehicleGrid: { queryRadius: () => [police] } },
  };
  const radio = new PoliceRadio(s as unknown as Slot);
  const said: string[] = [];
  const run = (seconds: number): string[] => {
    const from = said.length;
    for (let i = 0; i < seconds * 60; i++) {
      radio.update(1 / 60);
      const t = radio.words?.text;
      if (t && t !== said.at(-1)) said.push(t);
    }
    return said.slice(from);
  };
  return { s, vehicle, police, radio, heard, run };
}

describe('the police radio', () => {
  it('has words for every vehicle and every neighbourhood of the map', () => {
    for (const v of VEHICLES) if (!v.towed) expect(VEHICLE_WORDS[v.id], v.id).toBeTruthy();
    for (const d of districts().list) expect(placeClause(d.short), d.short).not.toBe('');
  });

  it('has every clause recorded, in a file that is there', () => {
    const all = clausesToRecord(districts().list.map((d) => d.short));
    for (const who of Object.keys(all) as Speaker[]) {
      for (const t of all[who]) {
        const [file, long] = VOICES[who][plain(t)] ?? ['', 0];
        expect(file, `${who}: ${plain(t)} (npm run build-voices)`).not.toBe('');
        expect(existsSync(`public/${file}`), file).toBe(true);
        expect(long).toBeGreaterThan(0.2);
        expect(long, plain(t)).toBeLessThan(6);
      }
    }
  });

  it('calls a paint by the colour people see', () => {
    const named = { '#eceeef': 'white', '#15171a': 'black', '#6e7378': 'grey', '#b1b6bb': 'silver', '#b3141d': 'red', '#8e1c22': 'darkred', '#2e5288': 'blue', '#1f2c46': 'darkblue', '#f2c21a': 'yellow', '#5fb31f': 'green', '#d8601c': 'orange', '#5b4032': 'brown', '#b98b4a': 'beige', '#8a2f2a': 'darkred', '#8e2f2f': 'darkred' };
    for (const [hex, name] of Object.entries(named)) expect(colourName(hex), hex).toBe(name);
  });

  it('describes the car that is chased, then says it is seen, lost and gone, each when it is so', () => {
    const { s, run } = chase();
    expect(run(3)).toEqual([]);
    s.wanted.level = 1;
    const start = run(4).join(' ');
    expect(start).toContain('Дачия Дъстър');
    expect(start).toContain('Цвят бял');
    s.wanted.seen = true;
    const seen = run(7);
    expect(CALLS.seen.says.map((v) => plain(v.at(-1)!)).some((t) => seen[0]!.includes(t))).toBe(true);
    s.wanted.seen = false;
    const lost = run(9).join(' ');
    expect(CALLS.lost.says.some((v) => lost.includes(plain(v.at(-1)!)))).toBe(true);
    s.wanted.level = 0;
    const over = run(6).join(' ');
    expect(CALLS.escaped.says.some((v) => over.includes(plain(v.at(-1)!)))).toBe(true);
    expect(run(40)).toEqual([]);
  });

  it('is heard only in a car, and says nothing of an escape when they were caught', () => {
    const { s, radio, heard, run } = chase();
    s.player.vehicle = null;
    s.wanted.level = 2;
    s.wanted.seen = true;
    expect(run(20)).toEqual([]);
    expect(heard).toHaveLength(0);
    const { vehicle } = chase();
    s.player.vehicle = vehicle;
    expect(run(4).join(' ')).toContain('Дачия Дъстър');
    s.life.downKind = 'busted';
    s.player.vehicle = null;
    const caught = run(6).join(' ');
    expect(CALLS.arrested.says.some((v) => caught.includes(plain(v.at(-1)!)))).toBe(true);
    s.wanted.level = 0;
    s.life.downKind = '';
    expect(run(20)).toEqual([]);
    expect(radio.speaking).toBe(false);
  });

  it('never says the same words twice in a row, however long the chase', () => {
    const { s, vehicle, run } = chase();
    s.wanted.level = 1;
    s.wanted.seen = true;
    vehicle.vx = 400;
    const all = run(300);
    expect(all.length).toBeGreaterThan(12);
    for (let i = 1; i < all.length; i++) expect(all[i]).not.toBe(all[i - 1]);
  });

  it('says only what is so: a car standing still does not flee, a wall is no patrol car, the fallen are not chased', () => {
    const says = (id: keyof typeof CALLS): string[] => CALLS[id].says.map((v) => plain(v.at(-1)!));
    const { s, vehicle, police, run } = chase();
    s.wanted.level = 1;
    s.wanted.seen = true;
    const still = run(120).join(' ');
    for (const t of [...says('chase'), ...says('fast')]) expect(still).not.toContain(t);
    s.camera.jolt = 0.5;
    const wall = run(5).join(' ');
    for (const t of says('rammed')) expect(wall).not.toContain(t);
    s.camera.jolt = 0;
    run(1);
    police.x = 40;
    s.camera.jolt = 0.5;
    const hit = run(5).join(' ');
    expect(says('rammed').some((t) => hit.includes(t))).toBe(true);
    // another car, after a while on foot: the new one is described as a change
    s.player.vehicle = null;
    run(8);
    s.player.vehicle = { ...vehicle, id: 8, def: VEHICLES.find((v) => v.id === 'golf')! };
    expect(run(8).join(' ')).toMatch(/(смени колата|Ново описание).*Фолксваген Голф/);
    s.life.downKind = 'dead';
    run(3);
    expect(run(9)).toEqual([]);
  });

  it('sounds like a set: quiet under the words, a burst as it closes, never over full', () => {
    const rng = new Rng(5);
    // never under 0.3: no fade falls on what is measured
    const voice = Float32Array.from({ length: SET_RATE }, (_, i) => (i > 8000 && i < 14000 ? 0 : 0.5 * Math.sin(i * 0.25)));
    const out = transmit({ clauses: [voice], weak: 0, tones: true }, () => 0.3 + 0.7 * rng.next());
    expect(out.length / SET_RATE).toBeCloseTo(transmissionLength([1], true), 2);
    const rms = (a: number, b: number): number => Math.sqrt(out.slice(a * SET_RATE, b * SET_RATE).reduce((n, v) => n + v * v, 0) / ((b - a) * SET_RATE));
    expect(rms(0.6, 0.75)).toBeLessThan(0.01);
    expect(rms(0.2, 0.5)).toBeGreaterThan(0.1);
    expect(rms(1.2, 1.35)).toBeGreaterThan(0.05);
    expect(out.every((v) => Math.abs(v) <= 0.85)).toBe(true);
  });
});
