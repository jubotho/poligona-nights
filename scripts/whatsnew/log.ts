import { execFileSync } from 'node:child_process';

/**
 * What's new, read from git: every commit on main is a version, and its message tells
 * the player what changed in lines that begin `Ново:` (short, in Bulgarian; `Ново: -`
 * when another commit tells it), each followed by a line `Подробно:` that tells it whole, for
 * the news outside the game. `.githooks/commit-msg` asks for them. The build puts the
 * versions in the page as the module `virtual:whats-new` (vite.config.ts); the start
 * screen shows the newest (`src/data/whatsNew.ts`).
 */
export interface Version {
  /** The commit's short hash. */
  id: string;
  /** When it was committed, ISO 8601. */
  at: string;
  items: string[];
  /** Each item told whole, in the same order ('' where nothing more was said); absent: none was. */
  more?: string[];
  /** The scene of the picture that goes with it outside the game (`picture.ts`). */
  scene?: string;
}

/** The word a line of what's new begins with. */
export const NEW_LINE = /^Ново:\s*(.*)$/;
/** And the line that tells the one before it whole. */
export const MORE_LINE = /^Подробно:\s*(.*)$/;
/** And the scene of the version's picture. */
export const SCENE_LINE = /^Картинка:\s*(.*)$/;

/** Commits as `git log --format=%h%x1f%cI%x1f%B%x1e` writes them, newest first, into versions (those with something to tell). */
export function parseLog(log: string): Version[] {
  const out: Version[] = [];
  for (const rec of log.split('\x1e')) {
    const [id, at, body] = rec.replace(/^\s+/, '').split('\x1f');
    if (!id || !at || body === undefined) continue;
    const items: string[] = [],
      more: string[] = [];
    let scene = '';
    for (const line of body.split('\n')) {
      scene ||= SCENE_LINE.exec(line.trim())?.[1]?.trim() ?? '';
      const whole = MORE_LINE.exec(line.trim())?.[1]?.trim();
      if (whole && items.length) more[items.length - 1] = whole;
      const text = NEW_LINE.exec(line.trim())?.[1]?.trim();
      if (!text || text === '-' || text === '—') continue;
      items.push(text);
      more.push('');
    }
    if (items.length) out.push({ id, at, items, ...(more.some(Boolean) ? { more } : {}), ...(scene ? { scene } : {}) });
  }
  return out;
}

/** The versions of the checkout at `cwd`, newest first (none when git or its history is not there). */
export function readVersions(cwd: string, commits = 400): Version[] {
  try {
    const log = execFileSync('git', ['log', `-n${commits}`, '--format=%h%x1f%cI%x1f%B%x1e'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return parseLog(log);
  } catch {
    return [];
  }
}
