/**
 * Gives a player who forgot their password a new one (the owner's way: there is no e-mail):
 * their progress stays, every device their name knew is forgotten, and only the new password
 * lets them in (`Players.setPassword`, `server/players.ts`).
 *
 *   AWS_PROFILE=poligona npm run player-password -- <name> <password>            the site `main`'s table
 *   AWS_PROFILE=poligona npm run player-password -- <name> <password> --site X   another site's (`players` in sites.json)
 *   npm run player-password -- <name> <password> --dir server/.cache/players     a folder (development)
 *
 * A site with no table keeps its players in a folder on the machine: run it there, with --dir.
 */
import { readFileSync } from 'node:fs';
import { isPassword, weakPassword } from '../../src/net/names';
import { DynamoStore, FileStore } from '../../server/playerStores';
import { Players } from '../../server/players';

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return undefined;
  const value = args[i + 1];
  args.splice(i, 2);
  return value;
};
const site = flag('site') ?? 'main';
const dir = flag('dir');
const [name, password] = args;
if (!name || !password) {
  console.error('npm run player-password -- <name> <password> [--site <branch> | --dir <folder>]');
  process.exit(1);
}
if (!isPassword(password) || weakPassword(password, name)) {
  console.error(`"${password}" is no password a player may have: 6 to 12 small Latin letters and digits, not one anyone would try first`);
  process.exit(1);
}
// run by npm from the checkout (the script itself is built into scripts/.cache)
const sites = JSON.parse(readFileSync('server/deploy/sites.json', 'utf8')) as { region?: string; sites: { branch: string; players?: string }[] };
const table = dir ? undefined : sites.sites.find((s) => s.branch === site)?.players;
if (!dir && !table) {
  console.error(`the site "${site}" keeps no table of players (sites.json): run this on the machine with --dir`);
  process.exit(1);
}
const store = dir ? new FileStore(dir) : new DynamoStore(table!, sites.region ?? 'eu-central-1');
const done = await new Players(store).setPassword(name, password);
if (!done) {
  console.error(`no player "${name}" in ${store.label}`);
  process.exit(1);
}
console.log(`"${name}" has a new password in ${store.label}: every device of theirs asks for it once`);
