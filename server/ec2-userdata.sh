#!/bin/bash
# First boot of the Poligona Nights game server: Node for the rooms, Caddy for https/wss.
# Then, once: CONTROL_BRANCH=main bash server/deploy/install.sh (systemd units, deploy timer).
set -euxo pipefail
dnf install -y nodejs22 git || dnf install -y nodejs20 git
ln -sf "$(ls /usr/bin/node-2* /usr/bin/node 2>/dev/null | head -1)" /usr/local/bin/node || true

useradd --system --home /var/lib/caddy --create-home --shell /sbin/nologin caddy || true
useradd --system --home /opt/poligona --create-home --shell /sbin/nologin poligona || true
curl -fsSL -o /usr/local/bin/caddy "https://caddyserver.com/api/download?os=linux&arch=arm64"
chmod 755 /usr/local/bin/caddy
setcap cap_net_bind_service=+ep /usr/local/bin/caddy

mkdir -p /etc/caddy
cat > /etc/caddy/Caddyfile <<'EOF'
poligona.signalr.org {
	encode gzip
	handle /health {
		respond "ok" 200
	}
	handle {
		reverse_proxy 127.0.0.1:8080
	}
}
EOF

cat > /etc/systemd/system/caddy.service <<'EOF'
[Unit]
Description=Caddy (https and wss for the game server)
After=network-online.target
Wants=network-online.target

[Service]
User=caddy
Group=caddy
ExecStart=/usr/local/bin/caddy run --environ --config /etc/caddy/Caddyfile
ExecReload=/usr/local/bin/caddy reload --config /etc/caddy/Caddyfile --force
Restart=on-failure
AmbientCapabilities=CAP_NET_BIND_SERVICE
LimitNOFILE=1048576

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now caddy
