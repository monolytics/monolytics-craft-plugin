#!/usr/bin/env bash
# A disposable Craft CMS 5 site with the monolytics plugin: one PHP container
# and one PostgreSQL container on their own network. Used by the smoke check
# and the visual capture (tools/visual/capture.mjs).
#
#   bash tools/local-craft/sandbox.sh smoke   # install Craft and the plugin, check the pages, remove
#   bash tools/local-craft/sandbox.sh up      # install Craft and the plugin and keep the site running
#   bash tools/local-craft/sandbox.sh down    # remove the site
#   bash tools/local-craft/sandbox.sh image   # build the PHP image of PHP_VERSION and print its id
#
# PHP_VERSION picks the lowest (8.2) or the newest (8.5) PHP that Craft 5
# supports. SANDBOX_NAME and SANDBOX_PORT name the containers and the port on
# 127.0.0.1. LEAVE_RUNNING=1 keeps the site after `smoke`.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DOCKER_BIN="${DOCKER_BIN:-docker}"
PHP_VERSION="${PHP_VERSION:-8.2}"
SANDBOX_NAME="${SANDBOX_NAME:-monolytics-craft-php-${PHP_VERSION//./-}}"
SANDBOX_PORT="${SANDBOX_PORT:-8095}"
SITE_URL="http://127.0.0.1:${SANDBOX_PORT}"
DB_IMAGE='postgres:17-alpine@sha256:69bacad2d537e24ac7f3e54cf875c3f0c2e8a985a40db3f63d27ab777748cd67'

# Each PHP image by the digest of its multi-arch index, and Craft by its exact
# release: a tag can move, a digest cannot. Raise them in one change with the
# smoke run on both.
CRAFT_RELEASE='5.12.6'
case "${PHP_VERSION}" in
  8.2)
    PHP_IMAGE='php:8.2-cli@sha256:82eed64c00d19d2903de7f2ee86d37a9e960d4870947dc16c2f555594f472cbd'
    ;;
  8.5)
    PHP_IMAGE='php:8.5-cli@sha256:e33c9c494e41d56e18c4e9609b98dbdeac68682916cd7d2917582492a6e15618'
    ;;
  *)
    echo "PHP_VERSION must be 8.2 or 8.5, not ${PHP_VERSION}." >&2
    exit 2
    ;;
esac

image() {
  "${DOCKER_BIN}" build -q --build-arg "PHP_IMAGE=${PHP_IMAGE}" "${ROOT_DIR}/tools/local-craft"
}

craft() {
  "${DOCKER_BIN}" exec -w /site "${SANDBOX_NAME}" "$@"
}

down() {
  "${DOCKER_BIN}" rm -f "${SANDBOX_NAME}" "${SANDBOX_NAME}-db" >/dev/null 2>&1 || true
  "${DOCKER_BIN}" network rm "${SANDBOX_NAME}" >/dev/null 2>&1 || true
}

fail() {
  echo "Craft ${CRAFT_RELEASE} on PHP ${PHP_VERSION} smoke: $1" >&2
  exit 1
}

has() {
  [[ "$1" == *"$2"* ]]
}

# The <head> of the public page, with config/monolytics.php holding the given
# PHP array. Craft reads a plugin's config file over its saved settings.
head_with() {
  craft sh -euc "printf '<?php return %s;\n' \"\$1\" > config/monolytics.php" sh "$1"
  curl -fsS "${SITE_URL}/" | sed -n '1,/<\/head>/p'
}

up() {
  if curl -s -o /dev/null --max-time 2 "${SITE_URL}/"; then
    echo "Another server already answers on ${SITE_URL}." >&2
    exit 1
  fi
  local php_image
  php_image="$(image)"
  "${DOCKER_BIN}" network create "${SANDBOX_NAME}" >/dev/null
  "${DOCKER_BIN}" run -d --name "${SANDBOX_NAME}-db" --network "${SANDBOX_NAME}" --network-alias db \
    --env POSTGRES_USER=craft --env POSTGRES_PASSWORD=craft --env POSTGRES_DB=craft \
    "${DB_IMAGE}" >/dev/null
  # Craft's update check never reaches its API, so no update badge appears.
  "${DOCKER_BIN}" run -d --name "${SANDBOX_NAME}" --network "${SANDBOX_NAME}" --add-host api.craftcms.com:127.0.0.1 \
    -p "127.0.0.1:${SANDBOX_PORT}:8080" --env COMPOSER_ALLOW_SUPERUSER=1 --workdir /site \
    --env CRAFT_DB_DRIVER=pgsql --env CRAFT_DB_SERVER=db --env CRAFT_DB_PORT=5432 \
    --env CRAFT_DB_USER=craft --env CRAFT_DB_PASSWORD=craft --env CRAFT_DB_DATABASE=craft \
    --env CRAFT_SECURITY_KEY=monolytics-craft-sandbox --env CRAFT_ENVIRONMENT=dev --env CRAFT_OMIT_SCRIPT_NAME_IN_URLS=true \
    --mount "type=bind,src=${ROOT_DIR},dst=/plugin,readonly" \
    "${php_image}" sleep infinity >/dev/null
  craft sh -euc '
    mkdir -p config storage templates web
    composer init --no-interaction --name=monolytics/craft-sandbox --stability=dev --repository="{\"type\":\"path\",\"url\":\"/plugin\",\"options\":{\"symlink\":false,\"versions\":{\"monolytics/craft-monolytics\":\"1.0.0\"}}}" >/dev/null
    composer config allow-plugins.craftcms/plugin-installer true
    composer config allow-plugins.yiisoft/yii2-composer true
    composer require --no-interaction --no-progress --quiet "craftcms/cms:$1" monolytics/craft-monolytics:1.0.0
    printf "%s\n" "<?php" "define(\"CRAFT_BASE_PATH\", dirname(__DIR__));" "define(\"CRAFT_VENDOR_PATH\", CRAFT_BASE_PATH . \"/vendor\");" \
      "require_once CRAFT_VENDOR_PATH . \"/autoload.php\";" "(require CRAFT_VENDOR_PATH . \"/craftcms/cms/bootstrap/web.php\")->run();" > web/index.php
    printf "%s\n" "<?php" "\$file = __DIR__ . parse_url(\$_SERVER[\"REQUEST_URI\"], PHP_URL_PATH);" \
      "if (is_file(\$file)) { return false; }" "\$_SERVER[\"SCRIPT_NAME\"] = \"/index.php\";" "require __DIR__ . \"/index.php\";" > web/router.php
    printf "%s\n" "#!/usr/bin/env php" "<?php" "define(\"CRAFT_BASE_PATH\", __DIR__);" "define(\"CRAFT_VENDOR_PATH\", CRAFT_BASE_PATH . \"/vendor\");" \
      "require_once CRAFT_VENDOR_PATH . \"/autoload.php\";" "exit((require CRAFT_VENDOR_PATH . \"/craftcms/cms/bootstrap/console.php\")->run());" > craft
    printf "%s\n" "<!DOCTYPE html>" "<html lang=\"en\">" "<head><title>Monolytics sandbox</title></head>" "<body><h1>Monolytics sandbox</h1></body>" "</html>" > templates/index.twig
    for _ in $(seq 1 30); do php -r "new PDO(\"pgsql:host=db;dbname=craft\", \"craft\", \"craft\");" 2>/dev/null && break; sleep 1; done
    php craft install --interactive=0 --username=admin --password="Smoke-Sandbox-1!" --email=admin@example.com \
      --site-name="Monolytics sandbox" --site-url="$2" --language=en-US >/dev/null
    php craft plugin/install monolytics >/dev/null
    # The control panel colours the avatar from the UID of the user: a fixed one
    # draws the same avatar in every sandbox. No updated row fails the start.
    php craft exec "Craft::\$app->getDb()->createCommand()->update(\"{{%elements}}\", [\"uid\" => \"00000000-0000-4000-8000-000000000001\"], [\"id\" => craft\\elements\\User::find()->username(\"admin\")->ids()])->execute() === 1 || exit(1);" >/dev/null
  ' sh "${CRAFT_RELEASE}" "${SITE_URL}"
  "${DOCKER_BIN}" exec -d -w /site "${SANDBOX_NAME}" php -S 0.0.0.0:8080 -t /site/web /site/web/router.php
  for _ in $(seq 1 30); do
    if curl -fs -o /dev/null "${SITE_URL}/"; then
      echo "Craft ${CRAFT_RELEASE} on PHP ${PHP_VERSION} sandbox with monolytics at ${SITE_URL}"
      return
    fi
    sleep 1
  done
  echo "The sandbox does not answer on ${SITE_URL}." >&2
  exit 1
}

smoke() {
  trap '[[ "${LEAVE_RUNNING:-0}" == 1 ]] || down' EXIT
  up

  local head
  head="$(head_with '[]')"
  has "${head}" '<title>Monolytics sandbox</title>' || fail 'the public page does not answer.'
  has "${head}" 'tracker.js' && fail 'a site without a domain code loads the tracker.'

  head="$(head_with "['domainCode' => ' smoke-code ']")"
  has "${head}" 'windowArg._monolyticsSettings = {"domainCode":"smoke-code","installSource":"craft"};' \
    || fail 'the <head> has no settings with the trimmed code and installSource craft.'
  has "${head}" "})(window, document, 'https://cloud.monolytics.app/tracker.js');" \
    || fail 'the <head> does not load the tracker loader.'

  has "$(head_with "['domainCode' => 'smoke-code', 'waitForConsent' => true]")" \
    '_monolyticsSettings = {"domainCode":"smoke-code","installSource":"craft","isTrackingEnabled":false};' \
    || fail 'waiting for consent does not start with tracking off.'

  local preview
  preview="$(craft php craft exec 'echo Craft::$app->getSecurity()->hashData("1");' | grep -Eo '^[0-9a-f]{64}1$')"
  has "$(curl -fsS "${SITE_URL}/?x-craft-preview=${preview}")" 'tracker.js' && fail 'a preview request loads the tracker.'

  local login
  login="$(curl -fsSL "${SITE_URL}/admin/login")"
  has "${login}" '<title>Sign In - Monolytics sandbox</title>' || fail 'the Craft control panel login does not answer.'
  has "${login}" 'tracker.js' && fail 'the Craft control panel loads the tracker.'
  echo "Craft ${CRAFT_RELEASE} on PHP ${PHP_VERSION} smoke passed at ${SITE_URL}"
}

case "${1:-}" in
  image) image ;;
  smoke) smoke ;;
  up) up ;;
  down) down ;;
  *)
    echo 'Usage: sandbox.sh image|smoke|up|down' >&2
    exit 2
    ;;
esac
