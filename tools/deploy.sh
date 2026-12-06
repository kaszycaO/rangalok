#!/usr/bin/env bash
# Builds the game, starts the account server and publishes the game as static files for nginx.
# `tools/deploy.sh test` publishes the test build at /garlic-test/ instead, with its own accounts.
set -euo pipefail
cd "$(dirname "$0")/.."
case "${1:-}" in
  '')
    path=garlic compose=compose.yaml port=8090
    export STORAGE_PREFIX=''
    ;;
  test)
    path=garlic-test compose=compose.test.yaml port=8091
    # The two builds share the browser's storage on reeja.store; account ids repeat across their databases.
    export STORAGE_PREFIX='garlic-test:'
    ;;
  *)
    echo "usage: $0 [test]" >&2
    exit 1
    ;;
esac
target=/var/www/$path
if ! grep -q "location /$path/api/" /etc/nginx/sites-enabled/reeja.store; then
  echo "nginx does not pass /$path/api/ on yet: see deploy/nginx-$path.conf" >&2
  exit 1
fi
npm test
npm run build
docker compose -f "$compose" up -d --build --wait
# Without accounts nobody could play the new version.
curl -fsS "http://127.0.0.1:$port/api/health" > /dev/null
sudo mkdir -p "$target"
# version.json goes last: open pages reload when it changes, so everything it names must be there by then.
sudo find dist -mindepth 1 -maxdepth 1 ! -name version.json -exec cp -r {} "$target/" \;
sudo cp dist/version.json "$target/"
# Hashed bundles from older builds stay behind so open tabs keep working; index.html selects the live one.
echo "Deployed to $target"
