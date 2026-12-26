#!/usr/bin/env bash
# Install a tested snapshot or operate on an existing managed copy.
set -euo pipefail
umask 077
export LC_ALL=C
cd "$(dirname "$0")/.."
# npm prepends this checkout's dev host. Check and load the user's Pi instead.
if [[ -n "${npm_lifecycle_event:-}" ]]; then
  export PATH=${PATH#"$PWD/node_modules/.bin:"}
fi
agent="$HOME/.pi/agent"
mode=deploy
dry=false
die() { printf '%s\n' "$*" >&2; exit 1; }
while (( $# )); do
  case "$1" in
    --rollback|--install|--uninstall) mode=${1#--} ;;
    --dry-run) dry=true ;;
    --agent-dir) shift; agent=${1:?Missing agent directory} ;;
    *) die "Unknown option: $1" ;;
  esac
  shift
done
agent=$(realpath -m "$agent")
parent="$agent/local"
live="$parent/pi-skin"
backups="$parent/.pi-skin-backups"
[[ "$agent" != / && ! -L "$parent" && ! -L "$live" && ! -L "$backups" ]] || die "Unsafe installation path"
if ! $dry; then
  mkdir -p "$parent"
  exec 9>>"$parent/.pi-skin.lock"
  flock -n 9 || die "Another deployment is active"
fi
node scripts/profile.mjs "$mode" "$agent"
stamp=$(date -u +%Y%m%d-%H%M%S-%N)
if [[ "$mode" == uninstall ]]; then
  if $dry; then echo "Ready to remove $live"; exit 0; fi
  node scripts/profile.mjs "$mode" "$agent" "$parent/.pi-skin-removed-$stamp"
  mv -T -- "$live" "$parent/.pi-skin-removed-$stamp/package"
  if [[ -d "$backups" ]]; then mv -T -- "$backups" "$parent/.pi-skin-removed-$stamp/versions"; fi
  echo "Removed. Restart Pi. Backup: $parent/.pi-skin-removed-$stamp"
  exit 0
fi
if $dry; then tmp=$(mktemp -d); else tmp=$(mktemp -d "$parent/.skin-stage.XXXXXXXX"); fi
new="$tmp/release"
old=""
cleanup() {
  if [[ -n "$old" && -d "$old" && ! -e "$live" ]]; then
    mv -T -- "$old" "$live"
  fi
  rm -rf -- "$tmp"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
if [[ "$mode" == rollback ]]; then
  shopt -s nullglob
  versions=("$backups"/20*-*)
  (( ${#versions[@]} )) || die "No deployment backup exists"
  previous=${versions[-1]}
  [[ -d "$previous" && ! -L "$previous" ]] || die "Invalid backup"
  echo "Restoring $previous"
  cp -a -- "$previous" "$new"
else
  [[ -z $(git status --porcelain --untracked-files=normal) ]] || die "Commit or set aside local changes before deploying."
  rev=$(git rev-parse --verify HEAD)
  echo "Testing $rev"
  mkdir "$tmp/source"
  git archive "$rev" | tar -x -C "$tmp/source"
  (
    cd "$tmp/source"
    expected=$(node -p 'require("./package.json").peerDependencies["@earendil-works/pi-coding-agent"]')
    actual=$(pi --version)
    echo "Verifying with Pi $actual"
    node -e 'process.exit(process.argv[1].split(" || ").includes(process.argv[2]) ? 0 : 1)' "$expected" "$actual" || die "Pi version mismatch ($actual, expected $expected). Check compatibility before deploying."
    install_flags=(--prefer-offline --no-fund --no-audit --ignore-scripts --legacy-peer-deps)
    npm ci --include=dev "${install_flags[@]}"
    npm ci --prefix open-tui --omit=dev "${install_flags[@]}"
    npm run check
    mkdir "$new"
    node scripts/build.mjs "$new"
    cp -R -- open-tui/node_modules "$new/open-tui/"
    cd "$new"
    npm ci --omit=dev "${install_flags[@]}"
    printf '%s\n' "$rev" > .revision
  )
fi
(
  cd "$new"
  node --input-type=commonjs - <<'NODE'
const {existsSync}=require('node:fs');
for(const sub of ['.', './open-tui', './tidy']){
  const pkg=require(sub+'/package.json');
  for(const f of [...pkg.pi.extensions,...(pkg.pi.themes??[])]) if(!existsSync(sub+'/'+f)) throw Error('Missing '+f);
}
require.resolve('pi-better-render/vendor/mathjax.cjs');
require('@resvg/resvg-js');
require.resolve('diff',{paths:[process.cwd()+'/open-tui']});
NODE
)
node scripts/check-release.mjs "$new" "$tmp/check"
if $dry; then echo "Dry run passed. No changes to $live"; exit 0; fi
if [[ "$mode" == install ]]; then
  # Prepare a rollback path before modifying the profile.
  mv -T -- "$new" "$live"
  if ! node scripts/profile.mjs activate "$agent" "$parent/.pi-skin-setup-$stamp"; then
    mv -T -- "$live" "$new"
    exit 1
  fi
  echo "Installed. Restart Pi. Original settings: $parent/.pi-skin-setup-$stamp"
  exit 0
fi
mkdir -p "$backups"
old="$backups/$stamp"
[[ ! -e "$old" ]] || die "Backup already exists"
mv -T -- "$live" "$old"
mv -T -- "$new" "$live"
printf 'Active: %s\nBackup: %s\nRestart Pi to load this release.\n' "$live" "$old"
