#!/usr/bin/env bash
# Runs the iPhone and iPad tests on WebKit without installing system packages on the host.
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(node -p "require('@playwright/test/package.json').version")
docker run --rm --ipc=host --user "$(id -u):$(id -g)" -e HOME=/tmp \
  -v "$PWD:/app" -w /app "mcr.microsoft.com/playwright:v${version}-noble" \
  npx playwright test --project=iphone --project=ipad "$@"
