#!/usr/bin/env bash
# Checks the PHP side on the lowest supported PHP (the PHP 8.2 image of
# sandbox.sh): the plugin's composer.json, the syntax of every PHP file and the
# unit tests.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DOCKER_BIN="${DOCKER_BIN:-docker}"
image="$(PHP_VERSION=8.2 bash "${ROOT_DIR}/tools/local-craft/sandbox.sh" image)"

"${DOCKER_BIN}" run --rm --user "$(id -u):$(id -g)" --env HOME=/tmp \
  --mount "type=bind,src=${ROOT_DIR},dst=/app" --workdir /app "${image}" sh -euc '
    composer validate --strict --no-check-lock --no-check-version
    composer validate --strict --working-dir=tools/local-craft
    composer install --no-interaction --no-progress --working-dir=tools/local-craft
    find src tests -name "*.php" -print0 | xargs -0 -n 1 php -l
    vendor/bin/phpunit --configuration tools/local-craft/phpunit.xml.dist
  '
