// Puts a CDN (CloudFront) in front of every site in server/deploy/sites.json that names an
// `origin` (the name the machine itself answers on), as server/deploy/cdnConfig.mjs says:
// the certificate of the site's host, the one cache policy, the distribution. Run it again
// after changing `cdn` or a site's `origin` in sites.json: it only changes what differs.
// It never touches the DNS: it prints the records the names need (the zone is the owner's).
// Uses the AWS CLI with your profile: AWS_PROFILE=... npm run cdn
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { POLICY_NAME, VIEWER_POLICY_NAME, cachePolicy, commentOf, distribution, viewerPolicy } from '../server/deploy/cdnConfig.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const cfg = JSON.parse(readFileSync(`${root}server/deploy/sites.json`, 'utf8'));
const sites = cfg.sites.filter((s) => s.origin);
if (!cfg.cdn || !sites.length) {
  console.error('server/deploy/sites.json has no `cdn` or no site with an `origin`: nothing to do');
  process.exit(1);
}

/** One AWS CLI call; its answer as an object. `--cli-input-json`-style bodies go in as `file:///dev/stdin`. */
const aws = (args, input) => {
  const r = spawnSync('aws', [...args, '--output', 'json'], { input, encoding: 'utf8', maxBuffer: 64 << 20 });
  if (r.status !== 0) {
    console.error(`aws ${args.slice(0, 2).join(' ')} failed:\n${r.stderr}`);
    process.exit(1);
  }
  return r.stdout.trim() ? JSON.parse(r.stdout) : {};
};
const cf = (args, input) => aws(['cloudfront', ...args], input);
/** A certificate CloudFront uses lives in us-east-1, wherever the machine is. */
const acm = (args) => aws(['acm', '--region', 'us-east-1', ...args]);
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** The host's certificate: asked for when there is none. Its arn once issued, else null (and the record it waits for is printed). */
async function certificateOf(host) {
  const list = acm(['list-certificates', '--certificate-statuses', 'ISSUED', 'PENDING_VALIDATION']).CertificateSummaryList ?? [];
  let arn = list.find((c) => c.DomainName === host)?.CertificateArn;
  if (!arn) {
    arn = acm(['request-certificate', '--domain-name', host, '--validation-method', 'DNS', '--idempotency-token', host.replace(/[^a-z0-9]/gi, '').slice(0, 32)]).CertificateArn;
    console.log(`${host}: asked for a certificate`);
  }
  for (let i = 0; i < 10; i++) {
    const c = acm(['describe-certificate', '--certificate-arn', arn]).Certificate;
    if (c.Status === 'ISSUED') return arn;
    const rec = c.DomainValidationOptions?.[0]?.ResourceRecord;
    if (rec) {
      console.log(`${host}: its certificate waits for this DNS record (then run this again):\n  ${rec.Name}  ${rec.Type}  ${rec.Value}`);
      return null;
    }
    await pause(3000);
  }
  console.log(`${host}: the certificate has no validation record yet: run this again in a minute`);
  return null;
}

/** The one cache policy, made or brought up to date; its id. */
function keepPolicy() {
  const want = cachePolicy(cfg.cdn);
  const have = (cf(['list-cache-policies', '--type', 'custom']).CachePolicyList?.Items ?? []).find((p) => p.CachePolicy.CachePolicyConfig.Name === POLICY_NAME);
  if (!have) {
    const made = cf(['create-cache-policy', '--cache-policy-config', 'file:///dev/stdin'], JSON.stringify(want));
    console.log(`cache policy ${POLICY_NAME}: made`);
    return made.CachePolicy.Id;
  }
  const id = have.CachePolicy.Id;
  const now = cf(['get-cache-policy-config', '--id', id]);
  if (!same({ ...now.CachePolicyConfig, ...want }, now.CachePolicyConfig)) {
    cf(['update-cache-policy', '--id', id, '--if-match', now.ETag, '--cache-policy-config', 'file:///dev/stdin'], JSON.stringify(want));
    console.log(`cache policy ${POLICY_NAME}: brought up to date`);
  }
  return id;
}

/** The policy that passes the viewer on (`/api/diag`), made or brought up to date; its id. */
function viewerPolicyId() {
  const want = viewerPolicy();
  const have = (cf(['list-origin-request-policies', '--type', 'custom']).OriginRequestPolicyList?.Items ?? []).find((p) => p.OriginRequestPolicy.OriginRequestPolicyConfig.Name === VIEWER_POLICY_NAME);
  if (!have) {
    const made = cf(['create-origin-request-policy', '--origin-request-policy-config', 'file:///dev/stdin'], JSON.stringify(want));
    console.log(`origin request policy ${VIEWER_POLICY_NAME}: made`);
    return made.OriginRequestPolicy.Id;
  }
  const id = have.OriginRequestPolicy.Id;
  const now = cf(['get-origin-request-policy-config', '--id', id]);
  if (JSON.stringify(now.OriginRequestPolicyConfig.HeadersConfig) !== JSON.stringify(want.HeadersConfig) || now.OriginRequestPolicyConfig.Comment !== want.Comment) {
    cf(['update-origin-request-policy', '--id', id, '--if-match', now.ETag, '--origin-request-policy-config', 'file:///dev/stdin'], JSON.stringify(want));
    console.log(`origin request policy ${VIEWER_POLICY_NAME}: brought up to date`);
  }
  return id;
}

/** A policy AWS keeps for everyone, by its name. */
const managed = (list, key, name) => {
  const items = cf([list, '--type', 'managed'])[`${key}List`]?.Items ?? [];
  const found = items.find((p) => p[key][`${key}Config`].Name === name);
  if (!found) {
    console.error(`AWS has no managed policy named ${name}`);
    process.exit(1);
  }
  return found[key].Id;
};

const ids = {
  keep: keepPolicy(),
  through: managed('list-cache-policies', 'CachePolicy', 'Managed-CachingDisabled'),
  forward: managed('list-origin-request-policies', 'OriginRequestPolicy', 'Managed-AllViewerExceptHostHeader'),
  viewer: viewerPolicyId(),
};

for (const site of sites) {
  const certificate = await certificateOf(site.host);
  if (!certificate) continue;
  const all = cf(['list-distributions']).DistributionList?.Items ?? [];
  const have = all.find((d) => d.Comment === commentOf(site));
  let domain, status;
  if (!have) {
    const made = cf(['create-distribution', '--distribution-config', 'file:///dev/stdin'], JSON.stringify(distribution(site, cfg.cdn, { ...ids, certificate }))).Distribution;
    ({ DomainName: domain, Status: status } = made);
    console.log(`${site.host}: distribution ${made.Id} made`);
  } else {
    const now = cf(['get-distribution-config', '--id', have.Id]);
    const want = distribution(site, cfg.cdn, { ...ids, certificate }, now.DistributionConfig);
    // AWS fills in what we leave unsaid: compare only what we do say
    const said = (c) => JSON.stringify([c.Comment, c.Enabled, c.Aliases.Items, c.PriceClass, c.HttpVersion, c.IsIPV6Enabled,
      c.Origins.Items.map((o) => [o.Id, o.DomainName, o.CustomOriginConfig?.OriginProtocolPolicy, o.CustomOriginConfig?.OriginReadTimeout]),
      [c.DefaultCacheBehavior, ...(c.CacheBehaviors.Items ?? [])].map((b) => [b.PathPattern, b.CachePolicyId, b.OriginRequestPolicyId, b.ViewerProtocolPolicy, b.Compress, b.AllowedMethods.Items]),
      (c.CustomErrorResponses.Items ?? []).map((e) => [e.ErrorCode, e.ErrorCachingMinTTL]), c.ViewerCertificate.ACMCertificateArn]);
    if (said(want) !== said(now.DistributionConfig)) {
      cf(['update-distribution', '--id', have.Id, '--if-match', now.ETag, '--distribution-config', 'file:///dev/stdin'], JSON.stringify(want));
      console.log(`${site.host}: distribution ${have.Id} brought up to date`);
    }
    ({ DomainName: domain, Status: status } = cf(['get-distribution', '--id', have.Id]).Distribution);
  }
  console.log(
    `${site.host}: ${domain} (${status === 'Deployed' ? 'deployed' : 'being deployed: a few minutes'})\n` +
      `  the machine must answer on ${site.origin}: an A record to its address\n` +
      `  the host goes to the CDN: ${site.host} A (alias) -> ${domain}  [hosted zone Z2FDTNDATAQYW2, CloudFront's]`,
  );
}
