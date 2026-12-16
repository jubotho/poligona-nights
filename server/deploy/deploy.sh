#!/bin/bash
# Runs on the game server every minute (poligona-deploy.timer, as root). For each site in
# sites.json (read from the control branch, /etc/poligona/deploy.env): fetch its branch
# from GitHub, and when it moved, build the page and the server, switch to the new build
# and restart that site's server. Then write Caddy's config, fetch the token from AWS
# Parameter Store, and bring the aerial photos and the place photos down from S3 (hourly).
#
# Who may write what: root alone writes the control checkout (/opt/poligona/control,
# where this script lives) and /etc/poligona; `poligona-build` fetches and builds the
# branches (npm and every dependency run as it); `poligona` runs the servers and the
# places import, and writes only the tile cache, the places store and the place photos.
# Neither can change what root runs.
set -euo pipefail
BASE=/opt/poligona
CONTROL_BRANCH=${CONTROL_BRANCH:-main}
exec 9>/run/poligona-deploy.lock
flock -n 9 || exit 0

builder() { runuser -u poligona-build -- "$@"; }

# the control checkout: root's own
git -C "$BASE/control" fetch --quiet origin "$CONTROL_BRANCH"
git -C "$BASE/control" reset --quiet --hard FETCH_HEAD
SITES=$BASE/control/server/deploy/sites.json
REPO=$(jq -r .repo "$SITES")
DATA=$(jq -r .data "$SITES")
install -d -o poligona -g poligona "$DATA/tiles" "$DATA/places" "$DATA/photos"
install -d "$DATA/imagery"
install -d -o poligona-build -g poligona-build "$BASE/sites"

# the token, from Parameter Store into a file only root reads (systemd hands it to the
# servers); a failed or empty answer leaves the last good one in place
secrets_changed=0
if token=$(aws ssm get-parameter --name "$(jq -r .tokenParameter "$SITES")" --with-decryption --query Parameter.Value --output text 2>/dev/null) && [ -n "$token" ] && [ "$token" != None ]; then
  (umask 077 && printf 'CESIUM_ION_TOKEN=%s\n' "$token" > /etc/poligona/secrets.env.new)
  if cmp -s /etc/poligona/secrets.env.new /etc/poligona/secrets.env; then
    rm /etc/poligona/secrets.env.new
  else
    mv /etc/poligona/secrets.env.new /etc/poligona/secrets.env
    secrets_changed=1
  fi
fi
unset token

deploy_site() { # branch port
  local branch=$1 port=$2 dir=$BASE/sites/$1
  if ! [[ $branch =~ ^[A-Za-z0-9._-]+$ ]] || ! [[ $port =~ ^[0-9]+$ ]]; then
    echo "skipping site '$branch' (port '$port'): a branch name of letters, digits, . _ - only" >&2
    return 1
  fi
  printf 'PORT=%s\nPLACES_DB=%s\nIMAGERY_DIR=%s/imagery\n' "$port" "$DATA/places/places.sqlite" "$DATA" > "/etc/poligona/$branch.env"
  if [ ! -d "$dir/repo/.git" ]; then
    builder mkdir -p "$dir"
    builder git clone --quiet --branch "$branch" --single-branch "$REPO" "$dir/repo"
  fi
  builder git -C "$dir/repo" fetch --quiet origin "$branch"
  builder git -C "$dir/repo" reset --quiet --hard FETCH_HEAD
  local sha
  sha=$(builder git -C "$dir/repo" rev-parse HEAD)
  if [ "$(cat "$dir/deployed" 2>/dev/null)" != "$sha" ]; then
    # a commit that failed to build is not tried again until the branch moves
    [ "$(cat "$dir/failed" 2>/dev/null)" = "$sha" ] && return 1
    echo "building $branch at $sha"
    if ! (cd "$dir/repo" && builder npm ci --no-audit --no-fund --loglevel=error && builder npm run build && builder npm run build:server); then
      echo "$sha" > "$dir/failed"
      return 1
    fi
    local rel=$dir/releases/$sha
    if [ ! -d "$rel" ]; then
      builder mkdir -p "$rel.new"
      builder cp -r "$dir/repo/dist" "$rel.new/site"
      builder cp -r "$dir/repo/dist-server" "$rel.new/server"
      builder mv "$rel.new" "$rel"
    fi
    builder ln -sfn "$rel" "$dir/current.new"
    builder mv -T "$dir/current.new" "$dir/current"
    systemctl enable --quiet "poligona@$branch"
    systemctl restart "poligona@$branch"
    echo "$sha" > "$dir/deployed"
    # keep the last three builds
    ls -1dt "$dir"/releases/* | tail -n +4 | xargs -r rm -rf
  elif [ "$secrets_changed" = 1 ] || ! systemctl is-active --quiet "poligona@$branch"; then
    systemctl enable --quiet "poligona@$branch"
    systemctl restart "poligona@$branch"
  fi
}

# one site failing leaves the others, Caddy and the photos alone
while read -r branch port; do
  deploy_site "$branch" "$port" </dev/null || echo "site $branch not deployed" >&2
done < <(jq -r '.sites[] | "\(.branch) \(.port)"' "$SITES")

# a site taken off the list stops
for unit in $(systemctl list-units --plain --no-legend 'poligona@*.service' | awk '{print $1}'); do
  branch=${unit#poligona@}
  branch=${branch%.service}
  if ! jq -e --arg b "$branch" 'any(.sites[]; .branch == $b)' "$SITES" >/dev/null; then
    systemctl disable --now --quiet "$unit" && echo "stopped $branch: no longer a site"
  fi
done

node "$BASE/control/server/deploy/caddyfile.mjs" "$SITES" > /etc/caddy/Caddyfile.new
if cmp -s /etc/caddy/Caddyfile.new /etc/caddy/Caddyfile; then
  rm /etc/caddy/Caddyfile.new
elif /usr/local/bin/caddy validate --config /etc/caddy/Caddyfile.new --adapter caddyfile >/dev/null 2>&1; then
  mv /etc/caddy/Caddyfile.new /etc/caddy/Caddyfile
  systemctl reload caddy
else
  echo "the new Caddyfile does not validate: the old one stays" >&2
fi

# the aerial photos (npm run push-imagery puts them in S3), at most hourly
stamp=$DATA/imagery/.synced
if [ ! -f "$stamp" ] || [ -n "$(find "$stamp" -mmin +60)" ]; then
  aws s3 sync --quiet --delete --exclude .synced "s3://$(jq -r .imageryBucket "$SITES")/imagery" "$DATA/imagery" && touch "$stamp" || echo "imagery not synced" >&2
  # the place photos (the places import puts them on this disk and in S3): S3 fills in
  # what a new disk lacks, never deletes what the import has just made
  runuser -u poligona -- aws s3 sync --quiet "s3://$(jq -r .imageryBucket "$SITES")/photos" "$DATA/photos" || echo "place photos not synced" >&2
fi
