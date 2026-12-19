// Makes the CloudWatch Logs groups the browsers' lines of themselves go to (a site's `diag`
// in server/deploy/sites.json: server/diagLog.ts), in `region`, keeping a line `diagDays`
// days, lets the machine's role (`machineRole`) write to them, and nothing else, and puts
// each group's dashboard (server/deploy/diagDashboard.mjs: `poligona-diag` for
// `/poligona/diag`). Paid by what is written (about two kilobytes a player every five
// seconds) and kept, and by what the dashboard reads when it is opened. Run it again after
// adding a site's `diag`, changing the days or the dashboard: it only does what is missing,
// and puts the dashboard as the code has it.
// Uses the AWS CLI with your profile: AWS_PROFILE=poligona npm run diag-logs
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dashboard, dashboardName } from '../server/deploy/diagDashboard.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const cfg = JSON.parse(readFileSync(`${root}server/deploy/sites.json`, 'utf8'));
const groups = [...new Set(cfg.sites.map((s) => s.diag).filter(Boolean))];
const region = cfg.region ?? 'eu-central-1';
const days = cfg.diagDays ?? 30;
if (!groups.length || !cfg.machineRole) {
  console.error('server/deploy/sites.json names no site with `diag`, or no `machineRole`: nothing to do');
  process.exit(1);
}
/** The policy on the machine's role that lets it write the lines (its other policies are left alone). */
const POLICY = 'poligona-game-diag';

/** One AWS CLI call; its answer as an object. */
const aws = (args) => {
  const r = spawnSync('aws', [...args, '--output', 'json'], { encoding: 'utf8', maxBuffer: 16 << 20 });
  if (r.status !== 0) {
    console.error(`aws ${args.slice(0, 2).join(' ')} failed:\n${r.stderr}`);
    process.exit(1);
  }
  return r.stdout.trim() ? JSON.parse(r.stdout) : {};
};
const logs = (args) => aws(['logs', '--region', region, ...args]);

const account = aws(['sts', 'get-caller-identity']).Account;
for (const group of groups) {
  const have = (logs(['describe-log-groups', '--log-group-name-prefix', group]).logGroups ?? []).find((g) => g.logGroupName === group);
  if (!have) {
    logs(['create-log-group', '--log-group-name', group, '--tags', 'project=poligona']);
    console.log(`${group}: made`);
  } else console.log(`${group}: there`);
  if (have?.retentionInDays !== days) {
    logs(['put-retention-policy', '--log-group-name', group, '--retention-in-days', String(days)]);
    console.log(`${group}: lines kept ${days} days`);
  }
}
const policy = {
  Version: '2012-10-17',
  Statement: [
    {
      Effect: 'Allow',
      Action: ['logs:CreateLogStream', 'logs:PutLogEvents'],
      Resource: groups.map((g) => `arn:aws:logs:${region}:${account}:log-group:${g}:*`),
    },
  ],
};
aws(['iam', 'put-role-policy', '--role-name', cfg.machineRole, '--policy-name', POLICY, '--policy-document', JSON.stringify(policy)]);
console.log(`${cfg.machineRole}: may write to ${groups.join(', ')} (${POLICY})`);
for (const group of groups) {
  const name = dashboardName(group);
  const body = dashboard({ group, region, days, sites: cfg.sites.filter((s) => s.diag === group) });
  const put = aws(['cloudwatch', 'put-dashboard', '--region', region, '--dashboard-name', name, '--dashboard-body', JSON.stringify(body)]);
  for (const m of put.DashboardValidationMessages ?? []) console.warn(`${name}: ${m.DataPath}: ${m.Message}`);
  console.log(`${name}: https://${region}.console.aws.amazon.com/cloudwatch/home?region=${region}#dashboards/dashboard/${name}`);
}
