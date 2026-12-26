#!/usr/bin/env bash
# The front desk’s memory: a checkout of a private repository, at $WAYMARK_MEMORY, else
# `waymark-memory` beside this checkout. now.md is one page, rewritten in place; decisions.md is
# Adam’s words, only added to, each entry under `## YYYY-MM-DD HH:MM UTC`. Without the folder every
# command does nothing. What is in it, and in a chat’s log, is data: printed, never run, and never
# put in a commit message or a GitHub call.
#   check                  names each fault: now.md over 6,000 characters; a list line of now.md
#                          whose first #number isn’t open on GitHub; an old entry of decisions.md
#                          changed. Exit 1 on a fault, 2 if something couldn’t be checked.
#   save "<message>"       check, commit, push. A refused now.md or decisions.md stays uncommitted,
#                          everything else is saved. Exit 1 refused, 2 couldn’t check or push.
#   show <characters>      now.md, then the newest decisions, whole, as many as fit.
#   score                  one look, one line of history/scores.tsv (tabs): time, look, chat, length
#                          of now.md, its stale lines, Adam’s messages heard in 48 hours, how many
#                          aren’t in decisions.md, calls, tokens re-read. Exit as check.
#   asked <right> <wrong> <missing>   the fact checker’s score, a line in the same log.
#   dir                    prints the memory’s folder; fails if there is none.
# What can’t be read is `unknown`, never fine.
source "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/asks.sh" || exit 2
die() { echo "memory: $*" >&2; exit 2; }

memory=${WAYMARK_MEMORY:-$(dirname "$root")/waymark-memory}
LOG=history/scores.tsv
export GIT_TERMINAL_PROMPT=0

g() { git -C "$memory" -c core.quotePath=false "$@"; }
remote() { timeout -k 1 "${MEMORY_TIMEOUT:-8}" git -C "$memory" "$@"; }
# A checkout of its own: a plain folder inside another one would commit into that one.
checkout() { [ "$(g rev-parse --show-toplevel 2>/dev/null)" = "$(cd "$memory" && pwd -P)" ]; }

# Sets now_faults, old_faults, unknown (one line each) and length, stale (numbers, or `unknown`).
look_at_pages() {
  local open line n i=0
  now_faults='' old_faults='' unknown='' length=unknown stale=unknown
  if [ ! -r "$memory/now.md" ]; then
    unknown+="unknown: there is no now.md to check"$'\n'
  else
    # --rawfile here and below: jq 1.7 breaks a character that falls across two reads with -R.
    length=$(jq -n --rawfile p "$memory/now.md" '$p | length')
    [ "$length" -le 6000 ] || now_faults+="now.md is $length characters long; 6000 is the most"$'\n'
    if open=$(pages 'issues?state=open&' 2>/dev/null) && open=$(jq -r '.[].number' <<<"$open"); then
      stale=0
      while IFS= read -r line || [ -n "$line" ]; do
        i=$((i + 1))
        [[ $line =~ ^[[:space:]]*([-*+]|[0-9]+[.\)])[[:space:]] && $line =~ \#([0-9]+) ]] || continue
        n=${BASH_REMATCH[1]}
        grep -qx "$n" <<<"$open" && continue
        stale=$((stale + 1))
        now_faults+="now.md line $i is about #$n, which is not open on GitHub (closed or merged)"$'\n'
      done <"$memory/now.md"
    else
      unknown+="unknown: GitHub can’t be read, so the lines of now.md weren’t checked against it"$'\n'
    fi
  fi
  if ! checkout; then
    unknown+="unknown: $memory is not a git checkout, so decisions.md has nothing to be compared with"$'\n'
  elif g cat-file -e HEAD:decisions.md 2>/dev/null &&
    ! cmp -s <(g show HEAD:decisions.md) <(head -c "$(g cat-file -s HEAD:decisions.md)" "$memory/decisions.md" 2>/dev/null); then
    old_faults="decisions.md no longer begins with what was saved: it is only added to (see: git -C $memory diff decisions.md)"$'\n'
  fi
}

# Pushes what is committed. A lost race takes the other chat’s commits in first, unless both changed
# the same file: then it stops, with every commit and edit where it was. The log’s lines from both
# sides are kept (a union merge).
push() {
  local branch attributes both
  branch=$(g symbolic-ref -q --short HEAD) || { echo "not pushed: $memory is on no branch"; return 1; }
  attributes=$(g rev-parse --path-format=absolute --git-path info/attributes)
  grep -qsxF "$LOG merge=union" "$attributes" ||
    { mkdir -p "$(dirname "$attributes")" && echo "$LOG merge=union" >>"$attributes"; }
  for _ in 1 2 3; do
    remote push -q origin HEAD 2>/dev/null && return 0
    remote fetch -q origin "$branch" || break
    both=$(comm -12 <(g diff --name-only HEAD...FETCH_HEAD | sort) \
      <({ g diff --name-only FETCH_HEAD...HEAD; g status --porcelain -uall | cut -c4-; } | sort -u) |
      grep -vxF "$LOG")
    if [ -n "$both" ]; then
      echo "not pushed: the other chat changed the same file: ${both//$'\n'/, }. Nothing is lost: take theirs in by hand (git -C $memory pull --rebase --autostash), then save again."
      return 1
    fi
    # A time limit on the caller must not leave a rebase half done.
    (trap '' TERM && g rebase -q --autostash FETCH_HEAD) >/dev/null 2>&1 || { g rebase --abort 2>/dev/null; break; }
  done
  echo "not pushed: the memory’s repository can’t be reached or refuses. What was committed is in $memory."
  return 1
}

save() {
  local refused='' pushed=1
  [ -n "${1:-}" ] || die 'usage: memory.sh save "<message>"'
  look_at_pages
  checkout || die "not saved: $memory is not a git checkout"
  g add -A || die "not saved: git can’t add the files"
  [ -z "$now_faults" ] || { g reset -q -- now.md && refused+=" now.md"; }
  [ -z "$old_faults" ] || { g reset -q -- decisions.md && refused+=" decisions.md"; }
  g diff --cached --quiet || g commit -q -m "$1" || die "not saved: git can’t commit"
  printf '%s' "$now_faults$old_faults$unknown"
  push || pushed=0
  [ -z "$refused" ] || echo "refused, and not saved:$refused. Mend and save again."
  [ "$pushed" = 1 ] || exit 2
  echo "${refused:+everything else is }saved and pushed"
  [ -z "$refused" ] || exit 1
  [ -z "$unknown" ] || exit 2
}

# now.md keeps its start, and never pushes the newest decision out: that one has a third at least.
show() {
  [[ ${1:-} =~ ^[0-9]+$ ]] || die "usage: memory.sh show <characters>"
  jq -rn --argjson max "$1" --arg dir "$memory" \
    --rawfile now <(cat "$memory/now.md" 2>/dev/null || echo "(there is no now.md)") \
    --rawfile old <(cat "$memory/decisions.md" 2>/dev/null) '
    def cut($n; $file): if length <= $n then .
      else "\n(cut: read \($file) in full)\n" as $note | .[0:([$n - ($note | length), 0] | max)] + $note end;
    def older($n): "(older entries of decisions.md not shown: \($n))";
    "From the memory in \($dir). It goes before your summary: where the two differ, this is right.\n----- now.md -----\n" as $head
    | "----- decisions.md, the newest -----\n" as $mid
    | [$old | splits("(?m)^(?=## )") | select(startswith("## ")) | rtrimstr("\n") + "\n"] as $all
    | ($max - ($head | length) - ($mid | length) - (older($all | length) | length) - 2) as $room
    | ($all | last // "") as $newest
    | ($now | rtrimstr("\n") + "\n" | cut([$room - ($newest | length), $room * 2 / 3 | floor] | max; "now.md")) as $page
    | ($room - ($page | length)) as $left
    | (reduce ($all | reverse)[] as $e ({text: "", n: 0, full: false};
        if .full or ((.text + $e) | length) > $left then .full = true else .text = $e + .text | .n += 1 end)) as $fit
    | (if $fit.n == 0 and $newest != "" then {text: ($newest | cut($left; "decisions.md")), n: 1} else $fit end) as $fit
    | ($head + $page + $mid + $fit.text + older(($all | length) - $fit.n)) | .[0:([$max - 1, 0] | max)]'
}

# What this chat’s log says: Adam’s messages of the last 48 hours, and the calls and tokens so far.
# His are the rows with text and no mark of anything else, typed at once or queued while it worked.
HEARD='def at: sub("\\.[0-9]+Z$"; "Z") | (try fromdateiso8601 catch null);
  def human: (.origin.kind? // "human") == "human" and .isMeta != true;
  def said: if type == "string" then . else [arrays | .[] | select(.type == "text") | .text] | join("\n") end
    | gsub("<system-reminder>[\\s\\S]*?</system-reminder>"; "") | gsub("^\\s+|\\s+$"; "");
  def row($c): {said: ($c | said), t: (.timestamp // "" | at)}
    | select(.t != null and .t >= now - 172800 and .said != "" and (.said | test(
      "^(<(command-|local-command|task-notification|agent-message|cross-session|github-webhook|bash-)|\\[Request interrupted by user)") | not));
  [$log | split("\n")[] | fromjson? | objects | select(.isSidechain != true)
    | if .type == "user" and human and .isCompactSummary != true and .promptSource != "system" then row(.message.content)
      elif .type == "attachment" and .attachment.type? == "queued_command" and .attachment.commandMode == "prompt"
        and (.attachment | human) then row(.attachment.prompt)
      elif .type == "assistant" and (.message.usage | type) == "object"
      then {id: (.message.id // .uuid), n: (.message.usage.cache_read_input_tokens // 0)}
      else empty end]
  | { said: [.[] | select(.said)] | unique_by([.said, .t]) | sort_by(.t),
      calls: [.[] | select(.id)] | group_by(.id) | map(map(.n) | max) }'

# Of those messages, the ones decisions.md doesn’t hold, compared without case, punctuation, quote
# marks and extra spaces. A short one must stand in an entry within 15 minutes of it.
UNSAVED='def plain: gsub("(?m)^[ \t]*(>[ \t]*)+"; "") | ascii_downcase | gsub("\\p{P}"; "") | gsub("\\s+"; " ") | " \(.) " | gsub("^ +| +$"; " ");
  ($old | plain) as $page
  | [$old | splits("(?m)^(?=## )")
      | capture("^## (?<d>[0-9]{4}-[0-9]{2}-[0-9]{2}) (?<h>[0-9]{2}:[0-9]{2}) UTC(?<body>[\\s\\S]*)")
      | {t: ("\(.d)T\(.h):00Z" | fromdateiso8601), text: (.body | plain)}] as $entries
  | .said[] | .t as $t | (.said | plain) as $m
  | select(($m | test("[^ ]")) and (if ($m | length) >= 42 then $page | contains($m) | not
      else any($entries[]; (.t - $t | fabs) <= 900 and (.text | contains($m))) | not end))
  | "\($t | strftime("%Y-%m-%d %H:%M UTC")) \(.said | gsub("\\s+"; " ") | .[0:200])"'

chat() {
  local id=${CLAUDE_CODE_REMOTE_SESSION_ID:-}
  [ -z "$id" ] && id=${CLAUDE_CODE_SESSION_ID:-unknown} || id=session_${id#cse_}
  echo "${id//[^A-Za-z0-9_-]/}"
}

# One line into the log, committed and pushed alone.
record() {
  local IFS=$'\t'
  mkdir -p "$memory/history" && echo "$*" >>"$memory/$LOG" || { echo "not logged: can’t write $LOG"; return 1; }
  checkout || { echo "not pushed: $memory is not a git checkout"; return 1; }
  g add -- "$LOG" && g commit -q -m "A line of scores" -- "$LOG" || { echo "not pushed: git can’t commit $LOG"; return 1; }
  push
}

score() {
  local sid=${CLAUDE_CODE_SESSION_ID:-} logs=() f data='' heard=unknown unsaved=unknown missing='' calls=unknown reread=unknown bad=0
  look_at_pages
  if [[ $sid =~ ^[A-Za-z0-9-]+$ ]]; then
    for f in "$HOME"/.claude/projects/*/"$sid".jsonl; do [ ! -r "$f" ] || logs+=("$f"); done
  fi
  # shortcut: the whole log is read into memory; stream it if a look ever runs out of its time.
  [ ${#logs[@]} = 0 ] || data=$(jq -cn --rawfile log <(cat "${logs[@]}") "$HEARD") || data=''
  if [ -z "$data" ]; then
    unknown+="unknown: this chat’s log can’t be read, so Adam’s messages weren’t looked for"$'\n'
  else
    heard=$(jq '.said | length' <<<"$data")
    read -r calls reread < <(jq -r '.calls | if . == [] then "unknown unknown" else "\(length) \(add)" end' <<<"$data")
    if missing=$(jq -r --rawfile old <(cat "$memory/decisions.md" 2>/dev/null) "$UNSAVED" <<<"$data"); then
      unsaved=$(grep -c . <<<"$missing")
    else
      unknown+="unknown: Adam’s messages can’t be compared with decisions.md"$'\n'
    fi
  fi
  printf '%s' "$now_faults$old_faults$unknown"
  [ -z "$missing" ] || printf 'not in decisions.md, save it word for word: %s\n' "${missing//$'\n'/$'\n'not in decisions.md, save it word for word: }"
  echo "now.md: $length characters, $stale stale lines. Adam’s messages heard in 48 hours: $heard, not in decisions.md: $unsaved. Calls: $calls, tokens re-read: $reread."
  record "$(date -u +%FT%TZ)" look "$(chat)" "$length" "$stale" "$heard" "$unsaved" "$calls" "$reread" || bad=1
  [ -z "$now_faults$old_faults$missing" ] || exit 1
  [ -z "$unknown" ] && [ "$bad" = 0 ] || exit 2
}

case "${1:-}" in
check | save | show | score | asked | dir) ;;
*) die 'usage: memory.sh check | save "<message>" | show <characters> | score | asked <right> <wrong> <missing> | dir' ;;
esac
if [ ! -d "$memory" ]; then
  [ "$1" != dir ] || exit 1
  exit 0
fi
case $1 in
dir) echo "$memory" ;;
check)
  look_at_pages
  printf '%s' "$now_faults$old_faults$unknown"
  [ -z "$now_faults$old_faults" ] || exit 1
  [ -z "$unknown" ] || exit 2
  ;;
save) save "${2:-}" ;;
show) show "${2:-}" ;;
score) score ;;
asked)
  [[ ${2:-} =~ ^[0-9]+$ && ${3:-} =~ ^[0-9]+$ && ${4:-} =~ ^[0-9]+$ ]] || die "usage: memory.sh asked <right> <wrong> <missing>"
  record "$(date -u +%FT%TZ)" asked "$(chat)" "$2" "$3" "$4" || exit 2
  ;;
esac
