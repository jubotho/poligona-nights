// Prints Caddy's config for every site in sites.json: the page from its branch's last
// build, the tiles, the places (and later the game) from its Node server, the aerial
// photos and the place photos from the shared data folder; a site answers on its host and its aliases. Each redirect
// sends a host for good to another, keeping the path. A site with a `filesPort` has a process
// of its own for the tiles, the places and the map (server/files.ts): those go there, and to
// the world's process while that one is down or not started yet. Run by deploy.sh:
//   node caddyfile.mjs sites.json
//
// A site whose name the DNS says does not exist (a site listed before its name was made)
// is left out: Caddy could get no certificate for it and would ask less and less often.
// deploy.sh runs this every minute, so the site joins soon after the name appears. Only
// a plain "no such name" leaves a site out: a resolver that fails or is slow never does.
import { readFileSync } from 'node:fs';
import { Resolver } from 'node:dns/promises';

const cfg = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const dns = new Resolver({ timeout: 2000, tries: 2 });
const named = async (host) => {
  for (const ask of [() => dns.resolve4(host), () => dns.resolve6(host), () => dns.resolveCname(host)]) {
    try {
      await ask();
      return true;
    } catch (err) {
      // no such name, or no record of this kind: try the next kind; anything else is not an answer
      if (err?.code !== 'ENOTFOUND' && err?.code !== 'ENODATA') return true;
    }
  }
  return false;
};
const sites = [];
for (const s of cfg.sites) {
  if (await named(s.host)) sites.push(s);
  else process.stderr.write(`${s.host} is not in the DNS yet: left out of Caddy until it is\n`);
}
const files = (s) =>
  s.filesPort
    ? `	@files path /v1/3dtiles/* /api/*
	handle @files {
		reverse_proxy 127.0.0.1:${s.filesPort} 127.0.0.1:${s.port} {
			lb_policy first
			lb_try_duration 2s
			fail_duration 5s
		}
	}
	@node path /health /ws /ws/*
`
    : `	@node path /v1/3dtiles/* /health /api/* /ws /ws/*
`;
const blocks = sites.map(
  (s) => `${[s.host, ...(s.aliases ?? [])].join(', ')} {
	encode zstd gzip
${files(s)}	handle @node {
		reverse_proxy 127.0.0.1:${s.port}
	}
	handle /imagery/* {
		root * ${cfg.data}
		file_server
	}
	handle /photos/* {
		root * ${cfg.data}
		header Cache-Control "public, max-age=2592000"
		file_server
	}
	handle /assets/* {
		root * /opt/poligona/sites/${s.branch}/current/site
		header Cache-Control "public, max-age=31536000, immutable"
		file_server
	}
	handle {
		root * /opt/poligona/sites/${s.branch}/current/site
		@page path / /index.html /google-tiles-sw.js /manifest.webmanifest
		header @page Cache-Control "no-cache"
		try_files {path} /index.html
		file_server
	}
}
`,
);
for (const r of cfg.redirects ?? []) blocks.push(`${r.from} {\n\tredir https://${r.to}{uri} permanent\n}\n`);
process.stdout.write(blocks.join('\n'));
