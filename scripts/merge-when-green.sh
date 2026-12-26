#!/usr/bin/env bash
# Merges a PR whose head commit was passed by review (scripts/verdict-ok.sh), once every check
# on it has finished green, unless the last checkpoint on dev is red, and, when the base has moved
# since those checks, once the tests pass on the two together (docs/process/CI.md). Into dev, a
# piece for players waits while a release's notes are open (#1596). Never a draft,
# nor a commit on which a full check didn't run. The test of the two together takes a place among
# GitHub's jobs first (places.sh, #1538).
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
# A draft's CI leaves the full browser tests out (#1393). Only a clear "false" goes on.
draft=$(gh api "repos/$repo/pulls/$pr" --jq .draft)
if [ "$draft" != false ]; then echo "NOT MERGED: #$pr is a draft; mark it ready, which runs the full checks"; exit 1; fi
# No merge without a review of this exact commit.
base=$(gh api "repos/$repo/pulls/$pr" --jq .base.ref)
head=$(gh api "repos/$repo/pulls/$pr" --jq .head.ref)
cd "$(dirname "$0")/.."
git fetch --quiet origin "+refs/heads/$base:refs/remotes/origin/$base" \
  "+refs/heads/$head:refs/remotes/origin/$head" || { echo "NOT MERGED: couldn't fetch $base and $head"; exit 1; }
scripts/verdict-ok.sh "$sha" "origin/$base"
# Which parts make a full set, by the ci.yml of this very commit: eight parts of the browser tests,
# with the changed specs in two halves or (a commit from before #1567) whole. Whole only while the
# base's ci.yml has them whole too, or from a branch that left ci.yml alone, so that no pull request
# gets fewer parts for itself once the base has the halves. Anything else is refused.
# shortcut: `whole` can go once main, dev and every open pull request make the halves.
ci=.github/workflows/ci.yml
of() { seq -s, -f "%g of $1" 1 "$1"; }
parts() { git show "$1:$ci" | sed -nE 's/^ *\{"part":"((changed specs )?[0-9]+ of [0-9]+)".*/\1/p' | paste -sd,; }
ours=$(parts "$sha") || { echo "NOT MERGED: couldn't read $ci of $sha"; exit 1; }
# The parts in the file's order: the draft's three, then the full run's.
halves="changed specs 1 of 3,changed specs 2 of 3,changed specs 3 of 3,$(of 8),changed specs 1 of 2,changed specs 2 of 2"
if [ "$ours" = "$halves" ]; then
  old=false
elif [ "$ours" = "$(of 8)" ] && { [ "$(parts "origin/$base")" = "$ours" ] ||
  { fork=$(git merge-base "$sha" "origin/$base") && git diff --quiet "$fork" "$sha" -- "$ci"; }; }; then
  old=true
else
  echo "NOT MERGED: $ci of $sha doesn't make a full set of the browser tests' parts (it says: ${ours:-none}); merge $base into the branch"
  exit 1
fi
unread() {
  echo "NOT MERGED: couldn't read $1"
  exit 1
}
# The last checkpoint on dev with a result (checkpoint.yml): `red` is its run if it is red, else
# empty. None yet isn't red; an answer that can't be read refuses, hence the "read" each one must
# start with. pulse.sh's checkpoint() follows these rules: change the two together.
checkpoint_red() {
  local runs run id conclusion attempt job failed
  red=''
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
    red=$id
    break
  done
}
# Does the pull request's text say it repairs dev?
says_fixes_dev() {
  local body
  body=$(gh api "repos/$repo/pulls/$pr" --jq '"read\n" + (.body // "")') && [[ $body == read* ]] ||
    unread "the text of #$pr"
  grep -q '^Fixes dev:' <<<"${body#read}"
}
version_at() {
  local v
  v=$(gh api "repos/$repo/contents/package.json?ref=$1" \
    --jq '"read:" + (.content | gsub("\\s"; "") | @base64d | fromjson | .version | strings)') &&
    [[ $v == read:?* ]] || unread "the version in package.json at $1"
  echo "${v#read:}"
}
# While a release's notes are open (a pull request into dev that changes package.json's version), a
# piece for players waits: it would be in the release and not in its notes (#1596, CI.md).
release_notes() {
  [ "$base" = dev ] || return 0
  local files open line n head named theirs ours fork before
  # What players don't get: tools, docs and tests. A name git has to quote counts as theirs.
  files=$(git diff --name-only --no-renames "origin/$base...$sha") || unread "the files of #$pr"
  grep -qvE '^((docs|\.claude|scripts|\.github|tests)/|(src|supabase|plugins)/.*\.test\.tsx?$)' \
    <<<"$files" || return 0
  open=$(gh api "repos/$repo/pulls?state=open&base=dev&per_page=100&page=1" \
    --jq '"read", (if type == "array" and length < 100 then .[] else error("no list, or cut off") end
      # Our own branches only: the repo is public, and a fork must not hold our pieces.
      | select((.head.repo.full_name // "" | ascii_downcase) == ("'"$repo"'" | ascii_downcase))
      | "\(.number) \(.head.sha) \(.body // "" | split("\n")
          | any(.[]; startswith("Lands before:") and test("#'"$pr"'([^0-9]|$)")))")') &&
    [[ $open == read* ]] || unread "the open pull requests into dev"
  while read -r line; do
    [ "$line" != read ] && [ -n "$line" ] || continue
    [[ $line =~ ^([0-9]+)\ ([0-9a-f]{40})\ (true|false)$ ]] ||
      unread "all of the open pull requests into dev"
    n=${BASH_REMATCH[1]} head=${BASH_REMATCH[2]} named=${BASH_REMATCH[3]}
    [ "$n" != "$pr" ] || continue
    theirs=$(version_at "$head") || { echo "$theirs"; exit 1; }
    ours=$(git show "origin/$base:package.json" | jq -r '"read:" + (.version | strings)') &&
      [[ $ours == read:?* ]] || unread "the version on $base"
    [ "$theirs" != "${ours#read:}" ] || continue
    # A branch from before the last release has the old version and changes nothing.
    fork=$(gh api "repos/$repo/compare/$base...$head?per_page=1" \
      --jq '"read:" + .merge_base_commit.sha') && [[ $fork =~ ^read:[0-9a-f]{40}$ ]] ||
      unread "where #$n left $base"
    before=$(version_at "${fork#read:}") || { echo "$before"; exit 1; }
    [ "$theirs" != "$before" ] || continue
    [ "$named" != true ] || continue
    # A repair of dev, and dev is red: the line alone is not enough.
    if says_fixes_dev; then
      checkpoint_red
      [ -z "$red" ] || continue
    fi
    echo "NOT MERGED: #$pr waits for #$n, the open notes of release $theirs: merged beside them, it would be in the release and not in its notes."
    echo "Ways through: #$n merges first; or its text has a line 'Lands before: #$pr'; or, while the checkpoint on dev is red, this one's text says 'Fixes dev:' (docs/process/CI.md)."
    exit 1
  done <<<"$open"
}
# Asked here, so that a refused merge costs no wait and no place, and again after the wait.
release_notes
# On the way out from here on, merged or not (not from the refusals above): browser tests that passed
# only on a second try go into their issue (docs/process/CI.md). It never changes what was decided.
# Also removes the branch of a merge's test.
pushed=''
finish() {
  [ -z "$pushed" ] || git push --quiet origin ":refs/heads/$scratch" 2>/dev/null || echo "Left the branch $scratch"
  # The pull request's own commits too, newest first: an earlier one may have needed a second try.
  local commits
  commits=$(git rev-list --first-parent --max-count=20 "origin/$base..$sha") || commits=''
  # shellcheck disable=SC2086 # one argument to a commit
  node scripts/second-tries.ts record "$sha" $commits ||
    echo "SECOND TRIES NOT RECORDED (see above). This changes nothing about the merge."
}
trap finish EXIT
# `all checks` needs the other jobs, so GitHub makes its run only once they are done: "every run
# has finished" isn't enough, and it is waited for by name. Each poll judges one snapshot as a
# whole, so a run made between two calls can't be half seen.
# What ci.yml makes on a pull request that isn't a draft, besides `all checks` itself
# (tests/ci-all-checks.test.ts keeps the two alike). Each must have run and ended in success, in the
# same run as `all checks`: GitHub counts a skipped check as passed, and one commit can hold a
# draft's run too (#1393).
full='["check","planted bugs","races","proof","browser (timing)","browser (changed specs 1 of 2)","browser (changed specs 2 of 2)","browser (1 of 8)","browser (2 of 8)","browser (3 of 8)","browser (4 of 8)","browser (5 of 8)","browser (6 of 8)","browser (7 of 8)","browser (8 of 8)"]'
whole='["check","planted bugs","races","proof","browser (timing)","browser (changed specs)","browser (1 of 8)","browser (2 of 8)","browser (3 of 8)","browser (4 of 8)","browser (5 of 8)","browser (6 of 8)","browser (7 of 8)","browser (8 of 8)"]'
idle=0
while :; do
  verdict=$(api 'if .total_count > (.check_runs | length) then "unseen: \(.total_count)"
    elif .total_count == 0 or any(.check_runs[]; .status != "completed") then "wait"
    else [.check_runs[]
        | select(if .name == "all checks" then .conclusion != "success"
            else .conclusion != "success" and .conclusion != "skipped" and .conclusion != "neutral" end)
        | .name] as $bad
      | if ($bad | length) > 0 then "red: " + ($bad | join(", "))
        elif any(.check_runs[]; .name == "all checks") | not then "nogate"
        else .check_runs as $runs
          | [ ($runs[] | select(.name == "all checks") | .check_suite.id) as $suite
              | [$runs[] | select(.check_suite.id == $suite)] as $mine
              # Both halves when its run made either: its ci.yml is the merge with the base.
              | (if '"$old"' and (any($mine[]; .name | test("^browser \\(changed specs \\d")) | not)
                  then '"$whole"' else '"$full"' end) as $want
              | ($want[] as $name
                  | [$mine[] | select(.name == $name) | .conclusion] as $ends
                  | select($ends == [] or any($ends[]; . != "success"))
                  | $name + " (" + (if $ends == [] then "missing" else $ends | join(", ") end) + ")"),
                ($mine[].name | select(test("^browser \\((changed specs( \\d+ of \\d+)?|\\d+ of \\d+)\\)$"))
                  | select(. as $n | $want | index($n) | not) | . + " (from another split)") ]
          | if length > 0 then "unrun: " + (unique | join(", ")) else "green" end
        end
    end') || verdict=wait
  case $verdict in
    green) break ;;
    unseen:*)
      echo "NOT MERGED: $sha has ${verdict#unseen: } checks, more than one page of 100 shows"
      exit 1
      ;;
    red:*) echo "NOT MERGED: red checks: ${verdict#red: }"; exit 1 ;;
    unrun:*)
      echo "NOT MERGED: the full checks didn't run: ${verdict#unrun: }; merge $base into the branch to run CI again"
      exit 1
      ;;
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
# The checks above ran on the base as it was then. If it has moved since, the unit and database tests
# run on GitHub on the result, the base with the head in it, before the merge (premerge.yml,
# docs/process/CI.md). No commit goes on the branch, so the verdicts stand.
scratch=claude/premerge-$pr
look() {
  git fetch --quiet origin "+refs/heads/$base:refs/remotes/origin/$base" &&
    tip=$(git rev-parse "origin/$base") || unread "the tip of $base"
}
# Was $tip in what the pull request's own run tested? GitHub fixes the merge it tests when it makes
# the run. The minute: too close to call counts as moved, and so does no run, or a pull request
# moved to this base since (a stacked one): its run never had it.
had_by_own_run() {
  ! git merge-base --is-ancestor "$tip" "$sha" || return 0
  local made events at
  made=$(gh api "repos/$repo/actions/runs?head_sha=$sha&event=pull_request&per_page=100" \
    --jq '"read", ([.workflow_runs[] | select(.path | startswith(".github/workflows/ci.yml"))
      | .created_at | fromdateiso8601] | min // 0)') && [[ $made == read$'\n'* ]] ||
    unread "the pull request's own run"
  made=${made#read$'\n'}
  (($(git log -1 --format=%ct "$tip") < made - 60)) || return 1
  events=$(gh api --paginate "repos/$repo/issues/$pr/events?per_page=100" \
    --jq '"read", (.[] | select(.event == "base_ref_changed" or .event == "automatic_base_change_succeeded")
      | .created_at | fromdateiso8601)') && [[ $events == read* ]] || unread "the events of #$pr"
  for at in $events; do
    [ "$at" = read ] || ((at < made)) || return 1
  done
}
test_merge() {
  local tree merge found id='' status='' conclusion='' polls=0 failed=0
  # A place among GitHub's jobs first (#1538): dev may move during the wait, so it is read after.
  scripts/places.sh take "$pr" merge || {
    echo "NOT MERGED: stopped while waiting for a place"
    exit 1
  }
  look
  tree=$(git merge-tree --write-tree "$tip" "$sha") &&
    merge=$(git commit-tree "$tree" -p "$tip" -p "$sha" -m "premerge: #$pr into $base") || {
    echo "NOT MERGED: couldn't merge $sha into today's $base; merge $base into the branch"
    exit 1
  }
  # --force: over what an earlier time left there, if it couldn't be removed.
  git push --quiet --force origin "$merge:refs/heads/$scratch" || {
    echo "NOT MERGED: couldn't push $scratch"
    exit 1
  }
  pushed=yes
  echo "$base moved since #$pr was tested: testing the two together, on $merge"
  while :; do
    # One failed read among many is waited out; five in a row are not.
    if found=$(gh api "repos/$repo/actions/runs?head_sha=$merge&event=push&per_page=100" \
      --jq '"read", (.workflow_runs[] | select(.path | startswith(".github/workflows/premerge.yml"))
        | "\(.id):\(.status):\(.conclusion)")') && [[ $found == read* ]]; then
      failed=0
      IFS=: read -r id status conclusion <<<"$(sed -n 2p <<<"$found")"
      [ "$status" != completed ] || break
    else
      failed=$((failed + 1))
      [ "$failed" -lt 5 ] || unread "the run on $merge"
    fi
    polls=$((polls + 1))
    if [ -z "$id" ] && [ "$polls" -ge 12 ]; then
      echo "NOT MERGED: no run started on $scratch ($merge) in 2 minutes; merge $base into the branch"
      exit 1
    fi
    # 30 minutes, GitHub's queue included: giving up early sends the next try to its back.
    if [ "$polls" -ge 180 ]; then
      echo "NOT MERGED: after 30 minutes the run on $merge isn't done: https://github.com/$repo/actions/runs/$id"
      exit 1
    fi
    sleep 10
  done
  [ "$conclusion" != success ] || return 0
  local link="https://github.com/$repo/actions/runs/$id" job
  if [ "$conclusion" != failure ]; then
    echo "NOT MERGED: the run on the merge ended '$conclusion', with no result: $link"
    exit 1
  fi
  echo "NOT MERGED: $base and #$pr disagree: red on today's $base with the pull request in it: $link"
  # What failed, as far as GitHub says; the link has the rest.
  for job in $(gh api "repos/$repo/actions/runs/$id/jobs?per_page=100" \
    --jq '.jobs[] | select(.conclusion == "failure") | .id'); do
    gh api "repos/$repo/check-runs/$job/annotations?per_page=50" \
      --jq '.[] | select(.annotation_level == "failure" and .path != ".github")
        | "  \(.path):\(.start_line) \((.title | select(. != "")) // .message | split("\n")[0])"' ||
      echo "  (couldn't read what failed)"
  done
  echo "Merge $base into the branch and fix it there. If GitHub failed and no test did, run this again."
  exit 1
}
# The last checkpoint is asked for after the wait. The pull request that repairs dev says so.
checkpoint() {
  says_fixes_dev && return
  checkpoint_red
  [ -n "$red" ] || return 0
  echo "NOT MERGED: the checkpoint on dev is red: https://github.com/$repo/actions/runs/$red"
  echo "Fix dev first: the pull request that does says 'Fixes dev:' at the start of a line."
  echo "If GitHub failed and no test did, see docs/process/CI.md."
  exit 1
}
# Both again if the base moved meanwhile, three test runs at most: the last look is right before the merge.
tested='' tries=0
while :; do
  look
  if [ -z "$tested" ] && had_by_own_run; then tested=$tip; fi
  if [ "$tip" != "$tested" ]; then
    if [ "$tries" -ge 3 ]; then
      echo "NOT MERGED: $base moved again after each of $tries runs on the merge; giving up. Run this when merges pause."
      exit 1
    fi
    tries=$((tries + 1))
    test_merge
    tested=$tip
  fi
  checkpoint
  # Several slow calls, so before the last look (#1236).
  release_notes
  look
  [ "$tip" != "$tested" ] || break
done
# Asked again: a review may have asked for changes during the wait.
scripts/verdict-ok.sh "$sha" "origin/$base"
gh api -X PUT "repos/$repo/pulls/$pr/merge" -f merge_method="$method" -f sha="$sha" \
  -f commit_title="$title" -f commit_message="$message" --jq '"merged: \(.merged)"'
