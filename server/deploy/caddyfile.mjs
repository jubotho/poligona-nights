// Prints Caddy's config for every site in sites.json: the page from its branch's last
// build, the tiles, the places (and later the game) from its Node server, the aerial
// photos and the place photos from the shared data folder; a site answers on its host and its aliases. Each redirect
// sends a host for good to another, keeping the path. Run by deploy.sh:
//   node caddyfile.mjs sites.json
import { readFileSync } from 'node:fs';

const cfg = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const blocks = cfg.sites.map(
  (s) => `${[s.host, ...(s.aliases ?? [])].join(', ')} {
	encode zstd gzip
	@node path /v1/3dtiles/* /health /api/* /ws /ws/*
	handle @node {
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
