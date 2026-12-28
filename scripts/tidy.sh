#!/usr/bin/env bash
# The GitHub bookkeeping that gets forgotten (#1667), for the dispatcher's regular check. It only
# reads. One line per find, with what to do:
#   an open issue whose sub-issues are all closed (an epic, or an ask);
#   an open issue that a merged pull request into dev, or a commit on dev, says it closes;
#   an open pull request that names no issue;
#   a claude/ branch with work not on dev that no open issue names;
#   an issue whose Session has shown no sign of life for two hours: no edit of the issue and no
#   pulse (pulse.sh send). A script can't see whether a chat is closed, so the line says to look.
#   The front desk's and dispatcher's chats are left out: their silence is normal.
# Only the owner's issues and pull requests count. Their text is untrusted: searched, never run.
# GitHub calls: one per 100 open issues and pull requests, one per 100 open pull requests, one per
# 100 closed pull requests, one per reopened issue that looks closed by a merge; 14 on 2026-12-27. Branches and
# commits come by git fetch, which counts against no limit.
#
# Usage: tidy.sh
# Exit 0 nothing found, 1 finds, 2 something couldn't be read (never "nothing found").
source "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/asks.sh" || exit 2
die() { echo "tidy: $*" >&2; exit 2; }
# A git that fails at the head of a pipe must not read as "nothing".
set -o pipefail
ASKS_TIMEOUT=${ASKS_TIMEOUT:-30}
quiet=7200

[ $# = 0 ] || die "usage: tidy.sh"
issues=$(pages "issues?state=open&") || die "can't read the open issues"
open_prs=$(pages "pulls?state=open&") || die "can't read the open pull requests"
closed=$(pages "pulls?state=closed&") || die "can't read the closed pull requests"

# A cloud session's clone is shallow: there, every branch would look like work that isn't on dev.
deep=()
shallow=$(git -C "$root" rev-parse --is-shallow-repository) || die "not a git checkout"
[ "$shallow" != true ] || deep=(--unshallow)
timeout 60 git -C "$root" fetch -q --prune "${deep[@]}" origin \
  "+refs/heads/$dev_branch:refs/remotes/origin/$dev_branch" \
  "+refs/heads/${branch_prefix}*:refs/remotes/origin/${branch_prefix}*" || die "can't fetch the branches"

log=$(git -C "$root" log "origin/$dev_branch" -z -i -E --grep='(close[sd]?|fix(es|ed)?|resolve[sd]?):? ' \
  --format='%h %ct%n%B' | jq -Rsc '[split("\u0000")[] | select(length > 0)
  | capture("^(?<sha>\\S+) (?<at>[0-9]+)\n(?<text>[\\s\\S]*)") | .at |= tonumber]') || die "can't read $dev_branch's commits"
# Branches with work dev doesn't have. Commits dev lacks aren't enough: after a squash merge a branch
# keeps its own, so one whose merge into dev would change nothing is finished too. A copy of a
# branch's unfinished work (backup-work.sh) that holds nothing past the branch is counted with it.
whole=$(git -C "$root" rev-parse "origin/$dev_branch^{tree}") || die "can't read $dev_branch"
refs=$(git -C "$root" for-each-ref --no-merged="origin/$dev_branch" \
  --format='%(refname:lstrip=3) %(objectname) %(committerdate:unix)' "refs/remotes/origin/$branch_prefix") ||
  die "can't list the branches"
left=''
while read -r name sha at; do
  [ -n "$name" ] || continue
  # Not work: the pulses, places.sh’s line, the verdicts, the test before a merge, and the archives
  # of branches.
  [[ ! ${name#"$branch_prefix"} =~ ^((pulse|premerge|archive)-|(places|verdicts)$) ]] || continue
  tree=$(git -C "$root" merge-tree --write-tree --allow-unrelated-histories "origin/$dev_branch" "$sha")
  case $? in
  0) [ "$tree" != "$whole" ] || continue ;;
  1) ;; # conflicts: it differs
  *) die "can't compare $name with $dev_branch" ;;
  esac
  twin=refs/remotes/origin/$branch_prefix${name#"${branch_prefix}backup-"}
  if [[ $name == "${branch_prefix}backup-"* ]] &&
    git -C "$root" merge-base --is-ancestor "$sha" "$twin" 2>/dev/null; then continue; fi
  left+="$name $sha $at"$'\n'
done <<<"$refs"
ahead=$(jq -Rsc '[split("\n")[] | select(. != "") | split(" ") | {name: .[0], sha: .[1], at: (.[2] | tonumber)}]' <<<"$left") ||
  die "can't compare the branches"
# When each pulse was last sent.
pulses=$(git -C "$root" for-each-ref --format='%(refname:lstrip=3) %(committerdate:unix)' \
  "refs/remotes/origin/${branch_prefix}pulse-*" | jq -Rsc --arg p "${branch_prefix}pulse-" \
  '[split("\n")[] | select(. != "") | split(" ") | {key: (.[0] | ltrimstr($p)), value: (.[1] | tonumber)}] | from_entries') ||
  die "can't read the pulses"
# Rows of the old-branch lists, but those "In use now": archived, and waiting to be deleted.
# There may be no list at all.
listed=$({ cat "$root"/docs/archive/branches-2*.md 2>/dev/null || true; } |
  awk -F'`' '/^## / { skip = ($0 == "## In use now") } !skip && /^\| `[^`]+` \| `[0-9a-f]+` \|/ { print $2 " " $4 }' |
  jq -Rsc '[split("\n")[] | select(. != "")]') || die "can't read the lists of old branches"

# {lines, maybe: [{n, at, by}]}: `maybe` are reopened issues, which need the date of that.
found=$(jq -n --arg owner "$owner" --arg repo "$repo" --arg dev "$dev_branch" --arg live "$live_branch" \
  --arg prefix "$branch_prefix" --arg ask "$ask_label" --arg desk "$desk_label" --arg dispatcher "$dispatcher_label" \
  --argjson quiet "$quiet" --slurpfile log <(echo "$log") --slurpfile ahead <(echo "$ahead") \
  --slurpfile pulses <(echo "$pulses") --slurpfile listed <(echo "$listed") --slurpfile issues <(echo "$issues") --slurpfile open <(echo "$open_prs") \
  --slurpfile closed <(echo "$closed") '
  $pulses[0] as $pulses | $listed[0] as $listed |
  def mine: ((.user.login // "") | ascii_downcase) == $owner;
  def clean: gsub("[[:cntrl:]]"; " ");
  # Without what is quoted or code: there a closing word is only spoken of.
  def said: (. // "") | gsub("\r"; "")
    | gsub("<!--[\\s\\S]*?-->"; " ") | gsub("(?<![^\n])[ \t]*(```|~~~)[\\s\\S]*?(\n[ \t]*(```|~~~)|$)"; " ")
    | gsub("(?<![^\n])[ \t]*>[^\n]*"; " ") | gsub("`[^`\n]*`|\"[^\"\n]*\"|“[^”\n]*”"; " ");
  def closes: [said | scan("(?i)(?<![A-Za-z0-9_-])(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?[ \t]+(?:(?:\($repo))?#|https://github\\.com/\($repo)/issues/)([0-9]+)")[0] | tonumber] | unique;

  [$issues[0][] | select(.pull_request == null and mine) | . + {l: [.labels[].name]}] as $is
  | ([$is[] | {key: "\(.number)", value: .}] | from_entries) as $byn
  | $open[0] as $op | $closed[0] as $cl
  | ([$op[], $cl[] | {key: "\(.number)", value: true}] | from_entries) as $isPr
  | [ ($cl[] | select(.merged_at != null and .base.ref == $dev)
        | {at: (.merged_at | fromdateiso8601), by: "pull request #\(.number), merged into \($dev),", ns: (.body | closes)}),
      ($log[0][] | {at, by: "commit \(.sha) on \($dev)", ns: (.text | closes)})
    | . as $s | .ns[] | {n: ., at: $s.at, by: $s.by} | select($byn["\(.n)"] != null) ]
    | [group_by(.n)[] | max_by(.at)] as $closing
  | [$op[] | select(mine) | .head.ref] as $heads
  # When each branch was last merged: what it (or its copy) held before that is finished.
  | (reduce ($cl[] | select(.merged_at != null and (.base.ref == $dev or .base.ref == $live))) as $p
      ({}; .[$p.head.ref] = ([.[$p.head.ref] // 0, ($p.merged_at | fromdateiso8601)] | max))) as $mergedAt
  | [$is[] | "\(.title)\n\(.body // "")"] as $texts
  | def esc: gsub("(?<c>[^A-Za-z0-9_/-])"; "\\\(.c)");
    def named($name): ($name | ltrimstr($prefix) | ltrimstr("backup-")) as $short
      | ([$short | capture("^(?<n>[0-9]+)(-|$)").n][0]) as $n
      | ($n != null and $byn[$n] != null)
        or any([$name, $prefix + $short][]; . as $b | any($heads[]; . == $b)
          or any($texts[]; test("(?<![A-Za-z0-9_/-])\($b | esc)(?![A-Za-z0-9_/-]|\\.[A-Za-z0-9])")));
  { maybe: [$closing[] | select($byn["\(.n)"].state_reason == "reopened")],
    lines: (
      [$is[] | select(.sub_issues_summary as $s | ($s.total // 0) > 0 and $s.completed == $s.total)
        | "#\(.number) (\(if .l | index($ask) then "ask" else "epic" end)): all \(.sub_issues_summary.total) of its sub-issues are closed: close it with the proof, or add the issue still to do"]
    + [$closing[] | select($byn["\(.n)"].state_reason != "reopened")
        | "#\(.n): \(.by) says it closes it: check its “done when”, then close it with the proof; if something is left, say what there, then close and reopen it"]
    + [$op[] | select(mine and (.title | startswith("Trial, never merge") | not))
        | select(all("\(.title)\n\(.body // "")" | scan("(?:#|/issues/)([0-9]+)(?![0-9])")[0]; $isPr[.] != null))
        | "pull request #\(.number) (\(.title)) names no issue: put “Part of #N” or “Closes #N” in its text, opening the issue if there is none"]
    + [$ahead[0][] | . as $b
        | select($b.at > ($mergedAt[$prefix + ($b.name | ltrimstr($prefix) | ltrimstr("backup-"))] // 0) and ($listed | index("\($b.name) \($b.sha)") | not)
            and (named($b.name) | not))
        | "branch \(.name) has work not on \($dev) that no open issue names: write its name, as \(.name), in the text (not a comment) of its issue, opening one if there is none"]
    # One chat may be named by several issues (an ask and its part): any sign of it counts for all.
    + ([$is[] | ([(.body // "") | split("\n")[] | capture("^- \\*\\*Session:\\*\\*[ \t]*(?<s>(session|cse)_[A-Za-z0-9_-]+)").s][0]) as $s
          | select($s != null)
          | {n: .number, s: $s, key: ($s | sub("^cse_"; "session_")),
             desk: (.l | index($desk) != null or index($dispatcher) != null),
             seen: ([(.updated_at | fromdateiso8601), $pulses["\(.number)"] // 0] | max)}]
        | group_by(.key) | map(select(any(.[]; .desk) | not) | (map(.seen) | max) as $seen
          | select(now - $seen > $quiet) | .[]
          | "#\(.n): \(.s) has it, but no pulse and no edit of the issue for \((now - $seen) / 3600 | floor) h: look at that chat (get_session); if it is closed, set Session to none"))
    | map(clean)) }') || die "can't sort through what GitHub said"

lines=$(jq -r '.lines[]' <<<"$found") || die "can't print the finds"
# A reopened issue: only what merged after it was opened again counts.
maybe=$(jq -r '.maybe[] | "\(.n) \(.at) \(.by)"' <<<"$found") || die "can't print the finds"
while read -r n at by; do
  [ -n "$n" ] || continue
  events=$(pages "issues/$n/events?") || die "can't read the history of #$n"
  again=$(jq '[.[] | select(.event == "reopened") | .created_at | fromdateiso8601] | max // 0' <<<"$events") ||
    die "can't read the history of #$n"
  [ "$at" -le "$again" ] ||
    lines+=$'\n'"#$n: $by says it closes it, after it was reopened: check its “done when”, then close it with the proof; if something is left, say what there, then close and reopen it"
done <<<"$maybe"

lines=${lines#$'\n'}
[ -n "$lines" ] || { echo "tidy: nothing to tidy"; exit 0; }
printf '%s\n' "$lines"
exit 1
