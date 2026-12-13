#!/usr/bin/env bash
# Run in a fresh local environment. Every model request goes to the loopback fixture.
set -euo pipefail
: "${DSH_VERSION:?Set DSH_VERSION to an exact host version}"
R="$(cd "$(dirname "$0")/.." && pwd)"
W="$(mktemp -d)"
cleanup(){
  if [ -n "${web_pid:-}" ];then kill "$web_pid" 2>/dev/null || true; fi
  if [ -n "${api_pid:-}" ];then kill "$api_pid" 2>/dev/null || true; fi
  wait 2>/dev/null || true
  rm -rf -- "$W"
}
trap cleanup EXIT
cd "$R"
export DSH_HOME="$W/dsh-home" DSH_TELEMETRY_MODE=DISABLED RELAY_TEST_KEY=local-fixture-only
export RELAY_FIXTURE_DIR="$W/fixture-workspace"
export RELAY_API_PORT="${RELAY_API_PORT:-37921}" RELAY_WEB_PORT="${RELAY_WEB_PORT:-37922}"
export RELAY_API_URL="http://127.0.0.1:$RELAY_API_PORT" RELAY_WEB_URL="http://127.0.0.1:$RELAY_WEB_PORT"
mkdir -p "$RELAY_FIXTURE_DIR" "$DSH_HOME/storages"
if [ -n "${RELAY_TEST_PACKAGE:-}" ];then
  artifact="$(basename -- "$RELAY_TEST_PACKAGE")"
  cp -- "$RELAY_TEST_PACKAGE" "$W/$artifact"
  cmp "$RELAY_TEST_PACKAGE" "$W/$artifact"
else
  artifact="$(npm pack --pack-destination "$W" --silent)"
fi
node --input-type=module - "$W/$artifact" <<'JS'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
console.log('DSH',process.env.DSH_VERSION,'Node',process.version,'artifact SHA256',createHash('sha256').update(readFileSync(process.argv[2])).digest('hex'))
JS
if [ -z "${DSH_BIN_DIR:-}" ];then
  npm install --prefix "$W/runtime" --no-audit --no-fund --no-save "@deepseek-ai/dsh@$DSH_VERSION"
fi
if [ -z "${RELAY_PLAYWRIGHT:-}" ];then
  npm install --prefix "$W/browser" --no-audit --no-fund --no-save playwright@1.61.1
  "$W/browser/node_modules/.bin/playwright" install chromium
  export RELAY_PLAYWRIGHT="$W/browser/node_modules/playwright/index.mjs"
fi
DSH="${DSH_BIN_DIR:-$W/runtime/node_modules/.bin}/dsh"
test "$("$DSH" --version)" = "$DSH_VERSION"
"$DSH" plugin --profile web add "file:$W/$artifact"
if [ "${RELAY_QUOTA_TOOL:-0}" = 1 ];then
  extra="$(cd test/quota-tool && npm pack --pack-destination "$W" --silent)"
  "$DSH" plugin --profile web add "file:$W/$extra"
fi
for package in "$@"; do "$DSH" plugin --profile web add "$package"; done
file="$DSH_HOME/profiles/web/cordis.patch.yml"
sed -i '/^\[\]$/d' "$file"
cat >> "$file" <<'YAML'

- id: disconnect-relay
  config:
    promptSeconds: 4
    customTransient: true
    transientRetries: 3
    transientSeconds: 8
    retryProviders: relay-old
- id: ui-settings-general
  name: "@deepseek-ai/dsh-client-ui-settings-general"
  config:
    welcomeNoticeVersion: 2026-09-28.1
YAML
node --input-type=module <<'JS'
import fs from 'node:fs'
const id='992a75b8-9595-4e71-98b3-9f73433ffad4'
const now=new Date().toISOString()
fs.writeFileSync(process.env.DSH_HOME+'/storages/workspace.json',JSON.stringify({
  unit:{name:'workspace',version:2},
  global:{initialized:true,workspaceIds:[id],archivedSessionIds:[],pinnedSessionIds:[]},
  tables:{workspaces:{[id]:{path:process.env.RELAY_FIXTURE_DIR,title:'fixture-workspace',sessionIds:[],createdAt:now,updatedAt:now}}},
}))
JS
sed "s/37921/$RELAY_API_PORT/g" test/mock-overlay.yml > "$W/overlay.yml"
if [ "${RELAY_RESTART_TEST:-0}" = 2 ]; then
cat >> "$W/overlay.yml" <<'YAML'
- insert:
    - id: session-auto-resume
      name: "@deepseek-ai/dsh-session-auto-resume"
      config:
        policy: resume
        unsettledPolicy: resume
YAML
fi
node test/mock-provider.mjs >"$W/api.log" 2>&1 &
api_pid=$!
if [ "${RELAY_RESTART_TEST:-0}" != 0 ]; then
  export RELAY_DSH_BINARY="$DSH" RELAY_PATCH="$W/overlay.yml"
  node test/web-restart.mjs
  exit 0
fi
"$DSH" --profile web --patch "$W/overlay.yml" --host 127.0.0.1 --port "$RELAY_WEB_PORT" --no-open >"$W/web.log" 2>&1 &
web_pid=$!
for ((i=0;i<240;i++));do
  if grep -q 'dsh web: http' "$W/web.log" 2>/dev/null && curl -sS -o /dev/null "$RELAY_WEB_URL/";then break;fi
  if ! kill -0 "$web_pid" 2>/dev/null;then sed -E 's/token=[^ &]+/token=REDACTED/g' "$W/web.log" | tail -30; exit 1;fi
  sleep .35
done
export TEST_WEB_TOKEN="$(sed -nE 's/.*[?&]token=([A-Za-z0-9_-]+).*/\1/p' "$W/web.log" | head -1)"
if [ -z "$TEST_WEB_TOKEN" ];then tail -n 30 "$W/web.log" | sed -E 's/token=[^ &]+/token=REDACTED/g'; exit 1; fi
node "${RELAY_WEB_TEST_SCRIPT:-test/web-e2e.mjs}"
if [ "${RELAY_QUOTA_TOOL:-0}" = 1 ];then
  test ! -e "$RELAY_FIXTURE_DIR/quota-called.txt"
  echo 'PASS fixture: quota tool body never executed'
fi
