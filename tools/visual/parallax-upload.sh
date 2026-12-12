#!/usr/bin/env bash
# Uploads the screenshots in OUT_DIR (manifest.jsonl and png/) to Parallax.
# RUN_KIND=check (the default) makes a check run labelled check-<short sha>,
# which never moves baselines. RUN_KIND=release makes the release run of a
# tag, labelled RELEASE_VERSION, from Parallax Release: the token must be the
# release token, and the decision on it moves the baselines.
# COMPLETE=true claims a complete run when the manifest holds EXPECTED
# screenshots; anything else uploads a partial one. SOURCE_SHA is the commit
# that was captured: a pull request's head, not its merge commit.
# Writes run_id to GITHUB_OUTPUT and the job summary.
set -euo pipefail

: "${OUT_DIR:?}" "${PLAYWRIGHT:?}" "${IMAGE:?}" "${COMPLETE:?}" "${EXPECTED:?}" "${SOURCE_SHA:?}"
: "${RUNNER_TEMP:?}" "${GITHUB_OUTPUT:?}" "${GITHUB_RUN_ID:?}" "${GITHUB_SERVER_URL:?}" "${GITHUB_REPOSITORY:?}"
# The Craft release and PHP the sandbox ran, so a change of either shows.
CRAFT_RELEASE="$(sed -n "s/^CRAFT_RELEASE='\\(.*\\)'$/\\1/p" tools/local-craft/sandbox.sh)"
: "${CRAFT_RELEASE:?}" "${PHP_VERSION:?}"

kind="${RUN_KIND:-check}"
case "${kind}" in
  check)
    # The workflow run orders check runs and lets a rerun of the same upload
    # find its run (Parallax matches kind, release id, sha and attempt).
    identity=(--release-id "${GITHUB_RUN_ID}" --version "check-${SOURCE_SHA::7}")
    ;;
  release)
    : "${RELEASE_VERSION:?}" "${GITHUB_RUN_NUMBER:?}"
    # Release ids never decrease, and every release run of the project comes
    # from this one workflow.
    identity=(--release-id "${GITHUB_RUN_NUMBER}" --version "${RELEASE_VERSION}"
      --workflow .github/workflows/parallax-release.yml)
    ;;
  *)
    echo "::error::RUN_KIND must be check or release, not ${kind}."
    exit 1
    ;;
esac

if [[ ! -s "${OUT_DIR}/manifest.jsonl" ]]; then
  echo "::error::The capture saved no screenshot."
  exit 1
fi

# A filtered or cut-short suite can pass and still miss screens.
short=0
saved="$(wc -l <"${OUT_DIR}/manifest.jsonl" | tr -d '[:space:]')"
if [[ "${COMPLETE}" == true && "${saved}" != "${EXPECTED}" ]]; then
  echo "::error::The capture saved ${saved} screenshots, not ${EXPECTED}; the run is partial."
  COMPLETE=false
  short=1
fi

args=(
  upload
  --dir "${OUT_DIR}"
  --sha "${SOURCE_SHA}"
  "${identity[@]}"
  --ci-url "${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}"
  --env "playwright=${PLAYWRIGHT}"
  --env "image=${IMAGE}"
  --env renderer=--disable-partial-raster
  --env "craft=${CRAFT_RELEASE}"
  --env "php=${PHP_VERSION}"
  --run-id-file "${RUNNER_TEMP}/parallax-run-id"
)
if [[ "${COMPLETE}" == true ]]; then
  args+=(--complete)
fi

log="${RUNNER_TEMP}/parallax-upload.log"
if ! parallax "${args[@]}" 2>"${log}" >/dev/null; then
  cat "${log}" >&2
  exit 1
fi
cat "${log}" >&2

run_id="$(tr -d '[:space:]' <"${RUNNER_TEMP}/parallax-run-id")"
url="$(sed -n 's/^parallax: review at //p' "${log}" | tail -n1)"
if [[ ! "${run_id}" =~ ^[A-Za-z0-9._-]{1,128}$ || "${url}" != https://* ]]; then
  echo "::error::Parallax returned no run id or review link."
  exit 1
fi
echo "run_id=${run_id}" >>"${GITHUB_OUTPUT}"

{
  echo "### Parallax ${kind} run"
  echo
  echo "- Run: ${run_id}"
  if [[ "${COMPLETE}" != true ]]; then
    echo "- Partial: the capture failed or missed screens, so the run is incomplete."
  fi
} >>"${GITHUB_STEP_SUMMARY:-/dev/null}"

exit "${short}"
