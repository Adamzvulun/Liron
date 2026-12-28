#!/usr/bin/env bash
# Adam's asks are GitHub issues: open, labeled `ask`, opened by the repo's owner (the repo is
# public, so other authors are ignored). State is a label (ask:working, ask:waiting, ask:parked,
# none = in line); ask:first = Adam moved it up. The body holds his words and the lines
# `- **Next:** …`, `- **Waits for:** …`, `- **Session:** session_…` (missing or `none` = nobody), and
# `- **Rests until:** YYYY-MM-DD HH:MM UTC, for …` (REST below judges it, for keep-going.sh and pulse.sh).
#
# A further work chat has a `part` instead: an open issue labeled `part`, with the same Next and
# Session lines; `claim` takes one too (scripts/parts.sh, which sources this file, reads them).
# The front desk and the dispatcher each have an issue labeled `front-desk` or `dispatcher`, with the
# same lines: `claim` takes it, and `who` prints the session it names, to send messages to. While
# no issue is labeled `dispatcher`, `who dispatcher` prints the front desk's.
#
# `check` names, among other faults, an ask in line or working without a plan. `planned` says whether
# issues may be built (lead-guard.sh): exit 0 yes, 1 no (why on stdout), 2 GitHub can't be read.
#
# `facts` prints what GitHub says of this chat's own work (session-start.sh, after a compaction,
# where there is no memory (memory.sh), and for the dispatcher even where there is one.
#
# The repository, labels, branches and check names are this repo's unless the project's settings say
# others (load_settings below, for all these scripts). The labels named above are the usual ones.
#
# Usage: asks.sh list | front | part | who front-desk|dispatcher | line | check | planned <n>… | claim <n> | facts
# ASKS_JSON: read the issues from this file instead of GitHub (tests).
root="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/.." && pwd)"

die() { echo "asks: $*" >&2; exit 2; }
api() { timeout -k 1 "${ASKS_TIMEOUT:-8}" gh api "$@"; }

# Settings: .claude/dashboard.json of the checkout these scripts are in, wherever they are run from
# (dashboard.sh reads its project's instead). Optional, every key a string; the defaults are below.
# Values go into URLs and refs, so each has a shape. GitHub allows more in a label than is taken here:
# a comma would split the URL's list, and quotes, `$` and the like have no place in a name.
load_settings() {
  local config=$1/.claude/dashboard.json out='' v
  if [ -e "$config" ]; then
    out=$(jq -res 'if length != 1 or (.[0] | type) != "object" then error("it must be one JSON object") else .[0] end
      | "^[A-Za-z0-9._][A-Za-z0-9._/-]*$" as $branch | "^[A-Za-z0-9._:/-][A-Za-z0-9 ._:/-]*$" as $label
      | "^https://[^ \"\u0027`$<>\\\\|;(){}]+$" as $web
      | {repository: "^[A-Za-z0-9][A-Za-z0-9-]*/[A-Za-z0-9._-]+$", owner: "^[A-Za-z0-9][A-Za-z0-9-]*$",
         devBranch: $branch, liveBranch: $branch, timeZone: "^[A-Za-z0-9_+/-]+$", liveUrl: $web, testUrl: $web,
         askLabel: $label, partLabel: $label, frontDeskLabel: $label, branchPrefix: $branch,
         checkpointWorkflow: "^[A-Za-z0-9._][A-Za-z0-9._-]*[.]ya?ml$",
         checkpointJob: "^[A-Za-z0-9._(][A-Za-z0-9 ._()/-]*$", dispatcherLabel: $label} as $keys
      | . as $all
      | [to_entries[] as $e
      | if $keys[$e.key] == null then error("unknown key \($e.key)")
        elif ($e.value | type) != "string" then error("\($e.key) must be a string")
        elif ($e.value | test($keys[$e.key]) | not) or ($e.value | test("[[:cntrl:]]|[.][.]"))
          then error("\($e.key) has a value it can’t have")
        else empty end]
      | ($all | tojson), ($keys | keys_unsorted[] | $all[.] // "")' "$config" 2>&1) || die "$config: ${out##*: }"
  fi
  # The whole object, then one line each in the order of $keys above.
  mapfile -t v <<<"$out"
  settings=${v[0]:-'{}'}
  repo=${v[1]:-}
  owner=${v[2]:-}
  dev_branch=${v[3]:-dev}
  live_branch=${v[4]:-main}
  time_zone=${v[5]:-}
  ask_label=${v[8]:-ask}
  part_label=${v[9]:-part}
  desk_label=${v[10]:-front-desk}
  branch_prefix=${v[11]:-claude/}
  checkpoint_file=${v[12]:-checkpoint.yml}
  checkpoint_job=${v[13]:-checkpoint}
  dispatcher_label=${v[14]:-dispatcher}
}
if [ -z "${settings_by_caller:-}" ]; then
  load_settings "$root"
  repo=${repo:-adamzvulun/liron}
  owner=${owner:-${repo%/*}}
  owner=${owner,,}
fi

# One GET, failing unless the answer passes the jq test.
get() {
  local json
  json=$(api "repos/$repo/$1") && jq -e "$2" >/dev/null 2>&1 <<<"$json" && printf '%s\n' "$json"
}
# Every item of a list. Through stdin: a page of changed files is too long for an argument.
pages() {
  local page=1 json all=''
  while :; do
    json=$(get "$1per_page=100&page=$page" 'type == "array"') || return 1
    all+=$json$'\n'
    [ "$(jq length <<<"$json")" -eq 100 ] || break
    page=$((page + 1))
  done
  jq -cs add <<<"$all"
}

# The open asks (or parts: `asks "$part_label"`) as a JSON array, in number order. Fails rather than
# read as "no asks".
asks() {
  local json label=${1:-$ask_label}
  if [ -n "${ASKS_JSON:-}" ]; then json=$(cat "$ASKS_JSON") || return 1
  else json=$(pages "issues?state=open&labels=${label// /%20}&") || return 1; fi
  jq -e 'type == "array"' >/dev/null 2>&1 <<<"$json" || return 1
  jq --arg owner "$owner" --arg label "$label" --arg ask "$ask_label" '
    def line($k): [(.body // "") | split("\n")[] | rtrimstr("\r")
      | select(startswith("- **\($k):**")) | ltrimstr("- **\($k):**")
      | gsub("^\\s+|\\s+$"; "")][0] // "";
    [.[] | select(.pull_request == null and (.state // "open") == "open"
        and ((.user.login // "") | ascii_downcase) == $owner)
      | [.labels[].name] as $l
      | select($l | index($label))
      | { number, title: (.title | gsub("[\t\r\n]"; " ")),
          state: (if $l | index("\($ask):parked") then "parked"
                  elif $l | index("\($ask):waiting") then "waiting"
                  elif $l | index("\($ask):working") then "working" else "open" end),
          first: ($l | index("\($ask):first") != null),
          body: (.body // ""), next: line("Next"), waits: line("Waits for"), pieces: line("Pieces"),
          rests: line("Rests until"),
          session: (line("Session") | if . == "none" then "" else . end) }]
    | unique_by(.number)' <<<"$json"
}

# Of the asks in line or working: a `first` one, else the lowest number.
front='[.[] | select(.state == "open" or .state == "working")]
  | (map(select(.first)) + .)[0]'

# Planned: a line `## The plan` (a date may follow) and, before the next `## ` heading, five list lines.
# A quoted line starts with `>`, so it is neither.
PLANNED='def planned:
  reduce ((. // "") | split("\n")[] | rtrimstr("\r")) as $l ({in: false, n: 0, ok: false};
    if $l | startswith("## ") then .in = ($l | test("^## The plan($|[^A-Za-z0-9_])")) | .n = 0
    elif .in and ($l | test("^ *([0-9]+\\. |- \\[[ xX]\\])")) then .n += 1 | .ok = (.ok or .n >= 5)
    else . end) | .ok;'
NO_PLAN='has no plan: its text needs the heading "## The plan" with at least five checks in a numbered or tick-box list'

# The line for GitHub's places (scripts/places.sh writes it, pulse.sh reads it): a public branch, so
# anything but this shape is not read. `in_line`: who waits, in the order they go.
PLACES='def n: type == "number" and . == floor and . >= 0 and . < 1e12;
  def shape: .v == 1 and (.line | type) == "array" and (.held | type) == "array"
    and all((.line[], .held[]); (.pr | n) and (.jobs | n) and (.kind | IN("draft", "full", "merge"))
      and (.sid | type == "string" and test("^[A-Za-z0-9_]{0,80}$")))
    and all(.line[]; (.joined | n) and (.beat | n) and (.rank | n) and (.fix | type) == "boolean" and (.left | type) == "boolean")
    and all(.held[]; .at | n);
  def in_line($now): [.line[] | select((.left | not) and $now - .beat < 900)]
    | sort_by((.fix | not), .kind != "merge", .rank, .joined, .pr);
  def nth: "\(.)" + if . % 100 | IN(11, 12, 13) then "th" else {"1": "st", "2": "nd", "3": "rd"}["\(. % 10)"] // "th" end;
  def clock: strftime("%H:%M UTC");'

# The `Rests until` line, judged for keep-going.sh and pulse.sh: "" without one, {until} while it
# holds (it names what for, at most 2 hours ahead: the chat’s report loop ends by then and wakes it),
# else {unfit}: what is wrong with it. The line is GitHub text: matched and compared, never run, and
# only the matched time comes out.
REST='def rest($now): if . == "" or . == null then "" else
  (capture("^(?<until>[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}) UTC(?<for>$|,.*)") // null) as $m
  # A date that doesn’t exist fails here, or comes back as another one.
  | (try ($m.until as $u | $u | strptime("%Y-%m-%d %H:%M") | mktime
      | select(strftime("%Y-%m-%d %H:%M") == $u)) catch null // null) as $end
  | if $end == null then {unfit: "can’t be read (write `YYYY-MM-DD HH:MM UTC, for <what>`)"}
    elif $m.for | test("^, for .*[[:alnum:]]") | not then {unfit: "names nothing to wait for after `for`"}
    elif $end <= $now then {unfit: "has passed"}
    elif $end - $now > 7200 then {unfit: "is more than 2 hours ahead"}
    else {until: "\($m.until) UTC"} end end;'
# A clock that can’t be read is 0: every line is then too far ahead, and holds nobody.
clock() {
  local now
  now=$(date +%s)
  [[ $now =~ ^[0-9]+$ ]] || now=0
  echo "$now"
}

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
  jq -c --argjson now "$(clock)" "$REST $front | select(. != null)
    | {number, title, state, next, session, rests: (.rests | rest(\$now))}" <<<"$all"
  ;;
part) # the part this session has, if any (keep-going.sh)
  [ -n "${CLAUDE_CODE_REMOTE_SESSION_ID:-}" ] || die "no CLAUDE_CODE_REMOTE_SESSION_ID: can't name this session"
  all=$(asks "$part_label") || die "can't read the parts"
  jq -c --arg me "session_${CLAUDE_CODE_REMOTE_SESSION_ID#cse_}" --argjson now "$(clock)" "$REST"'
    [.[] | select((.session | split(" ")[0] // "" | sub("^cse_"; "session_")) == $me)][0]
    | select(. != null) | {number, title, next, session, rests: (.rests | rest($now))}' <<<"$all"
  ;;
who) # the session the front desk’s or the dispatcher’s issue names; never an empty or a doubtful id
  case ${2:-} in
  front-desk) label=$desk_label ;;
  dispatcher) label=$dispatcher_label ;;
  *) die "usage: asks.sh who front-desk|dispatcher" ;;
  esac
  all=$(asks "$label") || die "can't read the issues labeled $label"
  # Until there is a dispatcher's issue, the front desk is the dispatcher. An issue that names nobody
  # is a change under way, and a failed read has died above: neither comes in here.
  if [ "$all" = '[]' ] && [ "$2" = dispatcher ]; then
    label=$desk_label
    all=$(asks "$label") || die "can't read the issues labeled $label"
  fi
  [ "$all" != '[]' ] || die "no open issue of $owner's is labeled $label"
  ids=$(jq -r '[.[].session | split(" ")[0] // "" | sub("^cse_"; "session_")
    | select(test("^session_[A-Za-z0-9_-]+$"))] | unique[]' <<<"$all") || die "can't read the Session line"
  [ -n "$ids" ] || die "no chat is named in the Session line of the issue labeled $label"
  [[ $ids != *$'\n'* ]] || die "more than one open issue labeled $label names a chat"
  echo "$ids"
  ;;
facts) # the bodies of this chat's own ask, part, dispatcher or front-desk notes, $2 characters at most (9,000)
  [ -n "${CLAUDE_CODE_REMOTE_SESSION_ID:-}" ] || exit 0 # no id, so no issue can name this chat
  all=''
  for label in "$ask_label" "$part_label" "$dispatcher_label" "$desk_label"; do
    one=$(asks "$label") || die "can't read the issues labeled $label"
    all+=$one$'\n'
  done
  # The front desk’s notes (the fourth read) go last, and keep their end when cut: the newest is there.
  jq -rs --argjson max "${2:-9000}" --arg me "session_${CLAUDE_CODE_REMOTE_SESSION_ID#cse_}" '
    (.[3] | map(.number)) as $desk
    | [add[] | select((.session | split(" ")[0] // "" | sub("^cse_"; "session_")) == $me)]
    | unique_by(.number) | select(. != [])
    | [.[] | {number, text: ("----- issue #\(.number): \(.title) (from GitHub) -----\n"
        + (.body | gsub("\r"; "") | rtrimstr("\n")) + "\n----- end of issue #\(.number) -----\n")}]
    | map(select(.number | IN($desk[]) | not)) as $other | (. - $other) as $notes
    | ($other + $notes) as $b
    | ("Facts from GitHub now, on this chat’s own work. They go before your summary: where the two differ, these are right.\n") as $head
    | ($head + ($b | map(.text) | add)) as $full
    # jq -r adds the last newline.
    | if ($full | length) <= $max then $full | rtrimstr("\n")
      else def note($n): "\n----- cut at \($max) characters: read \($n | map("#\(.)") | join(", ")) in full on GitHub -----";
        ($max - 1 - (note([$b[].number]) | length)) as $room
        | [foreach $b[] as $x (($head | length); . + ($x.text | length); select(. > $room) | $x.number)] as $lost
        | ($head + ($other | map(.text) | add // "")) as $first
        | ($max - 2 - (note([$notes[].number]) | length) - ($first | length)) as $keep
        | if $notes != [] and $keep > 0
          then $first + note([$notes[].number]) + "\n" + ($notes | map(.text) | add | .[-$keep:] | rtrimstr("\n"))
          else $full[0:$room] + note($lost) end end' <<<"$all" || die "can't print the facts"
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
  faults=$(jq -r --arg noplan "$NO_PLAN" "$PLANNED ($front | .number) as \$f
    | (map(select(.state == \"working\"))) as \$w
    | (if (\$w | length) > 1 then \"more than one is working: \" + (\$w | map(\"#\\(.number)\") | join(\", \")) else empty end),
      (\$w[] | select(.number != \$f) | \"#\\(.number) is working but #\\(\$f) is in front\"),
      (.[] | select((.state == \"waiting\" or .state == \"parked\") and .waits == \"\")
        | \"#\\(.number) is \\(.state) without a Waits for line\"),
      (\$w[] | select(.next == \"\") | \"#\\(.number) is working without a Next line\"),
      (.[] | select((.state == \"open\" or .state == \"working\") and (.body | planned | not))
        | \"#\\(.number) \\(\$noplan)\")" <<<"$all") ||
    die "check failed"
  [ -z "$faults" ] || { echo "$faults"; exit 1; }
  ;;
planned)
  shift
  usage='usage: asks.sh planned <issue number>…'
  [ $# -gt 0 ] || die "$usage"
  for n; do [[ $n =~ ^[1-9][0-9]*$ ]] || die "$usage"; done
  status=0
  for n; do
    # Up from the issue to its ask, until something of the owner's has a plan.
    m=$n depth=0
    while :; do
      [ $((++depth)) -le 10 ] || die "#$n has too many parents"
      one=$(get "issues/$m" '(.number | type) == "number" and (.labels | type) == "array"') ||
        die "can't read issue #$m"
      facts=$(jq -r --arg owner "$owner" --arg ask "$ask_label" --arg home "https://api.github.com/repos/$repo/issues/" "$PLANNED"'
        if .pull_request != null then error("it is a pull request: name its issue") else . end
        | (.parent_issue_url // "" | ascii_downcase) as $p | ($home | ascii_downcase) as $h
        | (if $p == "" then "-" elif $p | startswith($h) then $p[($h | length):] else "" end) as $up
        | if $up | test("^([0-9]+|-)$") | not then error("its parent is not an issue of this repository") else . end
        | [((.user.login // "") | ascii_downcase) == $owner, any(.labels[]; .name == $ask), (.body | planned),
           any((.body // "") | split("\n")[] | select(test("^ *>") | not); test("done when"; "i")), $up]
        | @tsv' <<<"$one") || die "can't judge #$m"
      read -r mine is_ask plan done_when up <<<"$facts"
      [ "$m" != "$n" ] || own=$mine own_done=$done_when
      if $mine && $plan; then break; fi
      if $mine && $is_ask; then
        echo "#$n can't be built yet: its ask #$m $NO_PLAN"
      elif [ "$up" != - ]; then
        m=$up
        continue
      elif ! $own; then
        echo "#$n can't be built yet: no ask is above it, and it isn't the owner's ($owner), so nothing in it counts"
      elif ! $own_done; then
        echo "#$n can't be built yet: no ask is above it, and it has no “Done when” of its own"
      else
        break
      fi
      status=1
      break
    done
  done
  exit "$status"
  ;;
claim)
  n=${2:-}
  [[ $n =~ ^[0-9]+$ ]] || die "usage: asks.sh claim <issue number>"
  [ -n "${CLAUDE_CODE_REMOTE_SESSION_ID:-}" ] || die "no CLAUDE_CODE_REMOTE_SESSION_ID: can't name this session"
  me="session_${CLAUDE_CODE_REMOTE_SESSION_ID#cse_}"
  common=$(git -C "$root" rev-parse --path-format=absolute --git-common-dir) || die "not a git checkout"
  issue=$(api "repos/$repo/issues/$n") || die "can't read issue #$n"
  # The new body and labels; everything else in the body stays byte for byte.
  claim=$(jq -ce --arg owner "$owner" --arg me "$me" --arg ask "$ask_label" --arg part "$part_label" \
    --arg desk "$desk_label" --arg dispatcher "$dispatcher_label" '
    [.labels[].name] as $l
    | (if $l | index($ask) != null or index($part) != null then "work"
       elif $l | index($desk) then "front-desk"
       elif $l | index($dispatcher) then "dispatcher" else null end) as $role
    | if .state != "open" or $role == null
        or ((.user.login // "") | ascii_downcase) != $owner
        or .pull_request != null then error("not an open ask, part, front-desk or dispatcher issue of the owner")
      elif ($l | index("\($ask):waiting")) or ($l | index("\($ask):parked")) then error("it is waiting or parked")
      else . end
    | (.body // "") as $b
    | "(?<k>(^|\n)- \\*\\*Session:\\*\\*)[^\r\n]*" as $re
    | ([$b | capture("(^|\n)- \\*\\*Session:\\*\\*[ \t]*(?<v>(session|cse)_[^ \t\r\n]*)").v][0] // "") as $has
    | if $has != "" and ($has | sub("^cse_"; "session_")) != $me then error("\($has) has it") else . end
    | {role: $role, patch: ({ body: (if $b | test($re) then $b | sub($re; "\(.k) \($me)")
               else $b + (if $b == "" or ($b | endswith("\n")) then "" else "\n" end)
                 + "- **Session:** \($me)\n" end) }
      # Anything but an ask keeps its labels.
      + (if $l | index($ask) then {labels: (($l - ["\($ask):working"]) + ["\($ask):working"])} else {} end))}' <<<"$issue") || die "can't claim #$n"
  patch=$(jq -c .patch <<<"$claim")
  role=$(jq -r .role <<<"$claim")
  api -X PATCH "repos/$repo/issues/$n" --input - >/dev/null <<<"$patch" || die "can't update #$n"
  # Only after GitHub has it: marks what this container's chat is (keep-going.sh, session-start.sh).
  mkdir -p "$common/waymark-session" && echo "$role" >"$common/waymark-session/role" ||
    die "claimed #$n, but couldn't write the role marker"
  echo "claimed #$n for $me"
  ;;
*) die "usage: asks.sh list | front | part | who front-desk|dispatcher | line | check | planned <n>… | claim <n> | facts [characters]" ;;
esac
