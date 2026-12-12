#!/usr/bin/env bash
set -euo pipefail
: "${DSH_VERSION:?Set DSH_VERSION to the version to test}"
R="$(cd "$(dirname "$0")/.." && pwd)"
W="$(mktemp -d)"
trap 'rm -rf -- "$W"' EXIT
cd "$R"
artifact="$(npm pack --pack-destination "$W" --silent)"
export DSH_HOME="$W/dsh-home" DSH_TELEMETRY_MODE=DISABLED XDG_DATA_HOME="$W/data" COREPACK_HOME="$W/corepack"
if [ -z "${DSH_BIN_DIR:-}" ];then
  npm install --prefix "$W/runtime" --no-audit --no-fund --no-save "@deepseek-ai/dsh@$DSH_VERSION"
fi
DSH="${DSH_BIN_DIR:-$W/runtime/node_modules/.bin}/dsh"
test "$("$DSH" --version)" = "$DSH_VERSION"
"$DSH" plugin --profile web add "file:$W/$artifact"
test -d "$DSH_HOME/profiles/web/node_modules/dsh-disconnect-relay"
