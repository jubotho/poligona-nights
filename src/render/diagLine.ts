import type { DeviceKind } from '../core/Device';
import type { GameState } from '../game/types';
import type { DiagReading } from './Diagnostics';

/**
 * The line every browser tells our server of itself (`DiagReport`), as the log keeps it:
 * its fields are what the dashboard reads (server/deploy/diagDashboard.mjs), so they are
 * all named here, and `tests/diagDashboard.test.ts` holds the dashboard to them.
 */

/** What a device tells of itself, once; null where its browser does not tell. */
export interface DeviceFacts {
  kind: DeviceKind;
  /** The GPU by its own name where the browser tells it (Chrome, Safari), else the browser's word for it. */
  gpu: string | null;
  gpuVendor: string | null;
  webgl2: boolean;
  gpuTimer: boolean;
  cores: number | null;
  memGb: number | null;
  screen: string;
  dpr: number;
  touchPoints: number;
  mobile: boolean | null;
  os: string | null;
  lang: string | null;
  tz: string | null;
  installed: boolean;
  /** What only Chrome tells, a moment later (User-Agent Client Hints): the phone's model, the system's version, the browser's. */
  model?: string | null;
  osVersion?: string | null;
  arch?: string | null;
  browser?: string | null;
}

/** Who sends a line and what they are doing in the game. */
export interface LineAbout {
  /** This page's own id: every line of one visit carries it. */
  session: string;
  seq: number;
  build: string;
  /** Seconds since the page opened. */
  up: number;
  name: string | null;
  slot: number;
  shared: boolean;
  state: GameState;
  /** Where the hero is (metres). */
  at: { x: number; y: number };
  car: string | null;
  room: string | null;
  view: string;
  /** The view's quality step (0: the sharpest), of `steps`, and how much coarser Google's city is drawn for its memory. */
  quality: number;
  steps: number;
  coarser: number;
  window: string;
}

/** A reading's numbers as the log keeps them: two decimals are plenty. */
function rounded<T>(v: T): T {
  if (typeof v === 'number') return (Number.isFinite(v) ? Math.round(v * 100) / 100 : null) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, rounded(x)])) as T;
  return v;
}

/** The line of a reading. */
export function diagLine(about: LineAbout, r: DiagReading, device: DeviceFacts): Record<string, unknown> {
  return { v: 1, ...about, ...rounded(r), device };
}
