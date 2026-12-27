#!/usr/bin/env bash
# Local-only QA, no real provider or account. Linux/WSL, Node 24+, Playwright
# Chromium and a preinstalled DSH CLI with its original dependency tree.
set -euo pipefail
: "${DSH_CLI:?absolute path to the installed DSH lib/bin.js}"
: "${RELAY_PACKAGE:?absolute path to the frozen candidate tgz}"
: "${RELAY_PLAYWRIGHT:?absolute path to Playwright index.mjs}"
: "${RELAY_CHROMIUM:?absolute path to a working Chromium executable}"
[[ "$DSH_CLI" = /* && "$RELAY_PACKAGE" = /* ]]
base=$(cd "$(dirname "$0")" && pwd)
r=$(mktemp -d "${TMPDIR:-/tmp}/relay008-web-XXXXXX")
export DSH_HOME="$r/dsh" XDG_CONFIG_HOME="$r/config" XDG_CACHE_HOME="$r/cache" XDG_DATA_HOME="$r/data" XDG_STATE_HOME="$r/state"
# Set RELAY_NPM_CACHE to a pre-seeded cache if this host needs one.
export npm_config_offline=true npm_config_ignore_scripts=true npm_config_update_notifier=false
export npm_config_cache="${RELAY_NPM_CACHE:-$r/npm}" DSH_TELEMETRY_MODE=DISABLED
export HOME="$r/home" RELAY_FIXTURE_DIR="$r/files" RELAY_TEST_KEY=local-fixture-only
export RELAY_API_PORT="${RELAY_API_PORT:-42085}" RELAY_WEB_PORT="${RELAY_WEB_PORT:-42086}"
export RELAY_API_URL="http://127.0.0.1:$RELAY_API_PORT" RELAY_WEB_URL="http://127.0.0.1:$RELAY_WEB_PORT"
mkdir -p "$HOME" "$RELAY_FIXTURE_DIR"
printf 'R008 seed\n' > "$RELAY_FIXTURE_DIR/seed.txt"
unset http_proxy https_proxy all_proxy HTTP_PROXY HTTPS_PROXY ALL_PROXY
export NODE_USE_ENV_PROXY=0
node "$DSH_CLI" --version
sha256sum "$RELAY_PACKAGE"
echo "Evidence: $r"
# Local fixture installation: do not invoke DSH's package manager. Its
# dependency solver can make registry requests even with npm_config_offline.
profile="$DSH_HOME/profiles/web"; installed="$profile/node_modules/dsh-disconnect-relay"
mkdir -p "$installed" "$profile/node_modules/@deepseek-ai"
tar xzf "$RELAY_PACKAGE" --strip-components=1 -C "$installed"
schema=$(node -e 'const M=require("module"),p=require("path"),fs=require("fs"),r=M.createRequire(process.argv[1]);let d=p.dirname(r.resolve("@deepseek-ai/schemastery"));while(d!==p.dirname(d)){const f=p.join(d,"package.json");if(fs.existsSync(f)&&JSON.parse(fs.readFileSync(f)).name==="@deepseek-ai/schemastery"){console.log(d);process.exit(0)}d=p.dirname(d)}process.exit(1)' "$DSH_CLI")
ln -s "$schema" "$profile/node_modules/@deepseek-ai/schemastery"
printf '%s\n' '{"name":"dsh-profile-web","private":true,"dependencies":{"dsh-disconnect-relay":"*"},"dsh":{"profile":{"bundles":["@deepseek-ai/dsh-base","@deepseek-ai/dsh-web-app","dsh-disconnect-relay"]}}}' > "$profile/package.json"
printf '[]\n' > "$profile/cordis.yml"
printf '[]\n' > "$profile/cordis.patch.yml"
sed "s/37921/$RELAY_API_PORT/g" "$base/mock-overlay.yml" > "$r/overlay.yml"
ap='' hp=''
cleanup(){
  if [[ -n $ap ]]; then kill "$ap" 2>/dev/null || :; fi
  if [[ -n $hp ]]; then kill "$hp" 2>/dev/null || :; fi
  sed -i -E 's/token=[^ &]+/token=REDACTED/g' "$r/web.log" 2>/dev/null || :
}
trap cleanup EXIT
node "$base/auto-continue-provider.mjs" > "$r/mock.log" 2>&1 & ap=$!
node "$DSH_CLI" --profile web --patch "$r/overlay.yml" --host 127.0.0.1 --port "$RELAY_WEB_PORT" --no-open > "$r/web.log" 2>&1 & hp=$!
for i in $(seq 1 60); do
  kill -0 "$hp" && kill -0 "$ap" || exit 3
  grep -q 'dsh web: http' "$r/web.log" && break
  sleep 1
done
export TEST_WEB_TOKEN="$(sed -nE 's/.*[?&]token=([A-Za-z0-9_-]+).*/\1/p' "$r/web.log" | head -1)"
[[ -n $TEST_WEB_TOKEN ]]
set +e
timeout 180 node "$base/auto-continue-web.mjs" 2>&1 | sed -E 's/token=[A-Za-z0-9_-]+/token=REDACTED/g' | tee "$r/e2e.log"
e=${PIPESTATUS[0]}
set -e
curl -fsS --max-time 10 "$RELAY_API_URL/test/stats" > "$r/traffic.json"
exit "$e"
