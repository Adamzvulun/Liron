#!/usr/bin/env bash
# Did the draft's run on this commit pass? Prints true or false (#1816): on true the full run leaves
# out what the draft ran on the same commit (ci.yml). Only the newest `draft checks`, the name of a
# draft into dev alone, ending in `success` is true; anything else, or nothing that can be read, is false, so the checks run.
# usage: draft-was-green.sh <the pull request's head sha>   (GH_TOKEN and GITHUB_REPOSITORY set)
set -uo pipefail
sha=${1-}
say() {
  echo "draft checks on ${sha:-no commit}: $2" >&2
  echo "$1"
  exit 0
}
[[ $sha =~ ^[0-9a-f]{40}$ ]] || say false 'not a commit, so this run does the checks'
newest=$(timeout 30 gh api \
  "repos/${GITHUB_REPOSITORY-}/commits/$sha/check-runs?check_name=draft%20checks&per_page=100" \
  --jq 'if .total_count > (.check_runs | length) then "more than a page"
    else (.check_runs | max_by(.id)) as $run
      | if $run == null then "none" elif $run.status != "completed" then $run.status
        else $run.conclusion end
    end') || say false 'they can’t be read, so this run does the checks'
[ "$newest" = success ] || say false "the newest is ${newest:-empty}, so this run does the checks"
say true 'success, so this run does not repeat the changed specs or the planted bugs'
