#!/usr/bin/env bash
# Installs the pinned Parallax CLI for this job: downloads it with the project
# token, refuses any build but the pinned one and puts it on PATH. Moving to a
# new CLI version changes both values below in one reviewed change; the
# checksum comes from the Parallax release's CLI job or settings page, never
# from the download's own header.
set -euo pipefail

: "${PARALLAX_URL:?}" "${RUNNER_TEMP:?}" "${GITHUB_PATH:?}"
if [[ -z "${PARALLAX_TOKEN:-}" ]]; then
  echo "::error::PARALLAX_TOKEN is empty: this job cannot read its Parallax token: PARALLAX_CHECK_TOKEN on a fork pull request, or PARALLAX_TOKEN outside the parallax-release environment."
  exit 1
fi

version=0.10.0
sha256=94e01efbafd27113dc609a5810f62265d9a494416eb67f5383d7b60bfc8701ce

# A directory of this job's own, so a leftover parallax-cli/ never blocks it.
dir="$(mktemp -d "${RUNNER_TEMP}/parallax-cli.XXXXXX")"
# The token reaches curl through a header file descriptor, never as an argument.
curl -fsS --retry 3 --connect-timeout 20 --max-time 300 -o "${dir}/parallax" \
  -H @<(printf 'Authorization: Bearer %s\n' "${PARALLAX_TOKEN}") \
  "${PARALLAX_URL}/download/cli/${version}/linux-x64"
echo "${sha256}  ${dir}/parallax" | sha256sum -c -
chmod +x "${dir}/parallax"
"${dir}/parallax" --version
echo "${dir}" >>"${GITHUB_PATH}"
