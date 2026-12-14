const KEY = 'poligona-nights-save-v1';

export interface SaveStats {
  vehiclesStolen: number;
  missionsCompleted: number;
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
  timeOfDay: string;
  muted: boolean;
  savedAt: number;
}

export function emptyStats(): SaveStats {
  return {
    vehiclesStolen: 0, missionsCompleted: 0, distanceDriven: 0,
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
        timeOfDay: data.timeOfDay ?? 'day',
        muted: !!data.muted,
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
