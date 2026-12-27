import { TOUCH_BUTTONS } from '../src/data/phone';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { nextStation, onAir, pieceLength, usualStation } from '../src/core/radioDial';
import { ON_AIR, RADIO_PIECE, RADIO_TRACKS, STATIONS, STATION_BY_ID } from '../src/data/radio';
import { VEHICLES } from '../src/data/vehicles';

const pub = join(__dirname, '..', 'public');

describe('the car radio', () => {
  it('plays only tracks it has, each cut into as many pieces as its length asks', () => {
    for (const s of STATIONS) for (const t of s.tracks) expect(RADIO_TRACKS[t], `${s.id}: ${t}`).toBeTruthy();
    for (const [id, t] of Object.entries(RADIO_TRACKS)) {
      expect(t.files.length, id).toBe(Math.ceil(t.length / RADIO_PIECE - 1e-6));
      expect(pieceLength(t, t.files.length - 1), id).toBeGreaterThan(1.9);
      // the music is kept in S3, not in git: whole where it is on this machine
      if (existsSync(join(pub, 'radio'))) for (const f of t.files) expect(existsSync(join(pub, f)), f).toBe(true);
    }
    expect(ON_AIR.length).toBeGreaterThan(0);
  });

  it('has for every real station a stream over https, and one of ours to play when it is gone', () => {
    const real = STATIONS.filter((s) => s.live);
    expect(real.length).toBeGreaterThan(0);
    for (const s of real) {
      expect(s.live!.url, s.id).toMatch(/^https:/);
      expect(s.tracks, s.id).toEqual([]);
      expect(STATION_BY_ID[s.standIn!]?.tracks.length, s.id).toBeGreaterThan(0);
      expect(onAir(s.id, 10), s.id).toBeNull();
    }
    expect(new Set(STATIONS.map((s) => s.id)).size).toBe(STATIONS.length);
  });

  it('gives every vehicle with a cab stations there are, and none to one in the open', () => {
    for (const v of VEHICLES) {
      for (const id of v.radio ?? []) expect(STATION_BY_ID[id], `${v.id}: ${id}`).toBeTruthy();
      const open = !!(v.bike || v.plane || v.towed || v.bumper);
      expect(!!v.radio?.length, v.id).toBe(!open);
    }
  });

  it('gives a car one of the stations its kind likes, the same every time, and any on the air when none of them is', () => {
    const likes = [ON_AIR[0]!.id, ON_AIR[1]!.id];
    const got = new Set(Array.from({ length: 60 }, (_, i) => usualStation(likes, i)));
    expect([...got].sort()).toEqual([...likes].sort());
    expect(usualStation(likes, 7)).toBe(usualStation(likes, 7));
    expect(ON_AIR.map((s) => s.id)).toContain(usualStation(['nobody-plays-this'], 3));
    expect(usualStation(undefined, 3)).toBe('');
  });

  it('turns the dial through every station on the air, then off, then round again', () => {
    const seen: string[] = [];
    for (let id = nextStation(''); id; id = nextStation(id)) seen.push(id);
    expect(seen).toEqual(ON_AIR.map((s) => s.id));
  });

  it('goes on whether anyone listens or not: every moment has its track, one after another', () => {
    for (const s of ON_AIR.filter((o) => !o.live)) {
      const whole = s.tracks.reduce((sum, t) => sum + RADIO_TRACKS[t]!.length, 0);
      let changes = 0;
      let before = onAir(s.id, 0)!;
      for (let t = 1; t <= whole; t++) {
        const now = onAir(s.id, t)!;
        expect(now.at).toBeGreaterThanOrEqual(0);
        expect(now.at).toBeLessThan(now.track.length);
        expect(now.piece).toBe(Math.min(now.track.files.length - 1, Math.floor(now.at / RADIO_PIECE)));
        if (now.index !== before.index) {
          expect(now.index).toBe((before.index + 1) % s.tracks.length);
          changes++;
        } else if (s.tracks.length > 1) expect(now.at - before.at).toBeCloseTo(1, 5);
        before = now;
      }
      if (s.tracks.length > 1) expect(changes).toBe(s.tracks.length);
      // round again, the same
      expect(onAir(s.id, whole + 5)!.at).toBeCloseTo(onAir(s.id, 5)!.at, 3);
    }
    expect(onAir('', 10)).toBeNull();
    expect(onAir('no-such-station', 10)).toBeNull();
  });

  it.each(['radio', 'eat'])('has its button (%s) where no other is, on any phone or tablet, a fire engine\'s too', (action) => {
    const car = TOUCH_BUTTONS.filter((b) => b.modes.includes('car'));
    const note = car.find((b) => b.action === action)!;
    for (const [w, h] of [[667, 375], [844, 390], [915, 412], [1180, 820], [1024, 768], [1366, 1024]] as const) {
      const s = Math.min(w, h);
      const rect = (b: (typeof car)[number]) => {
        const cx = b.from.endsWith('l') ? b.x * s : w - b.x * s,
          cy = b.from.startsWith('t') ? b.y * s : h - b.y * s;
        return { l: cx - (b.w * s) / 2, r: cx + (b.w * s) / 2, t: cy - (b.h * s) / 2, b: cy + (b.h * s) / 2 };
      };
      const n = rect(note);
      for (const o of car) {
        if (o === note) continue;
        const r = rect(o);
        expect(n.l < r.r && n.r > r.l && n.t < r.b && n.b > r.t, `${o.id} at ${w}x${h}`).toBe(false);
      }
    }
  });
});
