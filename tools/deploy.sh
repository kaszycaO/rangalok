#!/usr/bin/env bash
# Builds the game, starts the account server and publishes the game as static files for nginx.
# `tools/deploy.sh test` publishes the test build at /garlic-test/ instead, with its own accounts.
set -euo pipefail
cd "$(dirname "$0")/.."
case "${1:-}" in
  '')
    path=garlic compose=compose.yaml port=8090 match_port=8092
    export STORAGE_PREFIX=''
    ;;
  test)
    path=garlic-test compose=compose.test.yaml port=8091 match_port=8093
    # The two builds share the browser's storage on reeja.store; account ids repeat across their databases.
    export STORAGE_PREFIX='garlic-test:'
    ;;
  *)
    echo "usage: $0 [test]" >&2
    exit 1
    ;;
esac
target=/var/www/$path
for location in "/$path/api/" "/$path/api/match"; do
  if ! grep -q "location $location " /etc/nginx/sites-enabled/reeja.store; then
    echo "nginx does not pass $location on yet: see deploy/nginx-$path.conf" >&2
    exit 1
  fi
done
npm test
npm run build
docker compose -f "$compose" up -d --build --wait
# Without accounts nobody could play the new version.
curl -fsS "http://127.0.0.1:$port/api/health" > /dev/null
# Nor without the match server could anyone play Fale.
curl -fsS "http://127.0.0.1:$match_port/api/match/health" > /dev/null
sudo mkdir -p "$target"
# version.json goes last: open pages reload when it changes, so everything it names must be there by then.
# sw.js just before it: browsers then keep the files it lists for a start without a connection.
sudo find dist -mindepth 1 -maxdepth 1 ! -name version.json ! -name sw.js -exec cp -r {} "$target/" \;
sudo cp dist/sw.js "$target/"
sudo cp dist/version.json "$target/"
# Hashed bundles from older builds stay behind so open tabs keep working; index.html selects the live one.
echo "Deployed to $target"
