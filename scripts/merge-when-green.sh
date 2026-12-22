#!/usr/bin/env bash
# Merges a PR whose head commit was passed by review (scripts/verdict-ok.sh), once every check
# on it has finished green (docs/process/CI.md).
# usage: scripts/merge-when-green.sh <pr> <full head sha> <squash|merge> "<title>" ["<message>"]
# Cloud sessions reach GitHub only through `gh api` REST. Run it in the background: it waits.
set -euo pipefail
pr=$1 sha=$2 method=$3 title=$4 message=${5:-}
repo=Adamzvulun/Liron
api() { gh api "repos/$repo/commits/$sha/check-runs" --jq "$1"; }
# A PR that conflicts with its base never starts CI: say so instead of waiting forever.
for _ in 1 2 3 4 5 6; do
  state=$(gh api "repos/$repo/pulls/$pr" --jq .mergeable_state)
  [ "$state" != unknown ] && break
  sleep 10
done
if [ "$state" = dirty ]; then echo "NOT MERGED: #$pr conflicts with its base; merge the base in first"; exit 1; fi
# No merge without a review of this exact commit.
base=$(gh api "repos/$repo/pulls/$pr" --jq .base.ref)
head=$(gh api "repos/$repo/pulls/$pr" --jq .head.ref)
cd "$(dirname "$0")/.."
git fetch --quiet origin "+refs/heads/$base:refs/remotes/origin/$base" \
  "+refs/heads/$head:refs/remotes/origin/$head" || { echo "NOT MERGED: couldn't fetch $base and $head"; exit 1; }
scripts/verdict-ok.sh "$sha" "origin/$base"
# `all checks` needs the other jobs, so GitHub makes its run only once they are done: "every run
# has finished" isn't enough, and it is waited for by name.
idle=0
while :; do
  if [ "$(api '.total_count')" -gt 0 ] && [ "$(api '[.check_runs[]|select(.status!="completed")]|length')" = 0 ]; then
    [ "$(api '[.check_runs[]|select(.name=="all checks")]|length')" -gt 0 ] && break
    idle=$((idle + 1))
    if [ "$idle" -ge 15 ]; then
      echo "NOT MERGED: no 'all checks' run on $sha; if its CI ran before that job existed, merge $base into the branch"
      exit 1
    fi
  else
    idle=0
  fi
  sleep 20
done
bad=$(api '[.check_runs[]|select(.conclusion!="success" and .conclusion!="skipped" and .conclusion!="neutral")|.name]|join(", ")')
if [ -n "$bad" ]; then echo "NOT MERGED: red checks: $bad"; exit 1; fi
gh api -X PUT "repos/$repo/pulls/$pr/merge" -f merge_method="$method" -f sha="$sha" \
  -f commit_title="$title" -f commit_message="$message" --jq '"merged: \(.merged)"'
