#!/usr/bin/env bash
# GitHub runs 20 jobs at once (#1538). A piece that would start checks stands in line here, in the
# shell, instead of joining GitHub's queue with a chat watching it (docs/process/CI.md).
#   take <pr> <draft|full|merge>  returns once the piece has a place
#   push <pr>                     take a place, then push this worktree's branch
#   drop <pr>                     give back a place that won't be used
#   list                          who holds a place, and who waits in what order
# The line is places.json on the branch claude/places, shared by every chat and changed only by a
# push without force: a write on top of another's is refused, so no place is taken twice. The repo
# is public: pull request numbers, job counts, session ids and times only.
# It schedules and is no gate: after five failed reads or writes in a row the piece goes.
source "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/asks.sh" || exit 2
die() { echo "places: $*" >&2; exit 2; }

every=60 beat=300 hold=300
# A slow answer is no failed one (parts.sh's limit): api() reads this at each call.
ASKS_TIMEOUT=${ASKS_TIMEOUT:-30}
# What ci.yml starts at once on a draft, on a full run and before a merge (tests/places.test.ts).
slots=20 draft_jobs=6 full_jobs=14 dev_jobs=10 merge_jobs=2
plan=1508 # the release plan's issue
branch=${branch_prefix}places
line() { git -C "$root" "$@"; }

# Sets `tip` (empty: no branch yet) and `state`.
get_line() {
  local found
  found=$(timeout 30 git -C "$root" ls-remote origin "refs/heads/$branch") || return 1
  tip=${found%%[[:space:]]*}
  state='{"v":1,"line":[],"held":[]}'
  [ -n "$tip" ] || return 0
  line cat-file -e "$tip^{commit}" 2>/dev/null ||
    timeout 30 git -C "$root" fetch -q origin "refs/heads/$branch" || return 1
  state=$(line show "$tip:places.json") && jq -e "$PLACES shape" >/dev/null 2>&1 <<<"$state"
}

# $1 on top of `tip`. 0 written, 1 somebody else wrote first, 2 it failed.
put_line() {
  local blob off tree commit found
  blob=$(line hash-object -w --stdin <<<"$1") &&
    # Vercel reads the settings of the commit it is given: without this it would try to build it.
    off=$(line hash-object -w --stdin <<<'{"git":{"deploymentEnabled":false}}') &&
    tree=$(printf '100644 blob %s\tplaces.json\n100644 blob %s\tvercel.json\n' "$blob" "$off" | line mktree) &&
    commit=$(line commit-tree "$tree" ${tip:+-p "$tip"} -m places) || return 2
  timeout 30 git -C "$root" push -q origin "$commit:refs/heads/$branch" 2>/dev/null && return 0
  found=$(timeout 30 git -C "$root" ls-remote origin "refs/heads/$branch") || return 2
  [ "${found%%[[:space:]]*}" != "$tip" ] || return 2
  return 1
}

# The jobs running or queued, and those promised to pieces that went but don't show yet.
busy() {
  local runs jobs id n total=0 who kind want at run
  runs=$(get "actions/runs?per_page=100" '.workflow_runs | type == "array"') || return 1
  for id in $(jq -r '.workflow_runs[] | select(.status | IN("completed", "pending", "waiting") | not) | .id' <<<"$runs"); do
    jobs=$(get "actions/runs/$id/jobs?per_page=100" '.jobs | type == "array"') || return 1
    n=$(jq '[.jobs[] | select(.status != "completed")] | length' <<<"$jobs") || return 1
    total=$((total + n))
  done
  while read -r who kind want at; do
    # Its run: made since it took the place.
    run=$(jq -r --argjson pr "$who" --arg kind "$kind" --argjson at "$at" --arg premerge "${branch_prefix}premerge-$who" '
      [.workflow_runs[] | select((.created_at | fromdateiso8601) >= $at - 60 and
        (if $kind == "merge" then .head_branch == $premerge
         else (.path | startswith(".github/workflows/ci.yml")) and any(.pull_requests[]?; .number == $pr) end))][0]
      | if . == null then "none" elif .status == "completed" then "done" else .id end' <<<"$runs") || return 1
    case $run in
      none) total=$((total + want)) ;;
      done) ;;
      *)
        jobs=$(get "actions/runs/$run/jobs?per_page=100" '.jobs | type == "array"') || return 1
        n=$(jq '[.jobs[] | select(.conclusion != "skipped")] | length' <<<"$jobs") || return 1
        [ "$n" -ge "$want" ] || total=$((total + want - n))
        ;;
    esac
  done < <(jq -r --argjson pr "$pr" --argjson now "$now" --argjson hold "$hold" \
    '.held[] | select(.pr != $pr and $now - .at < $hold) | "\(.pr) \(.kind) \(.jobs) \(.at)"' <<<"$state")
  echo "$total"
}

# One look at the line: 0 the place is taken, 1 wait, 2 another wrote first, 3 a failure.
look() {
  local new at used result
  get_line || return 3
  now=$(date +%s)
  # Me in the line: the time I joined is kept for an hour after my last beat.
  new=$(jq -c --argjson pr "$pr" --arg kind "$kind" --argjson jobs "$need" --arg sid "$sid" \
    --argjson fix "$fix" --argjson rank "$rank" --argjson now "$now" --argjson beat "$beat" --argjson hold "$hold" '
    ([.line[] | select(.pr == $pr and $now - .beat < 3600)][0]) as $old
    | .held |= map(select($now - .at < $hold))
    | .line |= map(select(.pr != $pr and $now - .beat < 3600))
    | .line += [{$pr, $kind, $jobs, $sid, $fix, $rank, joined: ($old.joined // $now), left: false,
        beat: (if $old != null and ($old.left | not) and $old.kind == $kind and $now - $old.beat < $beat
               then $old.beat else $now end)}]' <<<"$state") || return 3
  at=$(jq --argjson pr "$pr" --argjson now "$now" "$PLACES"' in_line($now) | map(.pr) | index($pr)' <<<"$new") || return 3
  # Only the first counts the jobs, so that the others cost no calls.
  if [ "$at" = 0 ]; then
    used=$(busy) || return 3
    if [ "$used" = 0 ] || [ $((used + need)) -le "$slots" ]; then
      new=$(jq -c --argjson pr "$pr" --arg kind "$kind" --argjson jobs "$need" --arg sid "$sid" --argjson now "$now" \
        '.line |= map(select(.pr != $pr)) | .held |= map(select(.pr != $pr)) + [{$pr, $kind, $jobs, $sid, at: $now}]' \
        <<<"$new") || return 3
      put_line "$new"
      result=$?
      [ "$result" != 0 ] || return 0
      return $((result + 1))
    fi
  fi
  # A beat, joining, or a rank read at last: nothing is written while nothing of mine changed.
  if jq -e --argjson pr "$pr" --argjson old "$state" \
    '[.line[] | select(.pr == $pr)] != [$old.line[] | select(.pr == $pr)]' >/dev/null <<<"$new"; then
    put_line "$new"
    result=$?
    [ "$result" = 0 ] || return $((result + 1))
  fi
  joined=yes
  [ -n "$said" ] || echo "places: #$pr waits, $(jq -nr "$PLACES $((at + 1)) | nth") in line, for $need of $slots jobs"
  said=yes
  return 1
}

# Writes what the jq filter $1 makes of the line, over the others' writes.
amend() {
  local new
  for _ in 1 2 3; do
    get_line || continue
    new=$(jq -c --argjson pr "$pr" --argjson now "$(date +%s)" "$1" <<<"$state") && put_line "$new" && return 0
  done
  return 1
}

# The repair of a red dev goes first; then the earliest release that names the piece. Sets `fix`
# and `rank`; fails while GitHub doesn't answer.
read_rank() {
  local pull table
  pull=$(get "pulls/$pr" '.number') || return 1
  # A full run into dev has four browser parts, not eight (#1866).
  [ "$kind $(jq -r .base.ref <<<"$pull")" != "full $dev_branch" ] || need=$dev_jobs
  ! jq -r '.body // ""' <<<"$pull" | grep -q '^Fixes dev:' || fix=true
  table=$(get "issues/$plan" '.body | type == "string"') || return 1
  # Through files: a pull request's JSON can be longer than an argument may be.
  rank=$(jq -n --argjson pr "$pr" --slurpfile pull <(echo "$pull") --slurpfile plan <(echo "$table") '
    $pull[0] as $pull | $plan[0] as $plan
    | ([$pull.body // "" | scan("(?i)\\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):? +#([0-9]+)")[0] | tonumber] + [$pr]) as $mine
    | [$plan.body | split("\n")[] | select(startswith("| **")) | [scan("#([0-9]+)")[0] | tonumber]]
    | [to_entries[] | select(.value - (.value - $mine) != []) | .key][0] // 999') || rank=999
}

# Out of the line, keeping the time of joining for when it comes back.
leave() {
  [ -n "$joined" ] || return 0
  joined=''
  amend '.line |= map(if .pr == $pr then .left = true | .beat = $now else . end)' && return 0
  echo "places: couldn't leave the line; #$pr is passed over once its beat is old" >&2
}

take() {
  pr=$1 kind=$2
  [[ $pr =~ ^[0-9]+$ ]] || die "usage: places.sh take <pr> <draft|full|merge>"
  case $kind in
    draft) need=$draft_jobs ;;
    full) need=$full_jobs ;;
    merge) need=$merge_jobs ;;
    *) die "usage: places.sh take <pr> <draft|full|merge>" ;;
  esac
  sid=''
  [ -z "${CLAUDE_CODE_REMOTE_SESSION_ID:-}" ] || sid=session_${CLAUDE_CODE_REMOTE_SESSION_ID#cse_}
  fix=false rank=999
  local ranked=''
  joined='' said=''
  local failed=0 nap='' result wait
  trap 'kill "$nap" 2>/dev/null; leave' EXIT
  trap 'exit 143' INT TERM HUP
  while :; do
    # No rank is no failure, but a read that failed is tried again.
    [ -n "$ranked" ] || ! read_rank || ranked=yes
    look
    result=$?
    wait=$((every + RANDOM % (every / 4 + 1)))
    case $result in
      0) joined='' && break ;;
      1) failed=0 ;;
      2) wait=$((RANDOM % 3)) ;;
      *)
        failed=$((failed + 1))
        if [ "$failed" -ge 5 ]; then
          echo "places: couldn't read or write the line five times; #$pr goes without a place"
          leave
          return 0
        fi
        ;;
    esac
    # In the background, so that a signal is acted on at once.
    sleep "$wait" &
    nap=$!
    wait "$nap"
  done
  echo "places: #$pr has a place ($need jobs)"
}

case ${1:-} in
  take) take "${2:-}" "${3:-}" ;;
  push)
    [[ ${2:-} =~ ^[0-9]+$ ]] || die "usage: places.sh push <pr>"
    mine=$(git symbolic-ref --quiet --short HEAD) || die "this worktree is on no branch"
    [ "$mine" != "$dev_branch" ] && [ "$mine" != "$live_branch" ] || die "$mine is never pushed to"
    there=$(git ls-remote origin "refs/heads/$mine") || there=''
    if [ "${there%%[[:space:]]*}" = "$(git rev-parse HEAD)" ]; then
      echo "places: nothing to push"
      exit 0
    fi
    # A push to a pull request that is ready starts the full run.
    as=draft
    ! pull=$(get "pulls/$2" '.number') || [ "$(jq .draft <<<"$pull")" != false ] || as=full
    take "$2" "$as"
    git push origin "$mine"
    ;;
  drop)
    [[ ${2:-} =~ ^[0-9]+$ ]] || die "usage: places.sh drop <pr>"
    pr=$2
    amend '.held |= map(select(.pr != $pr))' || die "couldn't give #$pr's place back; it is forgotten in 5 minutes"
    ;;
  list)
    get_line || die "can't read the line"
    jq -r --argjson now "$(date +%s)" --argjson hold "$hold" "$PLACES"'
      def who: "#\(.pr) \(.kind), \(.jobs) jobs" + (if .sid == "" then "" else ", \(.sid)" end);
      [(.held[] | select($now - .at < $hold) | "holds  \(who), since \(.at | clock)"),
       (in_line($now) | to_entries[] | "\(.key + 1 | nth)    \(.value | who), since \(.value.joined | clock)")]
      | if . == [] then "nobody holds a place or waits" else .[] end' <<<"$state"
    ;;
  *) die "usage: places.sh take <pr> <draft|full|merge> | push <pr> | drop <pr> | list" ;;
esac
