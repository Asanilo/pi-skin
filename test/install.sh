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
test ! -e "$live/src"
for dir in render open-tui tidy; do cmp "$dir/LICENSE" "$live/$dir/LICENSE"; done
for dir in "$live" "$live/open-tui" "$live/tidy"; do
  test -f "$dir/index.js"
  test ! -e "$dir/index.ts"
  node - "$dir" <<'NODE'
const {readFileSync} = require("node:fs");
const {createHash} = require("node:crypto");
const dir = process.argv[2];
const stub = readFileSync(dir + "/index.js","utf8");
const [,name,hash] = stub.match(/"(?:\.\/)(runtime-([a-f0-9]{20})\.cjs)"/);
const digest = createHash("sha256").update(readFileSync(dir + "/" + name)).digest("hex");
require("node:assert/strict").equal(hash,digest.slice(0,20));
NODE
done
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
