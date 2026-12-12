#!/usr/bin/env bash
set -euo pipefail
: "${DSH_SOURCE:?Set DSH_SOURCE to a built DSH Git checkout with its development dependencies}"
R="$(cd "$(dirname "$0")/.." && pwd)"
d="$DSH_SOURCE/packages/llm/llm-retry/tests"
for f in "$DSH_SOURCE/node_modules/.bin/vitest" "$d";do test -e "$f";done
target="$(mktemp -d "$d/relay-integration.XXXXXXXX")"
trap 'rm -rf -- "$target"' EXIT
cp "$R"/{index.mjs,relay-core.mjs,templates.mjs} "$R/test/relay.host.spec.ts" "$target/"
cp -R "$R/skills" "$target/"
schema="${DSH_RELAY_SCHEMA_MODULE:?Set DSH_RELAY_SCHEMA_MODULE to the installed @deepseek-ai/schemastery package directory}"
test -f "$schema/package.json"
mkdir -p "$target/node_modules/@deepseek-ai"
ln -s "$schema" "$target/node_modules/@deepseek-ai/schemastery"
cd "$DSH_SOURCE"
node_modules/.bin/vitest run "$target/relay.host.spec.ts"
if [ -n "${DSH_RELAY_CODEX_QUOTA_MODULE:-}" ]; then
  test -f "$DSH_RELAY_CODEX_QUOTA_MODULE"
  cp "$R/test/relay.subscription.spec.ts" "$target/"
  node_modules/.bin/vitest run "$target/relay.subscription.spec.ts" -t 'audit:'
fi
