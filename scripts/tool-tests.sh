#!/usr/bin/env bash
# The tests in tests/ that judge only the team's own tools (#1816): no change to the game, its docs,
# another test or a browser test's helper can turn one red, so they are left out when nothing else changed. A test not named
# here always runs. tests/tool-tests.test.ts fails a named one that starts to read the game's files in
# the usual ways; a path kept in a variable is not seen.
# Prints an `--exclude` for each when every file changed from <base> to <head> is one of those, else
# nothing: all tests run. So does a list of changes that is empty or can't be read.
# usage: tool-tests.sh <base> [<head>]
set -uo pipefail
TOOL_TESTS=(
  asks backup-work before-push blind-records checkpoint-due ci-all-checks dashboard dashboard-refresh
  delete-branches draft-was-green guards-registered hourly lead-guard memory merge-gate parts places
  planted-bugs project-settings pulse ready red-then-green script-modes second-tries tidy tool-tests
  why-lost why-record write-guard
)
changed=$(git diff --name-only --no-renames "${1:?usage: tool-tests.sh <base> [<head>]}" "${2:-HEAD}" --) || exit 0
[ -n "$changed" ] || exit 0
while IFS= read -r file; do
  # Only what no named test reads: whatever else changed, or a path nobody thought of, runs
  # everything. In tests/ that is another test or a helper in e2e/; the rest runs everything.
  case $file in
    *tsconfig*.json | tests/e2e/*.config.ts | *.gitignore | docs/process/* | docs/archive/*) exit 0 ;;
    tests/*.test.ts)
      name=${file#tests/}
      [[ " ${TOOL_TESTS[*]} " != *" ${name%.test.ts} "* ]] || exit 0
      ;;
    src/* | content/* | api/* | supabase/* | public/* | art/* | welcome/* | index.html | \
      vercel.json | playwright.config.ts | docs/* | tests/e2e/*.ts) ;;
    *) exit 0 ;;
  esac
done <<<"$changed"
printf -- '--exclude=tests/%s.test.ts\n' "${TOOL_TESTS[@]}"
echo "Only the game changed: ${#TOOL_TESTS[@]} test files of the team's own tools are left out." >&2
