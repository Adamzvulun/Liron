#!/usr/bin/env bash
# The browser specs a pull request changed, for ci.yml to run five times each (#1087).
# Usage: changed-specs.sh BASE_SHA [MAX]. Prints at most MAX files, the most changed (lines added plus deleted) first; the
# rest are named in a warning, never dropped in silence: the four full parts run them once, which
# a draft pull request has only when it is marked ready.
set -euo pipefail
base=${1:?usage: changed-specs.sh BASE_SHA [MAX]}
max=${2:-6}
# A deleted spec has nothing to run; --no-renames lists a moved one under its new name.
all=$(git diff --numstat --no-renames --diff-filter=d "$base" HEAD -- 'tests/e2e/*.spec.ts' |
  awk -F '\t' '{ print $1 + $2 "\t" $3 }' | sort -t $'\t' -k1,1nr -k2 | cut -f2)
[ -n "$all" ] || exit 0
sed -n "1,${max}p" <<<"$all"
left=$(sed "1,${max}d" <<<"$all" | tr '\n' ' ')
if [ -n "$left" ]; then
  note="More than $max specs changed, so these are not run 5 times (only the four full parts run them, never on a draft): $left"
  echo "::warning title=Not every changed spec is repeated::$note" >&2
  if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then echo "**Warning:** $note" >>"$GITHUB_STEP_SUMMARY"; fi
fi
