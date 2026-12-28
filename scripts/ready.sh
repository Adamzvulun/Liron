#!/usr/bin/env bash
# The only way a draft pull request is marked ready (#1488, docs/process/CI.md): its head commit has
# the verdicts the merge needs (#1723), its draft run is green on that exact commit, and every browser
# spec that went red on an earlier run of it passes here. CI.md names the two exceptions: the repair
# of a red dev needs no PASS, and the short way (#1783) neither a PASS nor the draft's run. Run right
# after the push: on any other, it waits for the draft's run and ends NOT READY while a PASS is missing.
# Then it takes a place among GitHub's jobs (places.sh), marks it ready, and waits for
# the full run: the last line is its result, and the exit is non-zero unless green (#1538). Run it in
# the PR's worktree, in the background: it waits.
# Run again on a pull request that is ready already (it was stopped while waiting), it marks nothing,
# takes no place, and only waits for that run's result.
# usage: [E2E_PORT=...] [E2E_LOCK=<lane's lock>] scripts/ready.sh <pr>
set -euo pipefail
pr=${1:?usage: ready.sh <pr>}
repo=Adamzvulun/Liron
cd "$(dirname "$0")/.."
taken=''
no() {
  # A place that won't be used goes back; if that fails, it is forgotten in 5 minutes.
  [ -z "$taken" ] || scripts/places.sh drop "$pr" >&2 || true
  echo "NOT READY: $*"
  exit 1
}
# A read that fails is asked for again: after the wait, giving up at once would cost the turn.
tried() {
  local out n=1
  until out=$("$@"); do
    [ "$n" -lt 4 ] || { echo "$out" && return 1; }
    n=$((n + 1))
    sleep 10
  done
  echo "$out"
}
read_pr() {
  local found
  found=$(tried gh api "repos/$repo/pulls/$pr" \
    --jq '"\(.state) \(.draft) \(.head.sha) \(.head.ref) \(.created_at) \(.mergeable) \(.base.ref)"') || no "couldn't read #$pr"
  read -r state draft now branch since mergeable base <<<"$found"
}
open_draft() {
  [ "$state $draft" = 'open true' ] || no "#$pr isn't an open draft (state $state, draft $draft)"
}
look() {
  read_pr
  open_draft
}
# Right after a push GitHub can still name the old commit for the pull request (#1756): the start waits
# up to a minute for it to agree with the branch. A branch that moves meanwhile was pushed again.
agreed() {
  local found head first='' n=0
  while :; do
    read_pr
    [ "$state" = open ] || return 0
    found=$(tried timeout 30 git ls-remote origin "refs/heads/$branch") || no "couldn't read the branch $branch"
    head=${found%%[[:space:]]*}
    first=${first:-$head}
    [ "$head" = "$first" ] || no "the head moved from $first to $head; run this again"
    [ "$now" != "$head" ] || return 0
    [ "$n" -lt 6 ] ||
      no "after a minute #$pr still names $now and its branch is at ${head:-no commit}; run this again"
    n=$((n + 1))
    sleep 10
  done
}
# The repair of a red dev, marked as places.sh and merge-when-green.sh know it.
repair() {
  local body
  body=$(tried gh api "repos/$repo/pulls/$pr" --jq '"read\n" + (.body // "")') && [[ $body == read* ]] ||
    no "couldn't read the text of #$pr"
  grep -q '^Fixes dev:' <<<"${body#read}"
}
# The short way (#1783, CI.md): decided by the files alone, the old path of a rename among them.
# Whatever can't be read, or an empty list, is today's way.
short() {
  local from files file scope
  # browser-scope.sh reads HEAD.
  [ "$(git rev-parse HEAD)" = "$sha" ] || return 1
  from=$(git merge-base "origin/$base" "$sha") || return 1
  files=$(git diff --name-only --no-renames "$from" "$sha") && [ -n "$files" ] || return 1
  # Never the gate's own files, a hook, the database or a workflow that acts on live data.
  local never='scripts/(browser-scope|ready|merge-when-green|verdict-ok)\.sh$|\.claude/hooks/|supabase/'
  never+='|\.github/workflows/(db-migrate|backup|tarab|keep-alive)\.yml$'
  ! grep -qE "^($never)" <<<"$files" || return 1
  scope=$(scripts/browser-scope.sh "$from") || return 1
  [ "$scope" != false ] || return 0
  while IFS= read -r file; do
    case $file in
      src/* | public/* | welcome/* | tests/e2e/* | docs/design/landing/copy.md) return 1 ;;
      .github/workflows/* | tests/*.test.ts | docs/* | .claude/* | *.md) ;;
      *) return 1 ;;
    esac
  done <<<"$files"
}
# The merge's own question (verdict-ok.sh, asked as merge-when-green.sh asks), so the two can't differ.
# A PASS that is only missing is left in `lacks`; anything else it refuses ends here.
verdicts() {
  local said
  lacks=''
  tried git fetch --quiet origin "+refs/heads/$base:refs/remotes/origin/$base" \
    "+refs/heads/$branch:refs/remotes/origin/$branch" >/dev/null || no "couldn't fetch $base and $branch"
  said=$(scripts/verdict-ok.sh "$sha" "origin/$base") && return
  said=${said#NOT MERGED: }
  [[ $said == 'no '*' PASS covers '* ]] || no "$said"
  repair || short || lacks=$said
}
red_specs() { node scripts/second-tries.ts red "$branch" "$since"; }
here() {
  [ "$(git rev-parse HEAD)" = "$sha" ] || no "this checkout isn't at $sha, the head of #$pr"
  local dirty
  dirty=$(git status --porcelain) || no "couldn't read the tree's state"
  [ -z "$dirty" ] || no "the tree isn't clean: $dirty"
}
# The draft's run, on this commit and no other. Nothing that hasn't finished is taken as green.
draft_run() {
  local polls=0 idle=0 failed=0 verdict
  while :; do
    if verdict=$(gh api "repos/$repo/commits/$sha/check-runs?per_page=100" --jq '
      if .total_count > (.check_runs | length) then "unseen"
      elif any(.check_runs[]; .status != "completed") then "wait"
      else ([.check_runs[] | select(.name | startswith("draft checks"))] | max_by(.id)) as $gate
        | if $gate == null then "none" else $gate.conclusion end
      end'); then
      failed=0
    else
      failed=$((failed + 1)) verdict=wait
      [ "$failed" -lt 5 ] || no "couldn't read the checks of $sha"
    fi
    case $verdict in
      success) return ;;
      wait) idle=0 ;;
      none)
        idle=$((idle + 1))
        [ "$idle" -lt 30 ] || no "no draft run on $sha after 10 minutes (a PR that conflicts gets none)"
        ;;
      unseen) no "$sha has more than one page of checks" ;;
      *) no "the draft run on $sha is not green: $verdict" ;;
    esac
    polls=$((polls + 1))
    [ "$polls" -lt 270 ] || no "the draft run on $sha hasn't finished after 90 minutes"
    sleep 20
  done
}

# The `all checks` runs of the commit, through $1.
gate() {
  gh api "repos/$repo/commits/$sha/check-runs?check_name=all%20checks&per_page=100" --jq "$1"
}
# Waits until `$1` says other than "wait", prints the last line and ends.
outcome() {
  local failed=0 polls=0 end
  while :; do
    if end=$("$1"); then
      failed=0
    else
      failed=$((failed + 1)) end=wait
      [ "$failed" -lt 5 ] || { end='unknown, its checks can’t be read' && break; }
    fi
    [ "$end" = wait ] || break
    polls=$((polls + 1))
    [ "$polls" -lt 270 ] || { end='unknown, not finished after 90 minutes' && break; }
    sleep 20
  done
  [ "$end" = success ] || { echo "FULL RUN NOT GREEN ($end): #$pr at $sha" && exit 1; }
  echo "FULL RUN GREEN: #$pr at $sha"
  exit 0
}
# Ready already: the `all checks` of the newest CI run on the commit, once that whole run is done.
# An earlier ready's run is older; a draft's run has none, so it is waited past.
newest_run() {
  local suite
  suite=$(gh api "repos/$repo/actions/runs?head_sha=$sha&event=pull_request&per_page=100" --jq '
    [.workflow_runs[] | select(.path | startswith(".github/workflows/ci.yml"))] | max_by(.id)
    | if . == null or .status != "completed" then 0 else .check_suite_id end') || return 1
  gate "[.check_runs[] | select(.check_suite.id == $suite)] | max_by(.id)
    | if .status == \"completed\" then .conclusion else \"wait\" end"
}
# Only those made since it was marked ready here: $before is the last from before.
since_marked() {
  gate "[.check_runs[] | select(.id > $before)] | max_by(.id)
    | if .status == \"completed\" then .conclusion else \"wait\" end"
}

agreed
if [ "$state $draft" = 'open false' ]; then
  sha=$now
  [ "$(git rev-parse HEAD)" = "$sha" ] || no "#$pr is ready, and this checkout isn't at $sha, its head"
  echo "READY: #$pr at $sha (it was ready already)"
  outcome newest_run
fi
open_draft
sha=$now
verdicts
if [ -n "$lacks" ]; then
  # The end of this wait is what tells the lead to start the review; a PASS may come during it.
  draft_run
  verdicts
  [ -z "$lacks" ] || no "draft checks green; $lacks"
fi
specs=$(red_specs) || no "$specs"
run=()
[ -z "$specs" ] || here
for spec in $specs; do
  if [ -f "$spec" ]; then run+=("$spec"); else echo "$spec went red earlier and is no longer there (deleted or renamed): not run here; the full run covers it"; fi
done

waiting=''
if short; then
  echo "The short way: the full run starts beside the review, without waiting for the draft's."
else
  draft_run &
  waiting=$!
  trap 'kill "$waiting" 2>/dev/null || true' EXIT
fi

if [ ${#run[@]} -gt 0 ]; then
  echo "Red on an earlier run of #$pr, run here on $sha: ${run[*]}"
  # Phone and computer, GitHub's browser, two workers at most; @timing alone, as in ci.yml.
  play() {
    CHROMIUM_HEADLESS_SHELL=playwright PHONE_ALL=1 flock "${E2E_LOCK:-/tmp/waymark-e2e.lock}" \
      npx playwright test "${run[@]}" --trace off --pass-with-no-tests "$@"
  }
  { play --grep-invert @timing --workers 2 && play --grep @timing --workers 1; } ||
    no "a spec that was red earlier is red here"
  here
else
  echo "No browser spec to run here."
fi

[ -z "$waiting" ] || wait "$waiting" || exit 1
# A run that was still going may have turned red meanwhile, and the head may have moved.
unchanged() {
  later=$(tried red_specs 2>/dev/null) || no "$later"
  [ "$later" = "$specs" ] || no "another spec has gone red meanwhile; run this again"
  look
  [ "$now" = "$sha" ] || no "the head moved from $sha to $now; run this again"
}
unchanged
scripts/places.sh take "$pr" full || no "stopped while waiting for a place"
taken=yes
# The wait can be long: looked at again.
unchanged
# GitHub works it out only when asked (null meanwhile), as merge-when-green.sh waits for it.
for _ in 1 2 3 4 5 6; do
  [ "$mergeable" = null ] || break
  sleep 10
  look
done
[ "$now" = "$sha" ] || no "the head moved from $sha to $now; run this again"
[ "$mergeable" != false ] || no "#$pr conflicts with its base, so no run would start; merge the base in"
# An `all checks` from before (ready, back to draft, ready) is not this run's.
before=$(tried gate '[.check_runs[].id] | max // 0') || no "couldn't read the checks of $sha"
# Asked again: a review may have asked for changes during the wait.
verdicts
[ -z "$lacks" ] || no "$lacks"
# verdicts has just fetched the branch: the pull request's answer can be behind it.
later=$(git rev-parse "origin/$branch")
[ "$later" = "$sha" ] || no "the head moved from $sha to $later; run this again"
gh api -X POST "repos/$repo/pulls/$pr/ccr/ready_for_review" >/dev/null || no "GitHub refused to mark #$pr ready"
taken=''
echo "READY: #$pr at $sha"

outcome since_marked
