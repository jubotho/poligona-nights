import type { GarageCar } from '../game/Garage';

const KEY = 'poligona-nights-save-v1';

export interface SaveStats {
  vehiclesStolen: number;
  missionsCompleted: number;
  /** Jobs done for people met on the street. */
  jobsCompleted: number;
  distanceDriven: number;
  /** Times a crash put the player in hospital. */
  timesWipedOut: number;
  timesArrested: number;
  playTime: number;
  cashEarned: number;
}

export interface SaveData {
  version: 1;
  cash: number;
  completedQuests: string[];
  flags: Record<string, string | number | boolean>;
  stats: SaveStats;
  /** The hour of the day (0–24); older saves have none. */
  hour?: number;
  /** Midnights passed (the clock's `day`). */
  day?: number;
  muted: boolean;
  /** The cars the player bought, where they were left. */
  garage: GarageCar[];
  savedAt: number;
}

export function emptyStats(): SaveStats {
  return {
    vehiclesStolen: 0, missionsCompleted: 0, jobsCompleted: 0, distanceDriven: 0,
    timesWipedOut: 0, timesArrested: 0, playTime: 0, cashEarned: 0,
  };
}

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null; // private mode / blocked storage
  }
}

/** localStorage persistence of progress: cash, completed quests, stats. */
export const SaveSystem = {
  load(): SaveData | null {
    try {
      const raw = storage()?.getItem(KEY);
      if (!raw) return null;
      const data = JSON.parse(raw) as Partial<SaveData>;
      if (data.version !== 1 || typeof data.cash !== 'number') return null;
      return {
        version: 1,
        cash: data.cash,
        completedQuests: Array.isArray(data.completedQuests) ? data.completedQuests : [],
        flags: data.flags ?? {},
        stats: { ...emptyStats(), ...(data.stats ?? {}) },
        ...(typeof data.hour === 'number' && Number.isFinite(data.hour) ? { hour: data.hour } : {}),
        ...(typeof data.day === 'number' && Number.isFinite(data.day) ? { day: data.day } : {}),
        muted: !!data.muted,
        garage: Array.isArray(data.garage) ? data.garage : [],
        savedAt: data.savedAt ?? 0,
      };
    } catch {
      return null;
    }
  },
  save(data: Omit<SaveData, 'version' | 'savedAt'>): boolean {
    try {
      storage()?.setItem(KEY, JSON.stringify({ ...data, version: 1, savedAt: Date.now() } satisfies SaveData));
      return true;
    } catch {
      return false;
    }
  },
  exists(): boolean {
    return this.load() !== null;
  },
  clear(): void {
    try {
      storage()?.removeItem(KEY);
    } catch {
      /* ignore */
    }
  },
};
