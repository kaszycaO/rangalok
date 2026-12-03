#!/usr/bin/env bash
# Builds the game, starts the account server and publishes the game as static files for nginx.
set -euo pipefail
cd "$(dirname "$0")/.."
target=/var/www/garlic
if ! grep -q 'location /garlic/api/' /etc/nginx/sites-enabled/reeja.store; then
  echo "nginx does not pass /garlic/api/ on yet: see deploy/nginx-garlic.conf" >&2
  exit 1
fi
npm test
npm run build
docker compose up -d --build --wait
# Without accounts nobody could play the new version.
curl -fsS http://127.0.0.1:8090/api/health > /dev/null
sudo mkdir -p "$target"
sudo cp -r dist/. "$target/"
# Hashed bundles from older builds stay behind so open tabs keep working; index.html selects the live one.
echo "Deployed to $target"
