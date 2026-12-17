// Puts a baked wide map (scripts/.cache/map-baked/<name>, from `npm run bake-map -- --area city`)
// in the game server's S3 bucket: its files under map/<name>/<the bake's id>/, then
// map/<name>/current, which names that id. The machine sees the new name within a minute,
// brings that bake down whole, and only then switches the sites that play on it over
// (server/deploy/deploy.sh), so a site never serves half of a map.
// Uses the AWS CLI with your profile: AWS_PROFILE=... npm run push-map
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const area = JSON.parse(readFileSync(`${root}src/data/mapArea.json`, 'utf8')).city;
if (!area?.name) {
  console.error('src/data/mapArea.json names no wide area (`city`): nothing pushed');
  process.exit(1);
}
const dir = `${root}scripts/.cache/map-baked/${area.name}/`;
if (!existsSync(`${dir}index.json`)) {
  console.error(`${dir} has not been baked here (npm run bake-map -- --area city): nothing pushed`);
  process.exit(1);
}
const { id } = JSON.parse(readFileSync(`${dir}index.json`, 'utf8'));
if (!/^[a-f0-9]{6,32}$/.test(id ?? '')) {
  console.error(`${dir}index.json has no id: nothing pushed`);
  process.exit(1);
}
const { imageryBucket } = JSON.parse(readFileSync(`${root}server/deploy/sites.json`, 'utf8'));
const at = `s3://${imageryBucket}/map/${area.name}`;
const aws = (args, input) => spawnSync('aws', args, { stdio: [input === undefined ? 'inherit' : 'pipe', 'pipe', 'inherit'], input, encoding: 'utf8', env: { AWS_REGION: 'eu-central-1', ...process.env } });
const must = (run) => {
  if (run.status !== 0) process.exit(run.status ?? 1);
  return run.stdout;
};
must(aws(['s3', 'sync', '--only-show-errors', '--content-type', 'application/json', dir, `${at}/${id}`]));
must(aws(['s3', 'cp', '--only-show-errors', '--content-type', 'text/plain', '-', `${at}/current`], id));
// the bakes before the last one are of no more use
const kept = new Set([id]);
const listed = must(aws(['s3', 'ls', `${at}/`]));
for (const line of listed.split('\n')) {
  const old = /^\s*PRE ([a-f0-9]{6,32})\/$/.exec(line)?.[1];
  if (old && !kept.has(old)) must(aws(['s3', 'rm', '--recursive', '--only-show-errors', `${at}/${old}`]));
}
console.log(`pushed map ${id} to ${at}`);
