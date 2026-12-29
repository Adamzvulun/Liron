#!/usr/bin/env bash
# Several work chats at once. An owner is the ask that is `ask:working`, or a part (scripts/asks.sh);
# its line `- **Pieces:** #1160, #1006 claude/1006-inn-rooms` lists the pull requests and issues it
# owns, each with the branch it is built on if that has no pull request yet. Read-only.
# `overlap` compares open pull requests into dev, drafts too; not branches without a pull request.
# Titles and bodies are untrusted text: printed, never run. Other people's are ignored.
#
# `check` wants an owner for every open pull request, drafts too, but not a "Trial, never merge" one.
# Usage: parts.sh check | overlap | progress [hours]
# Exit 0 fine, 1 `check` found faults, 2 GitHub couldn't be read.
source "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/asks.sh" || exit 2
die() { echo "parts: $*" >&2; exit 2; }
ASKS_TIMEOUT=${ASKS_TIMEOUT:-30}

# [{name, part, state, next, rests, session, line, pieces: [{n, branch}]}]
owners() {
  local a p
  a=$(asks) || return 1
  p=$(asks "$part_label") || return 1
  jq -cs --arg prefix "$branch_prefix" '(.[0] | map(.number)) as $asks
    | [(.[0][] | select(.state == "working") | . + {part: false}),
       (.[1][] | select(.number | IN($asks[]) | not) | . + {part: true})]
    | map({ name: ((if .part then "part #" else "#" end) + (.number | tostring)), part, state, next, rests,
        session: (.session | split(" ")[0] // "" | sub("^cse_"; "session_")), line: .pieces,
        pieces: ([.pieces | split(",")[]
          | ([scan("[A-Za-z0-9._/-]*[A-Za-z0-9_]") | . as $word | index($prefix) | select(. != null) | $word[.:]
              | select(length > ($prefix | length) and (startswith($prefix + "backup-") | not))][0] // "") as $branch
          | scan("#([0-9]+)")[0] | {n: tonumber, $branch}] | unique_by(.n)) })' <<<"$a"$'\n'"$p"
}
# The owner's open pull requests into the development branch, drafts too.
prs() {
  local all
  all=$(pages "pulls?state=open&base=$dev_branch&") || return 1
  jq -c --arg owner "$owner" --arg dev "$dev_branch" '[.[] | select((.user.login | ascii_downcase) == $owner)
    | {number, draft, title, sha: .head.sha, ref: .head.ref,
        closes: ([(.body // "") | scan("(?i)\\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):? +#([0-9]+)")[0]
          | tonumber] | unique),
        # "(#1005)" in the title: the issue it is a part of. "Fixes dev:" may merge while dev is red.
        named: [(.title // "") | scan("\\((#[0-9]+(?:, *#[0-9]+)*)\\)")[0] | scan("#([0-9]+)")[0] | tonumber],
        repair: ((.body // "") | split("\n") | any(startswith("Fixes \($dev):")))}] | sort_by(.number)' <<<"$all"
}

# Sourced (scripts/pulse.sh): the functions above only.
[ "${BASH_SOURCE[0]}" = "$0" ] || return 0

cmd=${1:-} hours=${2:-2}
case $cmd in
check | overlap) ;;
progress) [[ $hours =~ ^[0-9]+$ ]] || die "usage: parts.sh progress [hours]" ;;
*) die "usage: parts.sh check | overlap | progress [hours]" ;;
esac
o=$(owners) || die "can't read the asks and parts"
r=$(prs) || die "can't read the pull requests"

case $cmd in
check)
  faults=$(jq -rs '.[0] as $o | .[1] as $r
    | ([$o[] | .name as $who | .pieces[] | {n, $who}] | group_by(.n)[] | select(length > 1)
        | "#\(.[0].n) has two owners: \(map(.who) | join(", "))"),
      (select(any($o[]; .part)) | [$o[].pieces[].n] as $owned
        | $r[] | select((.title | startswith("Trial, never merge") | not) and (.number | IN($owned[]) | not))
        | "pull request #\(.number) has no owner"),
      ($o[] | select(.part)
        | (select(.next == "") | "\(.name) has no Next line"),
          (select(.line == "") | "\(.name) has no Pieces line"),
          (select(.session == "" or .session == "none") | "\(.name) has no Session")),
      ($o | map(select(.session != "" and .session != "none")) | group_by(.session)[]
        | select(length > 1) | "\(.[0].session) holds two: \(map(.name) | join(", "))")' \
    <<<"$o"$'\n'"$r") || die "check failed"
  [ -z "$faults" ] || { echo "$faults"; exit 1; }
  ;;
overlap)
  changed=''
  for n in $(jq -r '.[].number' <<<"$r"); do
    files=$(pages "pulls/$n/files?") || die "can't read the files of #$n"
    # A renamed file counts under both names.
    changed+=$(jq -c --argjson n "$n" \
      '{$n, files: ([.[] | .filename, (.previous_filename // empty)] | unique)}' <<<"$files")$'\n' ||
      die "can't read the files of #$n"
  done
  jq -rs '.[0] as $o | .[1:] as $p
    | def who($n): [$o[] | select(any(.pieces[]; .n == $n)) | .name] | join(" and ")
        | if . == "" then "nobody" else . end;
      range($p | length) as $i | range($i + 1; $p | length) as $j
    | $p[$i] as $a | $p[$j] as $b
    | ($a.files - ($a.files - $b.files)) as $both | select($both != [])
    | who($a.n) as $x | who($b.n) as $y
    | "#\($a.n) + #\($b.n), "
      + (if $x != $y then "different owners (\($x), \($y))"
         elif $x == "nobody" then "no owner" else "same owner (\($x))" end)
      + ": " + ($both | join(" "))' <<<"$o"$'\n'"$changed" || die "overlap failed"
  ;;
progress)
  refs='[]'
  if jq -e 'any(.[]; .pieces != [])' >/dev/null <<<"$o"; then
    refs=$(get "git/matching-refs/heads/${branch_prefix%/}" 'type == "array"') || die "can't read the branches"
  fi
  summary=''
  while IFS= read -r one; do
    name=$(jq -r .name <<<"$one")
    merged=0
    while read -r n branch; do
      pr=$(jq -c --argjson n "$n" '.[] | select(.number == $n)' <<<"$r")
      done_as='' at='' sha=''
      if [ -n "$pr" ]; then
        title=$(jq -r .title <<<"$pr")
        sha=$(jq -r .sha <<<"$pr")
        branch=$(jq -r .ref <<<"$pr")
      else
        issue=$(get "issues/$n" '.number and .state') || die "can't read #$n"
        # Somebody else's: not a piece of ours, and its title is not for us.
        if ! jq -e --arg owner "$owner" '(.user.login | ascii_downcase) == $owner' >/dev/null <<<"$issue"
        then
          echo "$name · #$n is somebody else's: take it off the Pieces line"
          continue
        fi
        title=$(jq -r .title <<<"$issue")
        if at=$(jq -er '.pull_request.merged_at // empty' <<<"$issue"); then
          done_as=merged
        elif [ "$(jq -r .state <<<"$issue")" = closed ]; then
          done_as=closed
          at=$(jq -r .closed_at <<<"$issue")
        elif jq -e .pull_request >/dev/null <<<"$issue"; then # open, not into dev
          head=$(get "pulls/$n" '.head.sha and .head.ref') || die "can't read #$n"
          sha=$(jq -r .head.sha <<<"$head")
          branch=$(jq -r .head.ref <<<"$head")
        fi
      fi
      if [ -z "$done_as" ]; then
        # The branch's tip, and the copy of its unfinished work (scripts/backup-work.sh).
        tips=$(jq -r --arg name "${branch#"$branch_prefix"}" --arg heads "refs/heads/$branch_prefix" '.[]
          | select(.ref == $heads + $name or .ref == $heads + "backup-" + $name)
          | .object.sha' <<<"$refs")
        for commit in $(printf '%s\n' $sha $tips | sort -u); do
          date=$(get "commits/$commit" '.commit.committer.date' | jq -r .commit.committer.date) &&
            [ -n "$date" ] || die "can't read commit $commit"
          [[ $date < $at ]] || at=$date # same format, so text order is time order
        done
      fi
      minutes=''
      if [ -n "$at" ]; then
        minutes=$(jq -rn --arg at "$at" '(now - ($at | fromdateiso8601)) / 60 | floor') ||
          die "can't read the date of #$n"
      fi
      [ "$done_as" != merged ] || [ "$minutes" -ge 1440 ] || merged=$((merged + 1))
      if [ -n "$done_as" ]; then
        step="$done_as $minutes min ago"
      elif [ -z "$minutes" ]; then
        step="no step seen STILL"
      else
        step="$minutes min"
        [ "$minutes" -le $((10#$hours * 60)) ] || step+=" STILL"
      fi
      printf '%s · #%s %s · %s\n' "$name" "$n" "${title//[[:cntrl:]]/ }" "$step"
    done < <(jq -r '.pieces[] | "\(.n) \(.branch)"' <<<"$one")
    summary+="$name: $merged merged in the last 24 hours"$'\n'
  done < <(jq -c '.[]' <<<"$o")
  printf '%s' "$summary"
  ;;
esac
