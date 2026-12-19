import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DIAG } from '../src/data/diagnostics';
import type { DiagReading } from '../src/render/Diagnostics';
import { type DeviceFacts, diagLine, type LineAbout } from '../src/render/diagLine';
import { DiagLog } from '../server/diagLog';
// @ts-expect-error a plain script of the deploy, shared with scripts/diag-logs.mjs
import { dashboard, dashboardName, READS, ROW_WIDTHS } from '../server/deploy/diagDashboard.mjs';
import { ask, SOFIA } from './diagFixture';

interface Site {
  branch: string;
  host: string;
  diag?: string;
}
interface Widget {
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  properties: { query?: string; view?: string };
}
const cfg = JSON.parse(readFileSync(new URL('../server/deploy/sites.json', import.meta.url), 'utf8')) as { sites: Site[]; region: string; diagDays: number };

/** A line with every field there is: each object a reading may leave null is given. */
const ABOUT: LineAbout = {
  session: 'abc',
  seq: 3,
  build: 'abcdef123456',
  up: 60,
  name: 'Свет',
  slot: 7,
  shared: true,
  state: 'playing',
  at: { x: 10, y: -20 },
  car: 'm5',
  room: 'shop',
  view: 'shoulder',
  quality: 1,
  steps: 4,
  coarser: 1.2,
  window: '390x844',
};
const KINDS = [...DIAG.kinds.map(([k]) => k), 'other'];
const READING: Required<DiagReading> = {
  seconds: 5,
  fps: 58,
  frameMs: 17,
  worstMs: 40,
  busy: 0.4,
  simMs: 2,
  drawMs: 6,
  stalls: { n: 1, ms: 80 },
  pressure: 'nominal',
  gpu: { busy: 0.3, ms: 5 },
  draws: { calls: 500, triangles: 800000, geometries: 800, textures: 700 },
  memory: { usedMb: 400, limitMb: 4000 },
  deviceGb: 8,
  tiles: { n: 800, mb: 500, maxMb: 800, coarser: 1.2, asked: 3, again: 0.5, loading: 4, parsing: 1 },
  tileCache: { hits: 2, misses: 1, kb: 300 },
  requests: { n: 30, net: 5, kb: 100, kinds: Object.fromEntries(KINDS.map((k) => [k, 1.5])) },
  link: { type: '4g', mbps: 10, rtt: 50 },
  server: { answerMs: 60, gapMs: 120, downKb: 20, upKb: 2 },
};
const DEVICE: Required<DeviceFacts> = {
  kind: 'touch',
  gpu: 'Adreno (TM) 740',
  gpuVendor: 'Qualcomm',
  webgl2: true,
  gpuTimer: false,
  cores: 8,
  memGb: 8,
  screen: '390x844',
  dpr: 3,
  touchPoints: 5,
  mobile: true,
  os: 'Android',
  lang: 'bg-BG',
  tz: 'Europe/Sofia',
  installed: false,
  model: 'SM-S911B',
  osVersion: '14.0.0',
  arch: '',
  browser: 'Chrome 131',
};

const leaves = (o: Record<string, unknown>, at = ''): string[] =>
  Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? leaves(v as Record<string, unknown>, `${at}${k}.`) : [`${at}${k}`]));

describe('the dashboard of the browsers’ lines (server/deploy/diagDashboard.mjs)', () => {
  it('reads only fields a line has, as the server keeps it', async () => {
    const kept: Record<string, unknown>[] = [];
    const log = new DiagLog((l) => kept.push(l), 'main');
    expect(await ask(log, 'POST', '/api/diag', JSON.stringify(diagLine(ABOUT, READING, DEVICE)), SOFIA)).toBe(204);
    const fields = new Set(leaves(kept[0]));
    expect([...(READS as Set<string>)].filter((f) => !fields.has(f))).toEqual([]);
  });

  it('shows every kind of request a browser counts', () => {
    expect(KINDS.filter((k) => !(READS as Set<string>).has(`requests.kinds.${k}`))).toEqual([]);
  });

  it('asks its own group, of the site picked at its top, each widget in the grid and none over another', () => {
    const groups = [...new Set(cfg.sites.map((s) => s.diag).filter((g): g is string => !!g))];
    expect(groups.length).toBeGreaterThan(0);
    expect(Math.max(...(ROW_WIDTHS as number[]))).toBeLessThanOrEqual(24);
    for (const group of groups) {
      const sites = cfg.sites.filter((s) => s.diag === group);
      const body = dashboard({ group, region: cfg.region, days: cfg.diagDays, sites }) as { widgets: Widget[]; variables: { pattern: string; values: { value: string }[] }[] };
      expect(dashboardName(group)).toMatch(/^[A-Za-z0-9_-]{1,255}$/);
      // a line's `site` is its site's branch (DIAG_SITE in server/deploy/deploy.sh)
      const [pick] = body.variables;
      expect(pick.values.map((v) => v.value)).toEqual(sites.map((s) => `site = '${s.branch}'`));
      const taken = new Set<string>();
      for (const w of body.widgets) {
        expect(w.x + w.width).toBeLessThanOrEqual(24);
        for (let x = w.x; x < w.x + w.width; x++)
          for (let y = w.y; y < w.y + w.height; y++) {
            expect(taken.has(`${x},${y}`)).toBe(false);
            taken.add(`${x},${y}`);
          }
        if (w.type !== 'log') continue;
        expect(w.properties.query?.startsWith(`SOURCE '${group}' | `)).toBe(true);
        // the pick replaces the one filter of each query
        expect(w.properties.query?.match(new RegExp(pick.pattern, 'g'))).toHaveLength(1);
        expect(['timeSeries', 'table', 'bar', 'pie']).toContain(w.properties.view);
      }
    }
  });
});
