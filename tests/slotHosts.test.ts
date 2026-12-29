import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../src/core/math';
import { WORLD_CONFIG } from '../src/data/world';
import { DistrictNotice } from '../src/game/DistrictNotice';
import { Income } from '../src/game/Income';
import { Messages } from '../src/game/Messages';
import type { DownKind } from '../src/game/PlayerLife';
import type { GameState } from '../src/game/types';
import { districts } from '../src/world/Districts';
import { project } from '../src/world/GeoProjection';

/** Modules of a player that name only what they need of them: each runs here on a few plain fields, with no game. */

describe('naming the neighbourhood', () => {
  const idAt = (p: Vec2): string => districts().at(p.x, p.y)?.id ?? '';
  const home = project(42.66, 23.3825);
  /** The middle of some other neighbourhood. */
  const away = districts()
    .list.map((d) => {
      const r = d.rings[0]!;
      return { x: r.reduce((s, p) => s + p.x, 0) / r.length, y: r.reduce((s, p) => s + p.y, 0) / r.length };
    })
    .find((p) => idAt(p) !== '' && idAt(p) !== idAt(home))!;

  function setup() {
    const told: string[] = [];
    const host = { at: home, focus: (): Vec2 => host.at, messages: { notify: (text: string): void => void told.push(text) } };
    const notice = new DistrictNotice(host);
    const stay = (seconds: number): void => {
      for (let t = 0; t < seconds; t += 0.5) notice.update(0.5);
    };
    return { told, host, notice, stay };
  }

  it('tells the one they come into once they have stayed, not the one they start in', () => {
    const { told, host, notice, stay } = setup();
    stay(3);
    expect(notice.here).toBe(idAt(home));
    expect(told).toEqual([]);
    host.at = away;
    stay(1);
    expect(told).toEqual([]);
    stay(3);
    expect(told).toEqual([districts().at(away.x, away.y)!.name]);
  });

  it('says nothing of a moment over the border, and starts afresh after a reset', () => {
    const { told, host, notice, stay } = setup();
    stay(3);
    host.at = away;
    stay(1);
    host.at = home;
    stay(3);
    expect(told).toEqual([]);
    notice.reset();
    host.at = away;
    stay(3);
    expect(notice.here).toBe(idAt(away));
    expect(told).toEqual([]);
  });
});

describe('money that comes by itself', () => {
  const { perSecond, upTo } = WORLD_CONFIG.income;

  function setup(cash: number, safe = 0) {
    const paid: { amount: number; quiet: boolean | undefined }[] = [];
    const life: { downKind: DownKind } = { downKind: '' };
    const player = { cash };
    const addCash = (amount: number, _x?: number, _y?: number, quiet?: boolean): void => {
      paid.push({ amount, quiet });
      player.cash += amount;
    };
    return { paid, life, player, income: new Income({ life, player, home: { safe }, addCash }) };
  }

  it('counts what is in the safe at home with what is in the pocket: putting money away does not start it again', () => {
    const full = setup(0, upTo);
    for (let i = 0; i < 8; i++) full.income.update(0.5);
    expect(full.paid).toEqual([]);
    const nearly = setup(10, upTo - 12);
    for (let i = 0; i < 8; i++) nearly.income.update(0.5);
    expect(nearly.paid).toEqual([{ amount: 2, quiet: true }]);
  });

  it('is paid quietly each second, never past the limit', () => {
    const { paid, player, income } = setup(upTo - perSecond - 1);
    for (let i = 0; i < 8; i++) income.update(0.5);
    expect(paid).toEqual([
      { amount: perSecond, quiet: true },
      { amount: 1, quiet: true },
    ]);
    expect(player.cash).toBe(upTo);
  });

  it('stops while they are down, and the second starts again after', () => {
    const { paid, life, income } = setup(0);
    income.update(0.5);
    life.downKind = 'busted';
    income.update(0.5);
    life.downKind = '';
    income.update(0.5);
    expect(paid).toEqual([]);
    income.update(0.5);
    expect(paid).toHaveLength(1);
  });
});

describe('messages', () => {
  function setup() {
    const host = {
      g: { uiTime: 0 },
      state: 'playing' as GameState,
      halted: false,
      dialog: { active: false },
      beeps: 0,
      audio: { pager: (): void => void host.beeps++ },
    };
    const messages = new Messages(host);
    /** Played on to that moment, step by step. */
    const until = (t: number): void => {
      while (host.g.uiTime < t) {
        host.g.uiTime = Math.min(t, host.g.uiTime + 0.1);
        messages.update();
      }
    };
    return { host, messages, until };
  }

  it('wait on the pager until the player can read them, then come one at a time', () => {
    const { host, messages, until } = setup();
    messages.page('a', 'first');
    messages.page('b', 'second');
    host.dialog.active = true;
    messages.update();
    host.dialog.active = false;
    host.state = 'paused';
    messages.update();
    expect(messages.pager).toBeNull();
    expect(host.beeps).toBe(0);

    host.state = 'playing';
    messages.update();
    messages.update();
    expect(messages.pager?.text).toBe('first');
    expect(host.beeps).toBe(1);

    until(5);
    expect(messages.pager).toMatchObject({ from: 'b', text: 'second' });
    expect(host.beeps).toBe(2);
  });

  it('refresh a repeated line, and take a banner down when its time is up', () => {
    const { messages, until } = setup();
    messages.notify('line');
    messages.showBanner('title', '', '#ffffff', 4);
    until(3);
    messages.notify('line');
    expect(messages.toasts).toEqual([{ text: 'line', color: '#ffffff', born: 3 }]);
    expect(messages.banner?.title).toBe('title');
    until(5);
    expect(messages.banner).toBeNull();
  });

  it('wait under a page that covers them, in the shared world and alone (where nothing steps meanwhile)', () => {
    const { host, messages, until } = setup();
    messages.showBanner('title', '', '#ffffff', 4);
    until(1);
    host.halted = true;
    until(20);
    host.halted = false;
    expect(messages.banner).not.toBeNull();
    host.g.uiTime = 60;
    messages.update();
    expect(host.g.uiTime - messages.banner!.born).toBeCloseTo(1, 5);
    until(64);
    expect(messages.banner).toBeNull();
  });
});
