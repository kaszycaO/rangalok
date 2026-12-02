#!/usr/bin/env bash
# Builds the game and publishes it as static files for nginx.
set -euo pipefail
cd "$(dirname "$0")/.."
target=/var/www/garlic
npm test
npm run build
sudo mkdir -p "$target"
sudo cp -r dist/. "$target/"
# Hashed bundles from older builds stay behind so open tabs keep working; index.html selects the live one.
echo "Deployed to $target"
