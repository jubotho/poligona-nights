// Convoys: they come out one after another, keep in a row round the corners, close up when one is
// taken, answer a horn if they are a wedding, and reward who drives along.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M, dist } from '../src/core/math';
import { CONVOY, CONVOYS } from '../src/data/convoys';
import { TEXT } from '../src/data/text';
import { VEHICLES } from '../src/data/vehicles';
import { Game } from '../src/Game';
import type { Slot } from '../src/game/Slot';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

const osm = JSON.parse(readFileSync(fileURLToPath(new URL('../data/map/osm.json', import.meta.url)), 'utf8')) as OsmData;
const map = new WorldMap(parseOsm(osm), 'baked');

type Row = Game['convoys']['list'][number];

/** A convoy of this kind that has all come out, its player on foot near it; null when no street was found. */
function sent(id: string, seed: number): { g: Game; me: Slot; c: Row; near: () => void } | null {
  const g = new Game(map, new AudioSynth(), seed);
  const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  me.state = 'playing';
  if (me.player.vehicle) me.vehicleUse.leave(true);
  const f = me.focus();
  for (let t = 0; t < 60 * 5 && !g.convoys.list.length; t++) {
    g.step(1 / 60);
    if (t % 30 === 0) g.convoys.send(CONVOYS.find((d) => d.id === id)!, f.x, f.y);
  }
  const c = g.convoys.list[0];
  if (!c) return null;
  const near = (): void => {
    const v = c.row[Math.floor(c.row.length / 2)]?.v;
    if (v) me.player.place(v.x - Math.sin(v.angle) * 30 * M, v.y + Math.cos(v.angle) * 30 * M, 0);
  };
  for (let t = 0; t < 60 * 25 && c.coming.length; t++) g.step(1 / 60);
  return { g, me, c, near };
}

describe('convoys', () => {
  it('are made of vehicles there are, led by one that keeps its lane', () => {
    const ids = new Map(VEHICLES.map((d) => [d.id, d]));
    for (const d of CONVOYS) {
      for (const id of [d.lead, ...d.then, ...(d.any?.of ?? [])]) expect(ids.has(id), `${d.id}: ${id}`).toBe(true);
      expect(ids.get(d.lead)!.pace?.overtake, d.id).toBeFalsy();
      expect(TEXT.convoy.joined[d.id], d.id).toBeTruthy();
      expect(TEXT.convoy.thanks[d.id], d.id).toBeDefined();
    }
  });

  it.each(CONVOYS.map((d) => d.id))('%s: keeps in a row', (id) => {
    const seen: string[] = [];
    let kept = 0,
      came = 0;
    for (const seed of [1, 2, 3, 4]) {
      const s = sent(id, seed);
      if (!s) continue;
      const { g, c, near } = s;
      const start = c.row.length;
      const at = { x: c.row[0]!.v.x, y: c.row[0]!.v.y };
      let way = 0;
      const gaps: number[] = [];
      for (let t = 0; t < 60 * 45 && g.convoys.list.includes(c); t++) {
        if (t % 60 === 0) near();
        g.step(1 / 60);
        const h = c.row[0]?.v;
        if (!h || t % 60) continue;
        way += dist(h.x, h.y, at.x, at.y) / M;
        at.x = h.x;
        at.y = h.y;
        for (let i = 1; i < c.row.length; i++) gaps.push(dist(c.row[i]!.v.x, c.row[i]!.v.y, c.row[i - 1]!.v.x, c.row[i - 1]!.v.y) / M);
      }
      gaps.sort((a, b) => a - b);
      came += start;
      kept += g.convoys.list.includes(c) ? c.row.length : 0;
      seen.push(`${seed}: ${start} set off, ${c.row.length} left after ${Math.round(way)} m, gap ${gaps[gaps.length >> 1]?.toFixed(1)} (90%: ${gaps[Math.floor(gaps.length * 0.9)]?.toFixed(1)})`);
    }
    if (process.env.SHOW) console.log(id, seen.join(' | '));
    expect(came, seen.join(' | ')).toBeGreaterThanOrEqual(12);
    expect(kept / came, seen.join(' | ')).toBeGreaterThan(0.7);
  }, 60_000);

  it('closes up when a player takes one of the row, and the next one leads when it was the head', () => {
    const { g, me, c } = [1, 2, 3].map((seed) => sent('wedding', seed)).find((s) => s && s.c.row.length > 3)!;
    const [head, second] = [c.row[0]!.v, c.row[1]!.v];
    const n = c.row.length;
    me.player.place(head.x, head.y, 0);
    me.vehicleUse.enter(head);
    for (let t = 0; t < 60; t++) g.step(1 / 60);
    expect(c.row).toHaveLength(n - 1);
    expect(c.row[0]!.v).toBe(second);
    expect(second.brain?.kind).toBe('traffic');
  }, 60_000);

  it('a wedding answers a horn, and who drives along at its tail is rewarded once', () => {
    const { g, me, c } = [1, 2, 3].map((seed) => sent('wedding', seed)).find((s) => s && s.c.row.length > 3)!;
    const car = me.vehicleUse.homeCar!;
    me.player.place(car.x, car.y, 0);
    me.vehicleUse.enter(car);
    const told: string[] = [];
    const notify = me.messages.notify.bind(me.messages);
    me.messages.notify = (text, ...rest) => {
      told.push(text);
      notify(text, ...rest);
    };
    const paid: number[] = [];
    me.bus.on('CASH_CHANGED', ({ delta }) => delta === c.def.reward && paid.push(delta));
    for (let t = 0; t < 60 * 100 && g.convoys.list.includes(c) && !paid.length; t++) {
      const last = c.row[c.row.length - 1]!.v;
      const d = last.halfL + car.halfL + 4 * M;
      car.place(last.x - Math.cos(last.angle) * d, last.y - Math.sin(last.angle) * d, last.angle);
      const v = Math.max(CONVOY.join.speed + 1, last.speed / M) * M;
      car.vx = Math.cos(last.angle) * v;
      car.vy = Math.sin(last.angle) * v;
      car.speed = v;
      if (t === 60) car.hornTimer = 0.6;
      g.step(1 / 60);
    }
    expect(told).toContain(TEXT.convoy.greeted);
    expect(told).toContain(TEXT.convoy.joined.wedding);
    for (let t = 0; t < 60 * 5; t++) g.step(1 / 60);
    expect(paid).toEqual([c.def.reward]);
  }, 60_000);
});
