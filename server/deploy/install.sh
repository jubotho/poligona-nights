#!/bin/bash
# Once, as root, on a machine first booted with server/ec2-userdata.sh: the users
# (`poligona` runs the servers, `poligona-build` builds the branches), the folders, swap
# for the builds, the systemd units, and the deploy timer. Safe to run again.
#   CONTROL_BRANCH=main bash install.sh     (the branch whose sites.json lists the sites)
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
CONTROL_BRANCH=${CONTROL_BRANCH:-main}

# libwebp-tools: cwebp, which the places import resizes the place photos with
dnf install -y -q jq git libwebp-tools
id poligona >/dev/null 2>&1 || useradd --system --home /opt/poligona --create-home --shell /sbin/nologin poligona
id poligona-build >/dev/null 2>&1 || useradd --system --home /var/lib/poligona-build --create-home --shell /sbin/nologin poligona-build
# /opt/poligona is root's: the servers' user may read it, not write it
chown root:root /opt/poligona && chmod 755 /opt/poligona
install -d -o poligona-build -g poligona-build /opt/poligona/sites
install -d -m 755 /etc/poligona

# a build of three.js wants more than the 2 GB a t4g.small has
if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# the control branch's checkout, where deploy.sh and sites.json are read from: root's
if [ ! -d /opt/poligona/control/.git ]; then
  git clone --quiet --branch "$CONTROL_BRANCH" --single-branch "$(jq -r .repo "$HERE/sites.json")" /opt/poligona/control
fi
printf 'CONTROL_BRANCH=%s\n' "$CONTROL_BRANCH" > /etc/poligona/deploy.env

cat > /etc/systemd/system/poligona@.service <<'EOF'
[Unit]
Description=Poligona Nights server (%i)
After=network-online.target
Wants=network-online.target

[Service]
User=poligona
Group=poligona
EnvironmentFile=/etc/poligona/%i.env
EnvironmentFile=-/etc/poligona/secrets.env
Environment=TILES_CACHE_DIR=/var/lib/poligona/tiles
Environment=NODE_ENV=production
ExecStart=/usr/bin/env node $NODE_FLAGS /opt/poligona/sites/%i/current/server/main.js
Restart=always
RestartSec=2

[Install]
WantedBy=multi-user.target
EOF

cat > /etc/systemd/system/poligona-deploy.service <<'EOF'
[Unit]
Description=Poligona Nights: build and run what changed on GitHub
After=network-online.target

[Service]
Type=oneshot
EnvironmentFile=-/etc/poligona/deploy.env
ExecStart=/bin/bash /opt/poligona/control/server/deploy/deploy.sh
TimeoutStartSec=30min
EOF

cat > /etc/systemd/system/poligona-deploy.timer <<'EOF'
[Unit]
Description=Poligona Nights: look for new commits every minute

[Timer]
OnBootSec=1min
OnUnitInactiveSec=1min

[Install]
WantedBy=timers.target
EOF

# the places import once a month, within Google's free calls only (--dollars 0): each
# month's free details and photos come in by themselves; a run by hand may spend more
# (README, *The places store*). Its own unit name, so a run by hand (systemd-run
# --unit poligona-places-import) never collides with it.
cat > /etc/systemd/system/poligona-places-monthly.service <<'EOF'
[Unit]
Description=Poligona Nights: the places import, within Google's free monthly calls
After=network-online.target

[Service]
Type=oneshot
User=poligona
Group=poligona
WorkingDirectory=/tmp
ExecStart=/usr/bin/node --no-warnings /opt/poligona/sites/main/current/server/places/main.js --data /var/lib/poligona --budget 6000 --dollars 0 --upload --summary /var/lib/poligona/places/summary.md
TimeoutStartSec=6h
EOF

cat > /etc/systemd/system/poligona-places-monthly.timer <<'EOF'
[Unit]
Description=Poligona Nights: the places import on the 2nd of each month

[Timer]
OnCalendar=*-*-02 03:00:00 UTC
Persistent=true

[Install]
WantedBy=timers.target
EOF

# secrets.env is read by the servers' user through systemd (root), never by the page
touch /etc/poligona/secrets.env && chmod 600 /etc/poligona/secrets.env
systemctl daemon-reload
systemctl enable --now poligona-deploy.timer poligona-places-monthly.timer
echo "installed; first deploy within a minute (journalctl -u poligona-deploy -f)"
