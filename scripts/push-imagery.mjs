// Puts the baked aerial photos (public/imagery, from `npm run fetch-imagery`) in the game
// server's S3 bucket; the server brings them down within the hour (server/deploy/deploy.sh).
// Uses the AWS CLI with your profile: AWS_PROFILE=... npm run push-imagery
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
// an empty folder would empty the bucket, and the server's copy with it
if (!existsSync(`${root}public/imagery/manifest.json`)) {
  console.error('public/imagery has not been baked here (npm run fetch-imagery): nothing pushed');
  process.exit(1);
}
const { imageryBucket } = JSON.parse(readFileSync(`${root}server/deploy/sites.json`, 'utf8'));
const run = spawnSync('aws', ['s3', 'sync', '--delete', '--only-show-errors', `${root}public/imagery/`, `s3://${imageryBucket}/imagery`], {
  stdio: 'inherit',
  env: { AWS_REGION: 'eu-central-1', ...process.env },
});
process.exit(run.status ?? 1);
