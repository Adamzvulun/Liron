#!/usr/bin/env bash
# Deletes the old branches on the list (#1086, #1477), each only while it is still at the listed commit,
# and only once the archive branch is seen to hold every listed commit. Run from GitHub by the
# owner (.github/workflows/delete-branches.yml). Anything it can't read refuses the whole run.
# A delete also waits until nothing else is going on GitHub.
# usage: CONFIRM= scripts/delete-branches.sh          a dry run: says what would go
#        CONFIRM='delete 147 branches' scripts/delete-branches.sh
#        scripts/delete-branches.sh --list            only the rows read from the list
set -euo pipefail
cd "$(dirname "$0")/.."
list=docs/archive/branches-2026-12-26.md
archive=claude/archive-2026-12-26
archive_sha=5c906052dcc558d662e3a2e8e21cad1dc82f0edf
count=147
phrase="delete $count branches"
batch=50

tmp=$(mktemp -d)
finish() {
  if [ -n "${GITHUB_STEP_SUMMARY:-}" ] && [ -s "$tmp/report" ]; then
    { echo '~~~'; cat "$tmp/report"; echo '~~~'; } >>"$GITHUB_STEP_SUMMARY"
  fi
  rm -rf "${tmp:?}"
}
trap finish EXIT
say() { printf '%s\n' "$*" | tee -a "$tmp/report"; }
refuse() {
  say "REFUSED, nothing was deleted: $*"
  exit 1
}

# "use <branch>" for each row of "In use now", "go <branch> <commit>" for each row that goes.
awk '
  function bad() { print "line " NR " of the list can’t be read: " $0 > "/dev/stderr"; exit 1 }
  /^## / { sec = $0; next }
  sec == "" { next }
  sec == "## In use now" { if (/^\| `/) { split($0, a, "`"); print "use", a[2] } next }
  sec ~ /^## (They hold something that never reached|Finished work \(|Releases, each|Safety copies|Leftovers of)/ {
    if (!/^\|/ || /^\| Branch \| Commit \|/ || /^\|---/) next
    if ($0 !~ /^\| `[^` ]+` \| `[0-9a-f]+` \|/) bad()
    split($0, a, "`")
    if (length(a[4]) != 40) bad()
    print "go", a[2], a[4]
    next
  }
  /^\| `/ { bad() }
' "$list" >"$tmp/rows" || refuse "the list $list can't be read"

declare -A sha in_use
names=()
# Within the characters allowed below, git check-ref-format refuses only names like these, so only
# they are put to it: a git started for each name took most of a run.
suspect='\.\.|//|/\.|\.lock(/|$)|[./]$'
while read -r kind name commit; do
  if [ "$kind" = use ]; then
    in_use[$name]=1
    continue
  fi
  # Only these two kinds of name, so never main, dev or a tag, whatever the list says.
  [[ $name =~ ^(claude|release)/[A-Za-z0-9._/-]+$ && $name != claude/archive-* ]] &&
    { [[ ! $name =~ $suspect ]] || git check-ref-format "refs/heads/$name"; } ||
    refuse "the list names $name, which must never go"
  [ -z "${sha[$name]:-}" ] || refuse "the list names $name twice"
  sha[$name]=$commit
  names+=("$name")
done <"$tmp/rows"
[ "${#names[@]}" = "$count" ] || refuse "the list has ${#names[@]} branches, not $count"
if [ "${1:-}" = --list ]; then
  for name in "${names[@]}"; do echo "$name ${sha[$name]}"; done
  exit 0
fi

case ${CONFIRM:-} in
  '') real='' ;;
  "$phrase") real=yes ;;
  *) refuse "the confirmation is not exactly '$phrase' (leave it empty for a dry run)" ;;
esac

repo=${GITHUB_REPOSITORY:-Adamzvulun/Liron}

# What is going on GitHub besides this workflow, into $tmp/busy (empty: quiet). Fails, with $why,
# when it can't tell. Its own runs are left out by path: one runs at a time, and a second start
# that `concurrency` holds behind this one would otherwise be waited for until the refusal.
# shortcut: only the newest 100 runs are read; page on if one can stay unfinished behind 100 others.
look() {
  local json places
  json=$(gh api "repos/$repo/actions/runs?per_page=100") &&
    jq -rs '
      if length != 1 or (.[0].workflow_runs | type != "array"
        or any(.[]; (.id | type) != "number" or (.status | type) != "string"))
      then error("not a list of runs")
      else .[0].workflow_runs[] | select(.status != "completed" and .path != ".github/workflows/delete-branches.yml")
        | "  run \(.name), \(.status): \(.html_url)" | gsub("[[:cntrl:]]"; " ")
      end' <<<"$json" >"$tmp/busy" ||
    { why="couldn't read the runs on GitHub (see the log)"; return 1; }
  places=$(bash scripts/places.sh list) ||
    { why="couldn't read the line for places (scripts/places.sh list, see the log)"; return 1; }
  [ "$places" != 'nobody holds a place or waits' ] || return 0
  ! grep -qvE '^(holds |[0-9]+(st|nd|rd|th) )' <<<"$places" ||
    { why="scripts/places.sh list said something else: $places"; return 1; }
  sed 's/^/  /' <<<"$places" >>"$tmp/busy"
}

# GitHub started no checkpoint for a merge made in the minute of a big delete (CI.md), so a delete
# waits for a quiet moment: 40 more looks, 30 seconds apart. Before the reads below, so they are
# fresh. A run that starts between the last look and the delete can't be excluded.
if [ -n "$real" ]; then
  for ((looks = 1; ; looks++)); do
    look || refuse "$why"
    [ -s "$tmp/busy" ] || break
    [ "$looks" -le 40 ] || refuse "GitHub was still busy after 20 minutes:"$'\n'"$(<"$tmp/busy")"
    [ "$looks" != 1 ] || echo "GitHub is busy; looking again every 30 seconds, for up to 20 minutes."
    sleep 30
  done
elif ! look; then
  say "Couldn't tell whether now is a good moment to delete: $why"
elif [ -s "$tmp/busy" ]; then
  say "Not a good moment to delete, GitHub is busy:"
  tee -a "$tmp/report" <"$tmp/busy"
else
  say "Now is a good moment to delete: nothing else is going on GitHub."
fi

# The archive holds every listed commit, or nothing goes.
[ "$(git rev-parse --is-shallow-repository)" = false ] || refuse "this checkout is shallow"
git fetch --quiet --no-tags origin "refs/heads/$archive" || refuse "couldn't fetch $archive"
got=$(git rev-parse FETCH_HEAD) || refuse "couldn't read $archive"
[ "$got" = "$archive_sha" ] || refuse "$archive is at $got, not $archive_sha"
git rev-list "$archive_sha" >"$tmp/history" || refuse "couldn't read the history of $archive"
declare -A held
while read -r commit; do held[$commit]=1; done <"$tmp/history"
for name in "${names[@]}"; do
  [ -n "${held[${sha[$name]}]:-}" ] || refuse "$archive doesn't hold ${sha[$name]} of $name"
done

# The branches of open pull requests, head and base: deleting either would close one. Page by
# page until an empty one.
# shortcut: a pull request closed between two pages can shift one past the reader; with over 100
# open, read twice and compare.
declare -A in_pr
for ((page = 1; ; page++)); do
  [ "$page" -le 50 ] || refuse "more than 50 pages of open pull requests"
  json=$(gh api "repos/$repo/pulls?state=open&per_page=100&page=$page") ||
    refuse "couldn't read page $page of the open pull requests (see the log)"
  jq -r 'if type == "array" then length, (.[] | .head.ref, .base.ref | strings)
    else error("not a list") end' <<<"$json" >"$tmp/page" ||
    refuse "page $page of the open pull requests is not a list"
  { read -r length && [[ $length =~ ^[0-9]+$ ]]; } <"$tmp/page" ||
    refuse "page $page of the open pull requests is empty"
  [ "$length" != 0 ] || break
  while read -r ref; do in_pr[$ref]=1; done < <(tail -n +2 "$tmp/page")
done

declare -A now
remote() {
  local commit ref
  git ls-remote --heads origin >"$tmp/heads" || return 1
  now=()
  while read -r commit ref; do now[${ref#refs/heads/}]=$commit; done <"$tmp/heads"
  # An answer without dev is not the remote's branches.
  [ -n "${now[dev]:-}" ]
}
remote || refuse "couldn't read the branches on GitHub"

go=() gone=() moved=() used=() pulls=()
for name in "${names[@]}"; do
  if [ -n "${in_use[$name]:-}" ]; then
    used+=("$name")
  elif [ -n "${in_pr[$name]:-}" ]; then
    pulls+=("$name")
  elif [ -z "${now[$name]:-}" ]; then
    gone+=("$name")
  elif [ "${now[$name]}" != "${sha[$name]}" ]; then
    moved+=("$name")
  else
    go+=("$name")
  fi
done

section() {
  local title=$1
  shift
  [ $# != 0 ] || return 0
  say ""
  say "$title ($#):"
  printf '  %s\n' "$@" | tee -a "$tmp/report"
}
skips() {
  section "Skipped, in use now" "${used[@]}"
  section "Skipped, in an open pull request" "${pulls[@]}"
  section "Skipped, moved since the list was made" "${moved[@]}"
  section "Skipped, already gone" "${gone[@]}"
}

if [ -z "$real" ]; then
  say "DRY RUN, nothing was deleted. Of $count listed: ${#go[@]} would go," \
    "$((count - ${#go[@]})) would be skipped."
  skips
  section "Would be deleted" "${go[@]}"
  exit 0
fi

# Each branch goes only if GitHub still has it at the listed commit: the lease is checked in the
# same step as the delete.
declare -A deleted
push() {
  local name flag ref leases=() refs=()
  for name; do
    leases+=("--force-with-lease=refs/heads/$name:${sha[$name]}")
    refs+=(":refs/heads/$name")
  done
  git push --porcelain "${leases[@]}" origin "${refs[@]}" >"$tmp/push" ||
    echo "A push didn't delete all of its branches (see above)."
  while IFS=$'\t' read -r flag ref _; do
    [ "$flag" != - ] || deleted[${ref#:refs/heads/}]=1
  done <"$tmp/push"
}
for ((i = 0; i < ${#go[@]}; i += batch)); do
  push "${go[@]:i:batch}"
  echo "Tried $((i + batch < ${#go[@]} ? i + batch : ${#go[@]})) of ${#go[@]}"
done
# One at a time for what is left: one bad branch can stop a whole push.
for name in "${go[@]}"; do
  [ -n "${deleted[$name]:-}" ] || push "$name"
done

done_=() failed=()
read_back=yes
remote || read_back=''
for name in "${go[@]}"; do
  if [ -n "${deleted[$name]:-}" ]; then
    done_+=("$name")
  elif [ -z "$read_back" ]; then
    failed+=("$name")
  elif [ -z "${now[$name]:-}" ]; then
    gone+=("$name")
  elif [ "${now[$name]}" != "${sha[$name]}" ]; then
    moved+=("$name")
  else
    failed+=("$name")
  fi
done
say "Of $count listed: ${#done_[@]} deleted," \
  "$((count - ${#done_[@]} - ${#failed[@]})) skipped, ${#failed[@]} failed."
section "FAILED, still to delete (start a new run for these)" "${failed[@]}"
skips
section "Deleted" "${done_[@]}"
[ "${#failed[@]}" = 0 ]
