// Puts a baked wide map (scripts/.cache/map-baked/<name>, from `npm run bake-map -- --area city`)
// in the game server's S3 bucket, under map/<name>; the server brings it down within the
// hour and the sites that play on it start again on it (server/deploy/deploy.sh).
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
// an empty folder would empty the bucket's copy, and the server's with it
if (!existsSync(`${dir}index.json`)) {
  console.error(`${dir} has not been baked here (npm run bake-map -- --area city): nothing pushed`);
  process.exit(1);
}
const { imageryBucket } = JSON.parse(readFileSync(`${root}server/deploy/sites.json`, 'utf8'));
// the cells first, the index last: a server that syncs half-way keeps a whole map (its old index)
for (const args of [
  ['s3', 'sync', '--delete', '--only-show-errors', '--exclude', 'index.json', dir, `s3://${imageryBucket}/map/${area.name}`],
  ['s3', 'cp', '--only-show-errors', `${dir}index.json`, `s3://${imageryBucket}/map/${area.name}/index.json`],
]) {
  const run = spawnSync('aws', args, { stdio: 'inherit', env: { AWS_REGION: 'eu-central-1', ...process.env } });
  if (run.status !== 0) process.exit(run.status ?? 1);
}
console.log(`pushed map ${JSON.parse(readFileSync(`${dir}index.json`, 'utf8')).id} to s3://${imageryBucket}/map/${area.name}`);
