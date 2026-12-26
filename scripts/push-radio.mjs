// Puts the car radio's music (public/radio, from `npm run build-radio`) in the game server's
// S3 bucket; the server brings it down within the hour (server/deploy/deploy.sh). Nothing is
// deleted there: a site still on an older cut goes on playing it (each piece is named by its
// content). Uses the AWS CLI with your profile: AWS_PROFILE=... npm run push-radio
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const { tracks } = JSON.parse(readFileSync(`${root}src/data/radioBanks.json`, 'utf8'));
const lacking = Object.values(tracks).flatMap((t) => t.files.filter((f) => !existsSync(`${root}public/${f}`)));
if (lacking.length) {
  console.error(`${lacking.length} pieces are not on this machine (npm run build-radio): nothing pushed`);
  process.exit(1);
}
const { imageryBucket } = JSON.parse(readFileSync(`${root}server/deploy/sites.json`, 'utf8'));
const run = spawnSync('aws', ['s3', 'sync', '--only-show-errors', '--exclude', '*', '--include', '*.mp3', `${root}public/radio/`, `s3://${imageryBucket}/radio`], {
  stdio: 'inherit',
  env: { AWS_REGION: 'eu-central-1', ...process.env },
});
process.exit(run.status ?? 1);
