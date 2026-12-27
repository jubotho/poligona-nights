// Prints Caddy's config for every site in sites.json: the page from its branch's last
// build, the tiles, the places (and later the game) from its Node server, the aerial
// photos, the place photos and the car radio's music from the shared data folder; a site answers on its host and its
// aliases, or, with a CDN in front of it (`origin`: cdnConfig.mjs), on that name in place of
// its host: the host is then the CDN's, and what the CDN may keep is said here, in
// Cache-Control (`s-maxage` is for the CDN alone); a file named by its content's hash
// (hashed.mjs) is kept for good by both; a kind of file that shrinks well but that Caddy
// does not know for text (squeezed.mjs) is sent compressed like the text is. Each redirect
// sends a host for good to another, keeping the path. A site with a `filesPort` has a process
// of its own for the tiles, the places and the map (server/files.ts): those go there, and to
// the world's process while that one is down or not started yet. Run by deploy.sh:
//   node caddyfile.mjs sites.json
//
// A name the DNS says does not exist (a site or an origin listed before its name was made)
// is left out: Caddy could get no certificate for it and would ask less and less often.
// deploy.sh runs this every minute, so the name joins soon after it appears. Only
// a plain "no such name" leaves a name out: a resolver that fails or is slow never does.
import { readFileSync } from 'node:fs';
import { Resolver } from 'node:dns/promises';
import { addressesOf, maxSeconds } from './cdnConfig.mjs';
import { FOR_GOOD, HASHED } from './hashed.mjs';
import { SQUEEZED } from './squeezed.mjs';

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
  const names = [];
  for (const name of addressesOf(s)) {
    if (await named(name)) names.push(name);
    else process.stderr.write(`${name} is not in the DNS yet: left out of Caddy until it is\n`);
  }
  if (names.length) sites.push({ ...s, names });
}
// the photos change only when they are baked again: the CDN may keep them as long as it keeps anything
const cdnKeeps = cfg.cdn ? `public, s-maxage=${maxSeconds(cfg.cdn)}` : '';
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
// a kind of file Caddy would send as it is (squeezed.mjs): compressed whenever the whole file is the answer, as
// hard as gzip can (Caddy's usual level left the hero's body 184 KB, gzip's best makes it about 155): the CDN
// asks once and keeps what it gets
const squeezed = SQUEEZED.map((ext) => `*.${ext}`).join(' ');
const blocks = sites.map(
  (s) => `${s.names.join(', ')} {
	encode zstd gzip
	@squeezed path ${squeezed}
	encode @squeezed {
		zstd
		gzip 9
		match {
			status 200
		}
	}
${files(s)}	handle @node {
		reverse_proxy 127.0.0.1:${s.port}
	}
	handle /imagery/* {
		root * ${cfg.data}
${cdnKeeps ? `		@photos {
			not path /imagery/manifest.json
			file
		}
		header @photos Cache-Control "${cdnKeeps}"
		header /imagery/manifest.json Cache-Control "no-cache"
` : ''}		file_server
	}
	handle /radio/* {
		root * ${cfg.data}
		@music file
		header @music Cache-Control "${FOR_GOOD}"
		file_server
	}
	handle /photos/* {
		root * ${cfg.data}
		@kept file
		header @kept Cache-Control "public, max-age=2592000"
		file_server
	}
	handle /assets/* {
		root * /opt/poligona/sites/${s.branch}/current/site
		header Cache-Control "${FOR_GOOD}"
		file_server
	}
	handle {
		root * /opt/poligona/sites/${s.branch}/current/site
		@page path / /index.html /google-tiles-sw.js /manifest.webmanifest
		header @page Cache-Control "no-cache"
		@hashed {
			path_regexp ${HASHED.source}
			file
		}
		header @hashed Cache-Control "${FOR_GOOD}"
		try_files {path} /index.html
		file_server
	}
}
`,
);
for (const r of cfg.redirects ?? []) blocks.push(`${r.from} {\n\tredir https://${r.to}{uri} permanent\n}\n`);
process.stdout.write(blocks.join('\n'));
