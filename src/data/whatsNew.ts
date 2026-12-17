import FROM_GIT from 'virtual:whats-new';

/**
 * "What's new" on the start screen: the newest versions and what each brought, in short
 * Bulgarian lines. Every commit on main is a version; it tells what it brought in its
 * message, in lines that begin `Ново:` (scripts/whatsnew/log.ts reads them out of git
 * when the page is built; `.githooks/commit-msg` asks for them). `EARLIER` holds the
 * versions from before commits told it.
 */
export interface Version {
  id: string;
  /** When, ISO 8601. */
  at: string;
  items: string[];
}

export const WHATS_NEW = {
  /** How many versions the start screen lists. */
  shown: 5,
  /** The longest line a version may tell (the hook and a test hold it). */
  maxLine: 70,
};

/** Versions from before commits carried their `Ново:` lines. */
export const EARLIER: Version[] = [
  { id: 'e8780f3', at: '2026-12-17T22:10:17+02:00', items: ['Сиви стрелки сочат към другите играчи, с името им.'] },
  { id: '0135d9d', at: '2026-12-17T22:05:51+02:00', items: ['В кола полицията те арестува по-бавно.'] },
  { id: '15567fa', at: '2026-12-17T22:01:14+02:00', items: ['Колите на задна скорост са два пъти по-бързи.'] },
  { id: '49bd5c8', at: '2026-12-17T20:46:37+02:00', items: ['При удар от колите падат брони, капаци и врати.'] },
  { id: 'ae93e06', at: '2026-12-17T20:44:13+02:00', items: ['Колите наоколо се чуват със своя двигател.', 'Полицията свири с нови сирени.'] },
];

/** The newest `WHATS_NEW.shown` versions, newest first. */
export function latestVersions(fromGit: Version[] = FROM_GIT): Version[] {
  const seen = new Set<string>();
  const all = [...fromGit, ...EARLIER].filter((v) => !seen.has(v.id) && !!seen.add(v.id));
  all.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return all.slice(0, WHATS_NEW.shown);
}
