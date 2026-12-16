// Prints Caddy's config for every site in sites.json: the page from its branch's last
// build, the tiles (and later the game) from its Node server, the aerial photos from
// the shared data folder. Run by deploy.sh: node caddyfile.mjs sites.json
import { readFileSync } from 'node:fs';

const cfg = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const blocks = cfg.sites.map(
  (s) => `${s.host} {
	encode zstd gzip
	@node path /v1/3dtiles/* /health /api/* /ws /ws/*
	handle @node {
		reverse_proxy 127.0.0.1:${s.port}
	}
	handle /imagery/* {
		root * ${cfg.data}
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
process.stdout.write(blocks.join('\n'));
