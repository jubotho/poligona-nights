// Makes the DynamoDB table of the players each site in server/deploy/sites.json remembers
// (a site's `players`), in `region`, and lets the machine's role (`machineRole`) read and
// write it, and nothing else: server/playerStores.ts. A table is paid by the request (a
// few cents a month for us), kept from being deleted by accident, and can be put back to
// any second of the last 35 days; a guest's row goes by itself once its `expires` is past.
// Run it again after adding a site's `players`: it only does what is missing.
// Uses the AWS CLI with your profile: AWS_PROFILE=poligona npm run players-table
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const cfg = JSON.parse(readFileSync(`${root}server/deploy/sites.json`, 'utf8'));
const tables = [...new Set(cfg.sites.map((s) => s.players).filter(Boolean))];
const region = cfg.region ?? 'eu-central-1';
if (!tables.length || !cfg.machineRole) {
  console.error('server/deploy/sites.json names no site with `players`, or no `machineRole`: nothing to do');
  process.exit(1);
}
/** The policy on the machine's role that lets it at the tables (its other policies are left alone). */
const POLICY = 'poligona-game-players';

/** One AWS CLI call; its answer as an object, or null when it failed and `mayFail`. */
const aws = (args, mayFail = false) => {
  const r = spawnSync('aws', [...args, '--output', 'json'], { encoding: 'utf8', maxBuffer: 16 << 20 });
  if (r.status !== 0) {
    if (mayFail) return null;
    console.error(`aws ${args.slice(0, 2).join(' ')} failed:\n${r.stderr}`);
    process.exit(1);
  }
  return r.stdout.trim() ? JSON.parse(r.stdout) : {};
};
const db = (args, mayFail) => aws(['dynamodb', '--region', region, ...args], mayFail);

const account = aws(['sts', 'get-caller-identity']).Account;
for (const table of tables) {
  if (db(['describe-table', '--table-name', table], true)) console.log(`${table}: there`);
  else {
    db([
      'create-table', '--table-name', table,
      '--attribute-definitions', 'AttributeName=key,AttributeType=S',
      '--key-schema', 'AttributeName=key,KeyType=HASH',
      '--billing-mode', 'PAY_PER_REQUEST',
      '--deletion-protection-enabled',
      '--tags', 'Key=project,Value=poligona',
    ]);
    db(['wait', 'table-exists', '--table-name', table]);
    console.log(`${table}: made`);
  }
  // a guest's row goes once its `expires` is past (server/players.ts, `PLAYERS.guest`)
  const ttl = db(['describe-time-to-live', '--table-name', table]).TimeToLiveDescription;
  if (ttl?.TimeToLiveStatus !== 'ENABLED' && ttl?.TimeToLiveStatus !== 'ENABLING') {
    db(['update-time-to-live', '--table-name', table, '--time-to-live-specification', 'Enabled=true,AttributeName=expires']);
    console.log(`${table}: rows past their \`expires\` are taken away`);
  }
  const backups = db(['describe-continuous-backups', '--table-name', table]).ContinuousBackupsDescription;
  if (backups?.PointInTimeRecoveryDescription?.PointInTimeRecoveryStatus !== 'ENABLED') {
    db(['update-continuous-backups', '--table-name', table, '--point-in-time-recovery-specification', 'PointInTimeRecoveryEnabled=true']);
    console.log(`${table}: point-in-time recovery on`);
  }
}
const policy = {
  Version: '2012-10-17',
  Statement: [
    {
      Effect: 'Allow',
      Action: ['dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:UpdateItem'],
      Resource: tables.map((t) => `arn:aws:dynamodb:${region}:${account}:table/${t}`),
    },
  ],
};
aws(['iam', 'put-role-policy', '--role-name', cfg.machineRole, '--policy-name', POLICY, '--policy-document', JSON.stringify(policy)]);
console.log(`${cfg.machineRole}: may read and write ${tables.join(', ')} (${POLICY})`);
