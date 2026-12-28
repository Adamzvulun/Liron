#!/usr/bin/env bash
# Can the change from <base> to HEAD reach the app or its browser tests? Prints true or false, for
# the browser jobs of a pull request into dev (ci.yml). Only what is listed here is skipped: a path
# nobody thought of runs everything.
# usage: scripts/browser-scope.sh <base>
set -euo pipefail
# On its own line: a failure here must fail the job, not read as "nothing changed". --no-renames
# lists a moved file's old path too.
changed=$(git diff --name-only --no-renames "$1" HEAD)
full=false
[ -n "$changed" ] || full=true
while IFS= read -r file; do
  case $file in
    # Looks harmless below, but isn't: served as it is, or run by the browser jobs themselves.
    src/*.md | public/* | welcome/* | tests/e2e/* | docs/design/landing/copy.md | \
      scripts/browser-scope.sh | scripts/changed-specs.sh | scripts/draft-was-green.sh) full=true ;;
    # Neither the build nor a spec reads these; unit and database tests run in `check` anyway.
    docs/* | .claude/* | supabase/* | *.md | scripts/*.sh | \
      scripts/why-lost.ts | scripts/blind-records.ts | scripts/dashboard-refresh/* | \
      .github/workflows/delete-branches.yml | \
      src/*.test.ts | src/*.test.tsx | tests/*.test.ts) ;;
    '') ;;
    *) full=true ;;
  esac
done <<<"$changed"
echo "$full"
