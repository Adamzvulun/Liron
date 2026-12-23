#!/usr/bin/env bash
# Merges a PR whose head commit was passed by review (scripts/verdict-ok.sh), once every check
# on it has finished green, and unless the last checkpoint on dev is red (docs/process/CI.md).
# usage: scripts/merge-when-green.sh <pr> <full head sha> <squash|merge> "<title>" ["<message>"]
# Cloud sessions reach GitHub only through `gh api` REST. Run it in the background: it waits.
set -euo pipefail
pr=$1 sha=$2 method=$3 title=$4 message=${5:-}
repo=Adamzvulun/Liron
api() { gh api "repos/$repo/commits/$sha/check-runs?per_page=100" --jq "$1"; }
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
# has finished" isn't enough, and it is waited for by name. Each poll judges one snapshot as a
# whole, so a run made between two calls can't be half seen.
idle=0
while :; do
  verdict=$(api 'if .total_count > (.check_runs | length) then "unseen: \(.total_count)"
    elif .total_count == 0 or any(.check_runs[]; .status != "completed") then "wait"
    else [.check_runs[]
        | select(if .name == "all checks" then .conclusion != "success"
            else .conclusion != "success" and .conclusion != "skipped" and .conclusion != "neutral" end)
        | .name] as $bad
      | if ($bad | length) > 0 then "red: " + ($bad | join(", "))
        elif any(.check_runs[]; .name == "all checks") then "green"
        else "nogate" end
    end') || verdict=wait
  case $verdict in
    green) break ;;
    unseen:*)
      echo "NOT MERGED: $sha has ${verdict#unseen: } checks, more than one page of 100 shows"
      exit 1
      ;;
    red:*) echo "NOT MERGED: red checks: ${verdict#red: }"; exit 1 ;;
    nogate)
      idle=$((idle + 1))
      if [ "$idle" -ge 15 ]; then
        echo "NOT MERGED: no 'all checks' run on $sha; if its CI ran before that job existed, merge $base into the branch"
        exit 1
      fi
      ;;
    *) idle=0 ;;
  esac
  sleep 20
done
# The last checkpoint on dev with a result (checkpoint.yml), asked for after the wait. None yet
# doesn't block; an answer that can't be read does, hence the "read" each one must start with. The
# pull request that repairs dev says so.
unread() {
  echo "NOT MERGED: couldn't read $1"
  exit 1
}
body=$(gh api "repos/$repo/pulls/$pr" --jq '"read\n" + (.body // "")') && [[ $body == read* ]] ||
  unread "the text of #$pr"
if ! grep -q '^Fixes dev:' <<<"${body#read}"; then
  runs=$(gh api "repos/$repo/actions/runs?branch=dev&event=push&per_page=100" \
    --jq '"read", (.workflow_runs[] | select(.path | startswith(".github/workflows/checkpoint.yml"))
      | "\(.id):\(.conclusion):\(.run_attempt)")') && [[ $runs == read* ]] ||
    unread "the checkpoints on dev"
  # Newest first; the first that has a result decides.
  for run in ${runs#read}; do
    IFS=: read -r id conclusion attempt <<<"$run"
    if [ "$conclusion" = null ]; then
      # Still going. A first try says nothing yet; a re-run counts as red until it finishes, or an
      # older green one would decide.
      [ "$attempt" != 1 ] || continue
    else
      # The `checkpoint` job of the last try that has one, and whether any job of any try failed.
      job=$(gh api "repos/$repo/actions/runs/$id/jobs?filter=all&per_page=100" \
        --jq '"read:" + ([.jobs[] | select(.name == "checkpoint")] | max_by(.run_attempt)
            | .conclusion // "none")
          + ":" + (any(.jobs[]; .conclusion == "failure" or .conclusion == "timed_out") | tostring)') &&
        [[ $job == read:*:* ]] || unread "checkpoint run $id"
      IFS=: read -r _ job failed <<<"$job"
      case $job/$conclusion/$failed in
        success/*) break ;;
        failure/*) ;;
        # Cancelled with nothing failed is no result.
        */cancelled/false | */skipped/false) continue ;;
      esac
    fi
    echo "NOT MERGED: the checkpoint on dev is red: https://github.com/$repo/actions/runs/$id"
    echo "Fix dev first: the pull request that does says 'Fixes dev:' at the start of a line."
    echo "If GitHub failed and no test did, see docs/process/CI.md."
    exit 1
  done
fi
gh api -X PUT "repos/$repo/pulls/$pr/merge" -f merge_method="$method" -f sha="$sha" \
  -f commit_title="$title" -f commit_message="$message" --jq '"merged: \(.merged)"'
