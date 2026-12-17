#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
agent=$(mktemp -d)
trap 'rm -rf -- "$agent"' EXIT
export PI_OFFLINE=1 PI_SKIP_VERSION_CHECK=1 PI_CODING_AGENT_DIR="$agent"
run_skin() { bash scripts/deploy.sh --agent-dir "$agent" "$@"; }
echo '{"packages":["npm:pi-open-tui@0.4.10",{"source":"npm:pi-tidy"},"npm:pi-better-render","./example"],"theme":"system","other":true}' > "$agent/settings.json"
echo '{"header":true,"other":1}' > "$agent/open-tui.json"
cp "$agent/settings.json" "$agent/original.json"
run_skin --install
live="$agent/local/pi-skin"
test -f "$live/src/home/header.ts"
test ! -e "$live/test"
if run_skin --install 2>"$agent/repeat.log"; then exit 1; fi
grep -q "Already configured" "$agent/repeat.log"
node - "$agent" <<'NODE'
const dir = process.argv[2];
const assert = require("node:assert/strict");
const settings = require(dir+"/settings.json");
assert.deepEqual(settings.packages,["./example","./local/pi-skin/open-tui","./local/pi-skin/tidy","./local/pi-skin"]);
assert.equal(require(dir+"/open-tui.json").header,false);
require("node:fs").writeFileSync(dir+"/settings.json",JSON.stringify({...settings,other:2}));
NODE
echo previous > "$live/.revision"
run_skin
test "$(cat "$live/.revision")" = "$(git rev-parse HEAD)"
run_skin --rollback
test "$(cat "$live/.revision")" = previous
run_skin --uninstall
test ! -e "$live"
node - "$agent" <<'NODE'
const dir = process.argv[2];
const assert = require("node:assert/strict");
assert.deepEqual(require(dir+"/settings.json"),{...require(dir+"/original.json"),other:2});
assert.deepEqual(require(dir+"/open-tui.json"),{header:true,other:1});
NODE
echo "Install, upgrade, rollback and removal passed"
