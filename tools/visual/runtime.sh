#!/usr/bin/env bash
# Runs inside the pinned Playwright container (tools/visual/capture.mjs):
# installs the tracked source and runs tests/visual against the
# sandbox at SANDBOX_URL; further arguments go to Playwright. Logs land in
# /artifacts, the screenshots in /artifacts/parallax-out.
set -euo pipefail
mkdir -p /work/src /work/home /work/npm-cache /work/browser-config /work/browser-cache
cd /work/src
tar -xf /source.tar
# CI hands in the repository's Node; a run off Linux uses the image's.
if [[ -x /opt/node/bin/node ]]; then
  export PATH="/opt/node/bin:${PATH}"
fi
export HOME=/work/home npm_config_cache=/work/npm-cache
# CI runner UIDs need not exist in the image's passwd database; give Chromium
# an owned home for its Crashpad database.
export XDG_CONFIG_HOME=/work/browser-config XDG_CACHE_HOME=/work/browser-cache
node --version >/artifacts/node-version.txt
# The job log shows the install only when it fails.
npm ci --no-audit --no-fund --ignore-scripts >/artifacts/install.log 2>&1 \
  || { tail -n 50 /artifacts/install.log >&2; exit 1; }
export MONOLYTICS_VISUAL_CONTAINER=1 MONOLYTICS_VISUAL_OUTPUT=/artifacts
export PARALLAX_OUT=/artifacts/parallax-out
node node_modules/@playwright/test/cli.js test -c tests/visual/playwright.config.mjs "$@" 2>&1 \
  | tee /artifacts/capture.log
