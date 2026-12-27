import { beforeEach, describe, expect, it, vi } from 'vitest';
import { accounts, asGuest, forgetDevice, rememberDevice, rememberGuest, remembered } from '../src/render/join/known';

/** Who a browser knows: what the join form offers without a password. */
describe('The players a device knows', () => {
  let kept: Map<string, string>;
  beforeEach(() => {
    kept = new Map();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
    return () => vi.unstubAllGlobals();
  });

  it('offers nobody at first, and a new guest', () => {
    expect(accounts()).toEqual([]);
    expect(asGuest()).toEqual({ name: '', make: false, guest: true });
  });

  it('offers each account as its name is written, the last played first', () => {
    rememberDevice('Свет1', 'a');
    rememberDevice('Ана', 'b');
    rememberDevice('Боби', 'c');
    rememberDevice('Свет1', 'd');
    expect(accounts()).toEqual([
      { name: 'Свет1', make: false, device: 'd' },
      { name: 'Боби', make: false, device: 'c' },
      { name: 'Ана', make: false, device: 'b' },
    ]);
  });

  it('keeps the guest apart from the accounts, and an older guest offered no more', () => {
    rememberGuest('Гост 1111', 'old');
    rememberGuest('Гост 4821', 'g');
    rememberDevice('Ана', 'b');
    expect(accounts().map((a) => a.name)).toEqual(['Ана']);
    expect(asGuest()).toEqual({ name: 'Гост 4821', make: false, guest: true, device: 'g' });
  });

  it('knows the accounts kept before their names were', () => {
    kept.set('poligona-nights-name', 'СвеТ1');
    kept.set('poligona-nights-devices', JSON.stringify({ ана: 'b', свет1: 'a' }));
    expect(accounts().map((a) => a.name)).toEqual(['СвеТ1', 'Ана']);
  });

  it('offers no account the server no longer lets in from here', () => {
    rememberDevice('Ана', 'b');
    forgetDevice('АНА');
    expect(accounts()).toEqual([]);
    expect(remembered('Ана')).toBeNull();
  });

  it('reads nothing from what is broken', () => {
    kept.set('poligona-nights-devices', '{oops');
    expect(accounts()).toEqual([]);
  });
});
