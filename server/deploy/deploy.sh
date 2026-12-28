#!/bin/bash
# Runs on the game server every minute (poligona-deploy.timer, as root). For each site in
# sites.json (read from the control branch, /etc/poligona/deploy.env): fetch its branch
# from GitHub, and when it moved, build the page and the server, switch to the new build
# and restart that site's server. Then write Caddy's config, fetch the token from AWS
# Parameter Store, and bring the aerial photos and the place photos down from S3 (hourly).
# Before it switches, it tells what is new in Discord and Viber (`news` in sites.json) and waits as long
# as it said there. The nightly paper (`daily`) and the news' own hourly round are timers, kept here: see below.
# A site with a `map` plays on that wide map (npm run push-map put it in S3) in place of
# the district its own build bakes: a new bake is brought down whole, then switched to.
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
install -d -o poligona -g poligona "$DATA/tiles" "$DATA/places" "$DATA/photos" "$DATA/players" "$DATA/album" "$DATA/daily" "$DATA/daily-state" "$DATA/news"
install -d "$DATA/imagery" "$DATA/map"
BUCKET=$(jq -r .imageryBucket "$SITES")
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

# The wide map `name`, as S3 has it now: a bake this disk does not have is brought down
# whole into its own folder, then `current` is pointed at it. Says (returns 0) when the
# map changed, so the sites on it start again. Any failure leaves the disk as it was.
sync_map() { # name
  local name=$1 want have
  [[ $name =~ ^[a-z0-9-]+$ ]] || return 1
  want=$(aws s3 cp --quiet "s3://$BUCKET/map/$name/current" - 2>/dev/null) || return 1
  [[ $want =~ ^[a-f0-9]{6,32}$ ]] || return 1
  have=$(readlink "$DATA/map/$name/current" 2>/dev/null || true)
  [ "$want" = "$have" ] && return 1
  install -d "$DATA/map/$name" || return 1
  aws s3 sync --quiet --delete "s3://$BUCKET/map/$name/$want" "$DATA/map/$name/$want" || return 1
  [ "$(jq -r .id "$DATA/map/$name/$want/index.json" 2>/dev/null)" = "$want" ] || return 1
  ln -sfn "$want" "$DATA/map/$name/current.new" || return 1
  mv -T "$DATA/map/$name/current.new" "$DATA/map/$name/current" || return 1
  # the bakes before the last one go: nothing reads them any more
  find "$DATA/map/$name" -mindepth 1 -maxdepth 1 -type d ! -name "$want" ! -name "${have:-$want}" -exec rm -rf {} + || true
  echo "map $name is now $want"
}

MAP_CHANGED=' ' # the names of the maps that changed in this run, a space round each
while read -r name; do
  [ -n "$name" ] && sync_map "$name" && MAP_CHANGED="$MAP_CHANGED$name "
done < <(jq -r '[.sites[].map // empty] | unique[]' "$SITES")

# A key from Parameter Store into a file only root reads, for one unit alone. Asked for once an
# hour: it hardly ever changes. Fails only when there is none, not even an old one.
keep_key() { # file variable parameter
  local file=$1 key
  if [ -f "$file" ] && [ -z "$(find "$file" -mmin +60)" ]; then return 0; fi
  if key=$(aws ssm get-parameter --name "$3" --with-decryption --query Parameter.Value --output text 2>/dev/null) && [ -n "$key" ] && [ "$key" != None ]; then
    (umask 077 && printf '%s=%s\n' "$2" "$key" > "$file.new") && mv "$file.new" "$file"
  else
    [ -f "$file" ]
  fi
}

# The news in the game's Discord and Viber (scripts/whatsnew/main.ts). The channel's webhook and token
# are secrets like a key; without one of them the news still go to the other place.
NEWS_SITE=$(jq -r '.news.site // empty' "$SITES")
NEWS_HOST=$(jq -r --arg b "$NEWS_SITE" '.sites[] | select(.branch == $b) | .host' "$SITES")
NEWS_RESTART=$(jq -r '.news.restartMinutes // 0 | floor' "$SITES")
NEWS_PAPER=$(jq -r '.news.paperFrom // 0 | floor' "$SITES")
if [ -n "$NEWS_SITE" ] && ! { [[ $NEWS_SITE =~ ^[A-Za-z0-9._-]+$ ]] && [[ $NEWS_HOST =~ ^[a-z0-9.-]+$ ]] && [[ $NEWS_RESTART =~ ^[0-9]$ ]] && [[ $NEWS_PAPER =~ ^[0-9]{1,2}$ ]]; }; then
  echo "the news in Discord and Viber are not set up: check news in sites.json" >&2
  NEWS_SITE=
fi
if [ -n "$NEWS_SITE" ]; then
  keep_key /etc/poligona/news.env DISCORD_NEWS_WEBHOOK "$(jq -r .news.hookParameter "$SITES")" || echo "no webhook for the news in Discord" >&2
  keep_key /etc/poligona/news-viber.env VIBER_NEWS_TOKEN "$(jq -r .news.viberParameter "$SITES")" || echo "no token for the news in Viber" >&2
  keep_key /etc/poligona/news-picture.env GEMINI_API_KEY "$(jq -r .news.pictureParameter "$SITES")" || echo "no key for the news' pictures" >&2
fi

# What is new in the build <release> goes out before it is switched to, and says the server is about
# to start again: so it does, as many minutes later. A version that tells nothing waits for nothing,
# and news that could not be sent stop no deploy (the hourly round tries them again).
tell_new() { # release
  local said=0
  systemd-run --quiet --wait --pipe --collect --uid=poligona --gid=poligona \
    -p EnvironmentFile=-/etc/poligona/news.env -p EnvironmentFile=-/etc/poligona/news-viber.env -p EnvironmentFile=-/etc/poligona/news-picture.env \
    -p RuntimeMaxSec=9min -p MemoryMax=700M -p WorkingDirectory=/tmp \
    --setenv=NEWS_DIR="$DATA/news" --setenv=GAME_URL="https://$NEWS_HOST" \
    /usr/bin/flock -w 120 "$DATA/news/.lock" /usr/bin/node --no-warnings "$1/server/news/main.js" --restart "$NEWS_RESTART" </dev/null || said=$?
  case $said in
    10) echo "nothing new to tell" ;;
    *)
      [ "$said" = 0 ] || echo "what is new did not reach every place" >&2
      sleep $((NEWS_RESTART * 60))
      ;;
  esac
}

deploy_site() { # branch port [map]
  local branch=$1 port=$2 map=${3:-} dir=$BASE/sites/$1
  if ! [[ $branch =~ ^[A-Za-z0-9._-]+$ ]] || ! [[ $port =~ ^[0-9]+$ ]] || ! [[ $map =~ ^[a-z0-9-]*$ ]]; then
    echo "skipping site '$branch' (port '$port'): a branch name of letters, digits, . _ - only" >&2
    return 1
  fi
  local env=/etc/poligona/$branch.env restart=0
  printf 'PORT=%s\nPLACES_DB=%s\nIMAGERY_DIR=%s/imagery\nDAILY_DIR=%s/daily\nNEWS_PICTURES=%s/news/pictures\n' "$port" "$DATA/places/places.sqlite" "$DATA" "$DATA" "$DATA" > "$env.new"
  # how node is started (the unit's $NODE_FLAGS): when memory is collected in full, server/collector.ts
  printf 'NODE_FLAGS=--no-memory-reducer --heap-growing-percent=100\n' >> "$env.new"
  # a process of its own for the tiles, the places and the map (server/files.ts), where the site has a port for it
  local files_port
  files_port=$(jq -r --arg b "$branch" '.sites[] | select(.branch == $b) | .filesPort // empty' "$SITES")
  if [[ "$files_port" =~ ^[0-9]+$ ]]; then printf 'FILES_PORT=%s\n' "$files_port" >> "$env.new"; fi
  # the players it remembers: a DynamoDB table (`npm run players-table`), else a folder of the site's own
  local players
  players=$(jq -r --arg b "$branch" '.sites[] | select(.branch == $b) | .players // empty' "$SITES")
  if [[ "$players" =~ ^[A-Za-z0-9._-]+$ ]]; then
    printf 'PLAYERS_TABLE=%s\nAWS_REGION=%s\n' "$players" "$(jq -r '.region // "eu-central-1"' "$SITES")" >> "$env.new"
  else
    install -d -o poligona -g poligona "$DATA/players/$branch"
    printf 'PLAYERS_DIR=%s/players/%s\n' "$DATA" "$branch" >> "$env.new"
  fi
  # the pictures its players took (server/album.ts): a folder of the site's own, since its players are
  install -d -o poligona -g poligona "$DATA/album/$branch"
  printf 'ALBUM_DIR=%s/album/%s\n' "$DATA" "$branch" >> "$env.new"
  # where the browsers' lines of themselves go (server/diagLog.ts): a CloudWatch Logs group (`npm run diag-logs`)
  local diag
  diag=$(jq -r --arg b "$branch" '.sites[] | select(.branch == $b) | .diag // empty' "$SITES")
  if [[ "$diag" =~ ^[A-Za-z0-9._/#-]+$ ]]; then
    printf 'DIAG_LOG_GROUP=%s\nDIAG_SITE=%s\nAWS_REGION=%s\n' "$diag" "$branch" "$(jq -r '.region // "eu-central-1"' "$SITES")" >> "$env.new"
  fi
  # a wide map and the room it needs (the server holds all of it); without one on the disk
  # the server plays on the district its build baked
  if [ -n "$map" ]; then
    printf 'MAP_DIR=%s/map/%s/current\nNODE_OPTIONS=--max-old-space-size=%s\n' "$DATA" "$map" "$(jq -r --arg b "$branch" '.sites[] | select(.branch == $b) | .heapMb // 3000 | floor' "$SITES")" >> "$env.new"
    [[ $MAP_CHANGED == *" $map "* ]] && restart=1
  fi
  if cmp -s "$env.new" "$env"; then
    rm "$env.new"
  else
    # a site that is not up yet is started by its first build, below
    [ -f "$env" ] && restart=1
    mv "$env.new" "$env"
  fi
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
    if [ "$branch" = "$NEWS_SITE" ] && [ "$NEWS_RESTART" -gt 0 ]; then tell_new "$rel"; fi
    builder ln -sfn "$rel" "$dir/current.new"
    builder mv -T "$dir/current.new" "$dir/current"
    systemctl enable --quiet "poligona@$branch"
    systemctl restart "poligona@$branch"
    echo "$sha" > "$dir/deployed"
    # keep the last three builds
    ls -1dt "$dir"/releases/* | tail -n +4 | xargs -r rm -rf
  elif [ "$secrets_changed" = 1 ] || [ "$restart" = 1 ] || ! systemctl is-active --quiet "poligona@$branch"; then
    systemctl enable --quiet "poligona@$branch"
    systemctl restart "poligona@$branch"
  fi
}

# one site failing leaves the others, Caddy and the photos alone
while read -r branch port map; do
  deploy_site "$branch" "$port" "$map" </dev/null || echo "site $branch not deployed" >&2
done < <(jq -r '.sites[] | "\(.branch) \(.port) \(.map // "")"' "$SITES")

# What the programs on timers of their own share.
# The timer <name> and its service, as just written beside the ones in use (.new): switched to when they differ.
keep_timer() { # name
  local unit=/etc/systemd/system/$1 changed=0 f
  for f in service timer; do
    if cmp -s "$unit.$f.new" "$unit.$f"; then rm "$unit.$f.new"; else mv "$unit.$f.new" "$unit.$f"; changed=1; fi
  done
  if [ "$changed" = 1 ] || ! systemctl is-active --quiet "$1.timer"; then
    systemctl daemon-reload
    systemctl enable --quiet "$1.timer"
    systemctl restart "$1.timer"
    echo "the timer $1 is set"
  fi
}

drop_timer() { # name
  local unit=/etc/systemd/system/$1
  if [ -f "$unit.timer" ]; then systemctl disable --now --quiet "$1.timer"; rm -f "$unit.timer" "$unit.service"; systemctl daemon-reload; fi
}

# The daily paper, written by itself (scripts/writers/daily/main.ts): every hour it keeps the
# news, and before midnight writes tomorrow's issue into $DATA/daily, where the servers find it.
# A process of its own, behind the world for the processor and with a ceiling for its memory.
# Its key goes from Parameter Store into a file only root reads, for this unit alone.
daily_paper() {
  local site map unit=/etc/systemd/system/poligona-daily
  site=$(jq -r '.daily.site // empty' "$SITES")
  if [ -z "$site" ]; then drop_timer poligona-daily; return 0; fi
  map=$(jq -r --arg b "$site" '.sites[] | select(.branch == $b) | .map // empty' "$SITES")
  [[ $site =~ ^[A-Za-z0-9._-]+$ ]] && [[ $map =~ ^[a-z0-9-]+$ ]] || return 1
  keep_key /etc/poligona/daily.env ANTHROPIC_API_KEY "$(jq -r .daily.keyParameter "$SITES")" || return 1
  cat > "$unit.service.new" <<EOF
[Unit]
Description=Poligona Nights: the daily paper, written by itself
After=network-online.target

[Service]
Type=oneshot
User=poligona
Group=poligona
WorkingDirectory=/tmp
Environment=DAILY_DIR=$DATA/daily DAILY_STATE=$DATA/daily-state MAP_DIR=$DATA/map/$map/current
EnvironmentFile=/etc/poligona/daily.env
ExecStart=/usr/bin/node --no-warnings --max-old-space-size=2200 $BASE/sites/$site/current/server/daily/main.js
Nice=15
CPUWeight=20
MemoryMax=3G
TimeoutStartSec=50min
EOF
  cat > "$unit.timer.new" <<EOF
[Unit]
Description=Poligona Nights: the news every hour, tomorrow's paper before midnight

[Timer]
OnCalendar=*-*-* *:05:00
Persistent=true

[Install]
WantedBy=timers.target
EOF
  keep_timer poligona-daily
}
daily_paper || echo "the daily paper is not set up" >&2

# The hourly round of the news: the paper's missions of the day, a post of their own from
# `paperFrom` o'clock, and what is new where it did not go out with its deploy (`tell_new`).
news_round() {
  local unit=/etc/systemd/system/poligona-news
  if [ -z "$NEWS_SITE" ]; then drop_timer poligona-news; return 0; fi
  cat > "$unit.service.new" <<EOF
[Unit]
Description=Poligona Nights: the news in Discord and Viber
After=network-online.target

[Service]
Type=oneshot
User=poligona
Group=poligona
WorkingDirectory=/tmp
Environment=NEWS_DIR=$DATA/news DAILY_DIR=$DATA/daily PAPER_FROM=$NEWS_PAPER GAME_URL=https://$NEWS_HOST
EnvironmentFile=-/etc/poligona/news.env
EnvironmentFile=-/etc/poligona/news-viber.env
EnvironmentFile=-/etc/poligona/news-picture.env
ExecStart=/usr/bin/flock -w 600 $DATA/news/.lock /usr/bin/node --no-warnings $BASE/sites/$NEWS_SITE/current/server/news/main.js
Nice=15
MemoryMax=700M
TimeoutStartSec=20min
EOF
  cat > "$unit.timer.new" <<EOF
[Unit]
Description=Poligona Nights: the news in Discord and Viber, every hour

[Timer]
OnCalendar=*-*-* *:02:00
Persistent=true

[Install]
WantedBy=timers.target
EOF
  keep_timer poligona-news
}
news_round || echo "the news in Discord and Viber are not set up" >&2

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
  aws s3 sync --quiet --delete --exclude .synced "s3://$BUCKET/imagery" "$DATA/imagery" && touch "$stamp" || echo "imagery not synced" >&2
  # the car radio's music (npm run push-radio): nothing is deleted, the sites may play different cuts
  aws s3 sync --quiet "s3://$BUCKET/radio" "$DATA/radio" || echo "radio not synced" >&2
  # the place photos (the places import puts them on this disk and in S3): S3 fills in
  # what a new disk lacks, never deletes what the import has just made
  runuser -u poligona -- aws s3 sync --quiet "s3://$BUCKET/photos" "$DATA/photos" || echo "place photos not synced" >&2
fi
