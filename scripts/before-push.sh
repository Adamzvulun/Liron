#!/usr/bin/env bash
# What ci.yml's `check` job runs on a pull request and a builder can run here (#1379,
# docs/process/CI.md). Every step runs, then the failed ones are listed. By default only the quick
# part (#1782): types, lint, formatting, a build with the first load’s script limit, and the unit
# tests the change reaches. The draft's run on GitHub does the rest. `--all` does everything here:
# every test that guards a file, the new tests on the old code, the changed test files fourteen
# hours ahead of UTC (#1539), and planted bugs in the listed files the change can move (#1738; what
# that misses: planted-bugs.sh). For a change to the game only, the tests of the team's own tools are
# left out, as on GitHub (scripts/tool-tests.sh).
# The build goes beside the logs, so `dist/` (which a running E2E preview serves) is left alone.
# Nothing is committed, staged or merged: uncommitted work is checked as a commit that no branch points to.
# Usage: before-push.sh [--all] ["No behavior change: <why>"]   (the message that commit would have)
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
export NO_COLOR=1
logs=$(mktemp -d "${TMPDIR:-/tmp}/before-push.XXXXXX") || exit 1
lock=${VITEST_LOCK:-/tmp/waymark-vitest.lock}
failed=()
start=$SECONDS

timeout 30 git fetch -q origin dev || echo "WARNING: could not fetch dev; comparing with the last origin/dev seen."
behind=$(git rev-list --count HEAD..origin/dev) || exit 1

# Runs COMMAND with the machine's one vitest lock, and writes down how long it waited for it.
locked() {
  local t=$SECONDS
  (
    flock 9 || exit 1
    echo $((SECONDS - t)) >"$logs/waited"
    "$@"
  ) 9>>"$lock"
}

# How long the step that began at $1 took; a locked one says its wait apart.
took() {
  local all=$((SECONDS - $1)) waited
  if [ -f "$logs/waited" ]; then
    waited=$(<"$logs/waited")
    echo "waited ${waited}s, worked $((all - waited))s"
  else
    echo "${all}s"
  fi
}

# step NAME LINES_PATTERN COMMAND...: on a failure, shows the log from the pattern on.
step() {
  local name=$1 from=$2 t=$SECONDS log
  log="$logs/${1// /-}.log"
  shift 2
  rm -f "${logs:?}/waited"
  if "$@" >"$log" 2>&1; then
    echo "ok      $name ($(took "$t"))"
    return
  fi
  echo "FAILED  $name ($(took "$t")), all of it in $log"
  if grep -qE "$from" "$log"; then sed -nE "\\#$from#,\$p" "$log" | head -n 80; else tail -n 40 "$log"; fi
  failed+=("$name")
}

# The test files that guard files: everything in tests/, and any test elsewhere that reads the
# disk. Picked by what they are, so a new one needs no list.
guards() {
  find tests -name '*.test.ts' -not -path 'tests/e2e/*' || return 1
  # grep exits 1 when it finds nothing, which is no failure.
  grep -rlE "from '(node:)?(fs|fs/promises|child_process)'|import\.meta\.glob|\?raw['\"]" \
    src supabase/tests --include='*.test.ts' --include='*.test.tsx' || [ $? = 1 ]
}

# The test files this branch and the uncommitted work changed, and the one in tests/ named like a
# changed file: a shell script's test imports nothing that would lead to it.
touched() {
  local base changed file name
  base=$(git merge-base origin/dev HEAD) &&
    changed=$(git diff --name-only --no-renames "$base" -- && git ls-files --others --exclude-standard) ||
    return 1
  while read -r file; do
    if [[ $file =~ ^(src|supabase/tests|tests)/.*\.test\.tsx?$ && -f $file ]]; then echo "$file"; fi
    name=${file##*/}
    if [ -f "tests/${name%.*}.test.ts" ]; then echo "tests/${name%.*}.test.ts"; fi
  done <<<"$changed"
}

# The test files the change can reach (`--changed` follows imports), and with --all those that
# guard files, or else those it touched.
unit() {
  local reached every more files
  reached=$(npx vitest list --filesOnly --changed origin/dev) || return 1
  if [ -n "$all" ]; then
    more=$(guards) || return 1
  else
    more=$(touched) && every=$(npx vitest list --filesOnly) || return 1
    # As many as there are: a forced trigger (a migration, a config file; vite.config.ts) named
    # them, not the imports, and the slow guards in tests/ with them.
    if [ "$(wc -l <<<"$reached")" = "$(wc -l <<<"$every")" ]; then
      reached=$(sed "s|^$PWD/||" <<<"$reached" | grep -v '^tests/') || [ $? = 1 ] || return 1
    fi
  fi
  files=$(printf '%s\n' "$more" "$reached" | sed "s|^$PWD/||; /^$/d" | sort -u)
  # As GitHub: a change to the game alone leaves out the tests of the team's own tools (#1816).
  local leave from
  from=$(git merge-base origin/dev HEAD) && commit || return 1
  leave=$(bash scripts/tool-tests.sh "$from" "$head" | sed 's/^--exclude=//') || return 1
  if [ -n "$leave" ]; then files=$(grep -vxF "$leave" <<<"$files") || [ $? = 1 ] || return 1; fi
  # With no file named, vitest would run the whole suite.
  [ -n "$files" ] || return 0
  # shellcheck disable=SC2086 # test paths have no spaces
  locked npx vitest run $files --maxWorkers=2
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
# Sets `head`.
commit() {
  local dirty tree
  head=HEAD
  dirty=$(git status --porcelain) || return 1
  if [ -n "$dirty" ] || [ -n "$message" ]; then
    cp "$(git rev-parse --git-path index)" "$logs/index" &&
      GIT_INDEX_FILE="$logs/index" git add -A &&
      tree=$(GIT_INDEX_FILE="$logs/index" git write-tree) &&
      head=$(git commit-tree "$tree" -p HEAD -m "${message:-Not committed yet}") || return 1
  fi
}
red() {
  commit && locked node scripts/red-then-green.ts origin/dev "$head"
}
zone() {
  commit && locked node scripts/red-then-green.ts --zone origin/dev "$head"
}
# The listed files of planted-bugs.sh that this branch and the uncommitted work can move.
moved() {
  local changed
  commit && changed=$(git diff --name-only --no-renames "origin/dev...$head" --) || return 1
  mapfile -t changed <<<"$changed"
  bash scripts/planted-bugs.sh --moved "${changed[@]}"
}
planted() {
  # shellcheck disable=SC2086 # listed paths have no spaces
  locked bash scripts/planted-bugs.sh $picked
}
all='' message=''
for arg; do
  case $arg in
    --all) all=1 ;;
    -*)
      echo "Unknown option: $arg" >&2
      exit 2
      ;;
    *) message=$arg ;;
  esac
done

step types 'error TS' npm run typecheck
step lint '^/' npx eslint .
step format '^\[warn\]' npx prettier --check .
step 'unit tests' 'Failed (Suites|Tests)|Unhandled Error|Startup Error' unit
step 'first load size' '^::error' size
if [ -n "$all" ]; then
  step 'new tests on old code' '^::error' red
  step 'far time zone tests' 'Failed (Suites|Tests)|Unhandled Error|Startup Error' zone
  # No listed file moved: no step.
  if ! picked=$(moved); then
    echo 'FAILED  planted bugs: could not tell which files the change can move'
    failed+=('planted bugs')
  elif [ -n "$picked" ]; then
    step 'planted bugs' '^LOW ' planted
  fi
fi

echo
echo "Took $((SECONDS - start))s. Full output: $logs"
if [ "$behind" != 0 ]; then
  echo "WARNING: this branch is $behind commit(s) behind origin/dev. CI tests it merged into dev, so it can pass here and fail there."
fi
left='Not run here, left to GitHub’s draft run: the tests that guard files, the new tests on old code, the far time zone tests and planted bugs (--all runs them).'
if [ ${#failed[@]} -gt 0 ]; then
  [ -n "$all" ] || echo "$left"
  printf 'Failed: %s\n' "$(printf '%s, ' "${failed[@]}" | sed 's/, $//')"
  exit 1
fi
if [ -n "$all" ]; then
  echo 'All passed.'
else
  echo 'All quick checks passed.'
  echo "$left"
fi
