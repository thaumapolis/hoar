#!/usr/bin/env bash
# One acceptance command, mirroring the org convention: rebuild first so checks can
# never run against a stale artifact (observed: a stale index.html invalidated a whole
# round of conclusions about the breath mechanic).
set -euo pipefail
cd "$(dirname "$0")"

: "${PLAYWRIGHT_ENTRY:?PLAYWRIGHT_ENTRY is not set -- source the dev shell first}"

# Types first, before the artifact is rebuilt: every finding is a claim about the source
# that the browser would only discover as `undefined` at runtime. TypeScript 7 is strict
# whether or not it is asked, so there is no mode where this phase is the soft one.
if ! command -v tsc >/dev/null; then
  echo "tsc is not on PATH -- run ./check.sh inside \`nix develop\`" >&2
  exit 1
fi
if ! types_out=$(tsc -p tsconfig.json 2>&1); then
  echo "src/ does not type-check:" >&2
  echo "$types_out" >&2
  exit 1
fi
echo "check: src/ checks clean under strict"

node --check src/sim.js
node --check src/app.js
node tools/build.mjs

# The artifact must be newer than everything it is built from. Simple and explicit:
# find anything modified after index.html.
newer=$(find src tools -newer index.html -type f | head -1)
if [ -n "$newer" ]; then
  echo "index.html is stale relative to $newer" >&2
  exit 1
fi

node tests/rules.test.mjs
node tests/artifact.test.mjs
echo "check: all phases passed"
