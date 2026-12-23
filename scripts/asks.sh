#!/usr/bin/env bash
# Adam's asks are GitHub issues: open, labeled `ask`, opened by the repo's owner (the repo is
# public, so other authors are ignored). State is a label (ask:working, ask:waiting, ask:parked,
# none = in line); ask:first = Adam moved it up. The body holds his words and the lines
# `- **Next:** …`, `- **Waits for:** …`, `- **Session:** session_…` (missing or `none` = nobody).
#
# A further work chat has a `part` instead: an open issue labeled `part`, with the same Next and
# Session lines; `claim` takes one too (scripts/parts.sh, which sources this file, reads them).
#
# Usage: asks.sh list | front | part | line | check | claim <n>
# ASKS_JSON: read the issues from this file instead of GitHub (tests).
repo=adamzvulun/liron
owner=adamzvulun
root="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/.." && pwd)"

die() { echo "asks: $*" >&2; exit 2; }
api() { timeout -k 1 "${ASKS_TIMEOUT:-8}" gh api "$@"; }

# The open asks (or parts: `asks part`) as a JSON array, in number order. Fails rather than read
# as "no asks".
asks() {
  local json label=${1:-ask}
  if [ -n "${ASKS_JSON:-}" ]; then json=$(cat "$ASKS_JSON") || return 1
  else json=$(api "repos/$repo/issues?state=open&labels=$label&per_page=100") || return 1; fi
  jq -e 'type == "array"' >/dev/null 2>&1 <<<"$json" || return 1
  jq --arg owner "$owner" --arg label "$label" '
    def line($k): [(.body // "") | split("\n")[] | rtrimstr("\r")
      | select(startswith("- **\($k):**")) | ltrimstr("- **\($k):**")
      | gsub("^\\s+|\\s+$"; "")][0] // "";
    [.[] | select(.pull_request == null and ((.user.login // "") | ascii_downcase) == $owner)
      | [.labels[].name] as $l
      | select($l | index($label))
      | { number, title: (.title | gsub("[\t\r\n]"; " ")),
          state: (if $l | index("ask:parked") then "parked"
                  elif $l | index("ask:waiting") then "waiting"
                  elif $l | index("ask:working") then "working" else "open" end),
          first: ($l | index("ask:first") != null),
          next: line("Next"), waits: line("Waits for"), pieces: line("Pieces"),
          session: (line("Session") | if . == "none" then "" else . end) }]
    | sort_by(.number)' <<<"$json"
}

# Of the asks in line or working: a `first` one, else the lowest number.
front='[.[] | select(.state == "open" or .state == "working")]
  | (map(select(.first)) + .)[0]'

# Sourced (scripts/parts.sh): the functions above only.
[ "${BASH_SOURCE[0]}" = "$0" ] || return 0

case "${1:-}" in
list)
  all=$(asks) || die "can't read the issues"
  jq -r '.[] | [.number, .state, (if .first then "first" else "-" end), .title,
    (if .session == "" then "-" else .session end)] | @tsv' <<<"$all"
  ;;
front)
  all=$(asks) || die "can't read the issues"
  jq -c "$front | select(. != null) | {number, title, state, next, session}" <<<"$all"
  ;;
part) # the part this session has, if any (keep-going.sh)
  [ -n "${CLAUDE_CODE_REMOTE_SESSION_ID:-}" ] || die "no CLAUDE_CODE_REMOTE_SESSION_ID: can't name this session"
  all=$(asks part) || die "can't read the parts"
  jq -c --arg me "session_${CLAUDE_CODE_REMOTE_SESSION_ID#cse_}" '
    [.[] | select((.session | split(" ")[0] // "" | sub("^cse_"; "session_")) == $me)][0]
    | select(. != null) | {number, title, next, session}' <<<"$all"
  ;;
line) # the session-start summary, from one read
  all=$(asks) || die "can't read the issues"
  jq -r "([(\"working\", \"open\", \"waiting\", \"parked\") as \$s
      | (map(select(.state == \$s)) | length) as \$n | select(\$n > 0)
      | \"\\(\$n) \\(if \$s == \"open\" then \"in line\" else \$s end)\"] | join(\", \")) as \$counts
    | ($front) as \$f
    | \"asks: \" + (if \$counts == \"\" then \"none\" else \$counts end)
      + (if \$f then \" · in front: #\\(\$f.number) \\(\$f.title)\" else \" · nothing in front\" end)" <<<"$all"
  ;;
check)
  all=$(asks) || die "can't read the issues"
  faults=$(jq -r "($front | .number) as \$f
    | (map(select(.state == \"working\"))) as \$w
    | (if (\$w | length) > 1 then \"more than one is working: \" + (\$w | map(\"#\\(.number)\") | join(\", \")) else empty end),
      (\$w[] | select(.number != \$f) | \"#\\(.number) is working but #\\(\$f) is in front\"),
      (.[] | select((.state == \"waiting\" or .state == \"parked\") and .waits == \"\")
        | \"#\\(.number) is \\(.state) without a Waits for line\"),
      (\$w[] | select(.next == \"\") | \"#\\(.number) is working without a Next line\")" <<<"$all") ||
    die "check failed"
  [ -z "$faults" ] || { echo "$faults"; exit 1; }
  ;;
claim)
  n=${2:-}
  [[ $n =~ ^[0-9]+$ ]] || die "usage: asks.sh claim <issue number>"
  [ -n "${CLAUDE_CODE_REMOTE_SESSION_ID:-}" ] || die "no CLAUDE_CODE_REMOTE_SESSION_ID: can't name this session"
  me="session_${CLAUDE_CODE_REMOTE_SESSION_ID#cse_}"
  common=$(git -C "$root" rev-parse --path-format=absolute --git-common-dir) || die "not a git checkout"
  issue=$(api "repos/$repo/issues/$n") || die "can't read issue #$n"
  # The new body and labels; everything else in the body stays byte for byte.
  patch=$(jq -ce --arg owner "$owner" --arg me "$me" '
    [.labels[].name] as $l
    | if .state != "open" or ($l | index("ask") == null and index("part") == null)
        or ((.user.login // "") | ascii_downcase) != $owner
        or .pull_request != null then error("not an open ask or part of the owner")
      elif ($l | index("ask:waiting")) or ($l | index("ask:parked")) then error("it is waiting or parked")
      else . end
    | (.body // "") as $b
    | "(?<k>(^|\n)- \\*\\*Session:\\*\\*)[^\r\n]*" as $re
    | ([$b | capture("(^|\n)- \\*\\*Session:\\*\\*[ \t]*(?<v>(session|cse)_[^ \t\r\n]*)").v][0] // "") as $has
    | if $has != "" and ($has | sub("^cse_"; "session_")) != $me then error("\($has) has it") else . end
    | { body: (if $b | test($re) then $b | sub($re; "\(.k) \($me)")
               else $b + (if $b == "" or ($b | endswith("\n")) then "" else "\n" end)
                 + "- **Session:** \($me)\n" end) }
      # A part keeps its labels.
      + (if $l | index("ask") then {labels: (($l - ["ask:working"]) + ["ask:working"])} else {} end)' <<<"$issue") || die "can't claim #$n"
  api -X PATCH "repos/$repo/issues/$n" --input - >/dev/null <<<"$patch" || die "can't update #$n"
  # Only after GitHub has it: marks this container as a work session (keep-going.sh).
  mkdir -p "$common/waymark-session" && echo work >"$common/waymark-session/role" ||
    die "claimed #$n, but couldn't write the role marker"
  echo "claimed #$n for $me"
  ;;
*) die "usage: asks.sh list | front | part | line | check | claim <n>" ;;
esac
