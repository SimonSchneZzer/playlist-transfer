#!/bin/sh
# Auf dem Server: aktuellen Stand von main anwenden (ruft der Auto-Deployer nach jedem neuen Commit auf).
# Klon: ~/playlist-transfer/repo · Laufzeit: ~/playlist-transfer/{app,data,config.env,docker-compose.yml}
set -eu
B="$HOME/playlist-transfer"; R="$B/repo"
mkdir -p "$B/app" "$B/data"            # vor Docker anlegen (sonst gehört er root)
cd "$R"
git pull -q --ff-only
NEW="$B/app.new"; rm -rf "$NEW" && mkdir -p "$NEW"
git archive HEAD server site package.json | tar -x -C "$NEW"
printf '{"commit":"%s","date":"%s"}\n' "$(git rev-parse --short HEAD)" "$(git log -1 --format=%cd --date=format:%d.%m.%Y)" > "$NEW/site/version.json"
# Inhalt ersetzen statt Ordner tauschen (der Container mountet den Ordner)
find "$B/app" -mindepth 1 -delete
cp -a "$NEW/." "$B/app/" && rm -rf "$NEW"
cp "$R/ops/docker-compose.yml" "$B/"
[ -f "$B/config.env" ] || { cp "$R/ops/config.env.example" "$B/config.env"; chmod 600 "$B/config.env"; }
cd "$B" && docker compose up -d >/dev/null 2>&1
docker restart playlist-web >/dev/null       # Node lädt geänderten Code nur beim Start
echo "Playlist-Transfer deployed: $(git -C "$R" log --oneline -1)"
