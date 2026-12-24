#!/usr/bin/env bash
# What ci.yml's `check` job runs on a pull request and a builder can run here (#1379,
# docs/process/CI.md): types, lint, formatting, unit tests, a build with the first load’s script
# limit, and the new tests on the old code. Every step runs, then the failed ones are listed.
# The build goes beside the logs, so `dist/` (which a running E2E preview serves) is left alone.
# Nothing is committed, staged or merged: uncommitted work is checked as a commit that no branch points to.
# Usage: before-push.sh ["No behavior change: <why>"]   (the message that commit would have)
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
export NO_COLOR=1
logs=$(mktemp -d "${TMPDIR:-/tmp}/before-push.XXXXXX") || exit 1
lock=${VITEST_LOCK:-/tmp/waymark-vitest.lock}
failed=()
start=$SECONDS

timeout 30 git fetch -q origin dev || echo "WARNING: could not fetch dev; comparing with the last origin/dev seen."
behind=$(git rev-list --count HEAD..origin/dev) || exit 1

# step NAME LINES_PATTERN COMMAND...: on a failure, shows the log from the pattern on.
step() {
  local name=$1 from=$2 t=$SECONDS log
  log="$logs/${1// /-}.log"
  shift 2
  if "$@" >"$log" 2>&1; then
    echo "ok      $name ($((SECONDS - t))s)"
    return
  fi
  echo "FAILED  $name ($((SECONDS - t))s), all of it in $log"
  if grep -qE "$from" "$log"; then sed -nE "\\#$from#,\$p" "$log" | head -n 80; else tail -n 40 "$log"; fi
  failed+=("$name")
}

# The test files the change can reach (`--changed` follows imports only), and those that guard
# files: everything in tests/, and any test elsewhere that reads the disk. Picked by what they
# are, so a new one needs no list.
unit() {
  local reached found readers
  reached=$(npx vitest list --filesOnly --changed origin/dev) || return 1
  found=$(find tests -name '*.test.ts' -not -path 'tests/e2e/*') || return 1
  # grep exits 1 when it finds nothing, which is no failure.
  readers=$(grep -rlE "from '(node:)?(fs|fs/promises|child_process)'|import\.meta\.glob|\?raw['\"]" \
    src supabase/tests --include='*.test.ts' --include='*.test.tsx') || [ $? = 1 ] || return 1
  # shellcheck disable=SC2046 # test paths have no spaces
  flock "$lock" npx vitest run $(printf '%s\n' "$found" "$readers" "$reached" | sed "s|^$PWD/||" | sort -u) --maxWorkers=2
}

# ci.yml's build and size step, with its fake database address.
size() {
  VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_e2e \
    npx vite build --outDir "$logs/dist" --emptyOutDir && node scripts/first-load.ts "$logs/dist"
  local status=$?
  rm -rf "${logs:?}/dist"
  return $status
}

# red-then-green reads commits, so uncommitted work becomes one, through a copy of the index.
red() {
  local head=HEAD dirty tree
  dirty=$(git status --porcelain) || return 1
  if [ -n "$dirty" ] || [ -n "$message" ]; then
    cp "$(git rev-parse --git-path index)" "$logs/index" &&
      GIT_INDEX_FILE="$logs/index" git add -A &&
      tree=$(GIT_INDEX_FILE="$logs/index" git write-tree) &&
      head=$(git commit-tree "$tree" -p HEAD -m "${message:-Not committed yet}") || return 1
  fi
  flock "$lock" node scripts/red-then-green.ts origin/dev "$head"
}
message=${1:-}

step types 'error TS' npm run typecheck
step lint '^/' npx eslint .
step format '^\[warn\]' npx prettier --check .
step 'unit tests' 'Failed (Suites|Tests)|Unhandled Error|Startup Error' unit
step 'first load size' '^::error' size
step 'new tests on old code' '^::error' red

echo
echo "Took $((SECONDS - start))s. Full output: $logs"
if [ "$behind" != 0 ]; then
  echo "WARNING: this branch is $behind commit(s) behind origin/dev. CI tests it merged into dev, so it can pass here and fail there."
fi
if [ ${#failed[@]} -gt 0 ]; then
  printf 'Failed: %s\n' "$(printf '%s, ' "${failed[@]}" | sed 's/, $//')"
  exit 1
fi
echo 'All passed.'
