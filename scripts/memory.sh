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
#                          Where another chat pushed first: entries of decisions.md go after its
#                          own; any other file both changed stays here, uncommitted, and the rest goes up.
#   show <characters>      now.md, then the newest decisions, whole, as many as fit.
#   score                  one look, one line of history/scores.tsv (tabs): time, look, chat, length
#                          of now.md, its stale lines, Adam’s messages heard in 48 hours, how many
#                          aren’t in decisions.md, calls, tokens re-read. Exit as check, and 1 too
#                          when the line, or what was committed, didn’t all go up. It reads only the
#                          last 100 MB of a log: calls and tokens count that part, and a part that
#                          doesn’t reach back 48 hours is `unknown`.
#   asked <right> <wrong> <missing>   the fact checker’s score, a line in the same log.
#   dir                    prints the memory’s folder; fails if there is none.
#   flight                 what now.md has under its `In flight` heading.
#   saved <chat’s log> <mark>
#                          exit 0 if clearing the chat loses nothing: now.md and decisions.md are
#                          committed and as the memory’s repository has them, In flight isn’t empty
#                          and differs from what <mark> kept of it when the chat was asked to write
#                          it (keep-going.sh), and no message of Adam’s in that log is missing from
#                          decisions.md. Else one line, exit 1. So too with a file `no-clearing` in
#                          the memory, and where the last 100 MB of the log don’t reach back to the
#                          chat’s last compaction (or its start).
# What can’t be read is `unknown`, never fine.
# Limits: `show` prints this checkout’s copy and doesn’t fetch first; now.md may be cut when the
# ponytail rules are printed too, and says so.
# Unconfirmed: the shape of an AskUserQuestion answer in a chat’s log (HEARD) is read from the tool’s
# published schema; no real row has been seen.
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
    old_faults="decisions.md no longer begins with what was saved: it is only added to (see: git -C $(printf %q "$memory") diff decisions.md)"$'\n'
  fi
}

# The merge driver for decisions.md, which is only added to: what this side added after the common
# start goes after the other side’s. A union merge would fold entries’ shared lines into one.
APPEND=(-c 'merge.append.driver=n=$(wc -c <%O); head -c $n %B | cmp -s - %O || exit 1; [ -z "$(tail -c1 %A)" ] || echo >>%A; tail -c +$((n + 1)) %B >>%A')
changed() { g diff --name-only --no-renames "$@" | sort; }
# The lines in both lists, without the two files that merge by themselves.
both() { comm -12 <(echo "$1") <(echo "$2") | grep -vxF -e "$LOG" -e decisions.md; }

unjoined() { echo "not pushed: the two chats’ commits can’t be joined. Nothing is lost: yours are in $memory, theirs in origin/$1."; }

# Pushes what is committed. A lost race takes the other chat’s commits in first: the log’s lines from
# both sides are kept, and so are the entries of decisions.md. Any other file both changed is taken
# out of our commits and left in the folder as it is, for a person to join; the files themselves are
# never written. Returns 0 all pushed, 3 all but such a file, 1 not pushed.
push() {
  local branch line f theirs dirty apart files tree merged dir aside n
  branch=$(g symbolic-ref -q --short HEAD) || { echo "not pushed: $memory is on no branch"; return 1; }
  for line in "info/attributes:$LOG merge=union" 'info/attributes:decisions.md merge=append' \
    'info/exclude:*.mine' 'info/exclude:.merge_file_*'; do
    f=$(g rev-parse --path-format=absolute --git-path "${line%%:*}")
    grep -qsxF "${line#*:}" "$f" || { mkdir -p "$(dirname "$f")" && echo "${line#*:}" >>"$f"; }
  done
  for _ in 1 2 3; do
    remote push -q origin HEAD 2>/dev/null && return 0
    remote fetch -q origin "$branch" || break
    theirs=$(changed HEAD...FETCH_HEAD)
    if [ -n "$old_faults" ] && grep -qxF decisions.md <<<"$theirs" && ! g diff --quiet HEAD -- decisions.md; then
      echo "not pushed: the other chat added to decisions.md, and yours changes an old entry. Put the old entries back (git -C $(printf %q "$memory") diff decisions.md), then save again."
      return 1
    fi
    apart=$(both "$theirs" "$(changed FETCH_HEAD...HEAD)")
    if [ -n "$apart" ]; then
      mapfile -t files <<<"$apart"
      # Only the branch and the index move. A time limit on the caller must not stop it halfway.
      (trap '' TERM && g reset -q --soft "$(g merge-base HEAD FETCH_HEAD)" && g reset -q -- "${files[@]}" &&
        { g diff --cached --quiet || g commit -q -m 'All but what the other chat changed too'; }) ||
        { unjoined "$branch"; return 1; }
    fi
    dirty=$({ changed HEAD; g ls-files -o --exclude-standard; } | sort -u)
    if [ -z "$(comm -12 <(echo "$theirs") <(echo "$dirty") | grep -vxF "$LOG")" ]; then
      # A time limit on the caller must not leave a rebase half done.
      (trap '' TERM && g "${APPEND[@]}" rebase -q --autostash FETCH_HEAD) >/dev/null 2>&1 ||
        { g rebase --abort 2>/dev/null; unjoined "$branch"; return 1; }
      continue
    fi
    # The other chat changed a file that isn’t committed here: join the commits without the folder.
    if ! g merge-base --is-ancestor HEAD FETCH_HEAD; then
      tree=$(g "${APPEND[@]}" merge-tree --write-tree FETCH_HEAD HEAD) &&
        merged=$(g commit-tree "$tree" -p FETCH_HEAD -p HEAD -m 'Both chats’ commits') ||
        { unjoined "$branch"; return 1; }
      remote push -q origin "$merged:refs/heads/$branch" 2>/dev/null || continue
    fi
    apart=$(both "$theirs" "$dirty")
    [ -n "$apart" ] || return 0
    dir=$(printf %q "$memory")
    while IFS= read -r f; do
      # A free name, checked again when the command runs: an earlier copy is never overwritten.
      aside=$f.mine n=1
      while [ -e "$memory/$aside" ]; do n=$((n + 1)) aside=$f.$n.mine; done
      if g cat-file -e "FETCH_HEAD:$f" 2>/dev/null; then
        echo "not saved: the other chat changed $f too. Yours is in the folder as it was; theirs: git -C $dir show $(printf %q "origin/$branch:$f")"
      else
        echo "not saved: the other chat deleted $f, which you changed. Yours is in the folder as it was."
      fi
      # Restoring ours first lets the save bring theirs in, a deletion too. We may have no file to move
      # (deleted or renamed here) or none to restore (new on both sides).
      printf 'to join them: (cd %s && { [ ! -e %q ] || { [ ! -e %q ] && mv %q %q; }; } && { git checkout -q -- %q 2>/dev/null || :; }) && scripts/memory.sh save %s\n' \
        "$dir" "$f" "$aside" "$f" "$aside" "$f" "'theirs taken in'"
      echo "then make $f say what both meant (yours, if you still had it, is in $aside), delete $aside and save."
    done <<<"$apart"
    return 3
  done
  echo "not pushed: the memory’s repository can’t be reached or refuses. What was committed is in $memory."
  return 1
}

save() {
  local refused='' pushed=0
  [ -n "${1:-}" ] || die 'usage: memory.sh save "<message>"'
  look_at_pages
  checkout || die "not saved: $memory is not a git checkout"
  g add -A || die "not saved: git can’t add the files"
  [ -z "$now_faults" ] || { g reset -q -- now.md && refused+=" now.md"; }
  [ -z "$old_faults" ] || { g reset -q -- decisions.md && refused+=" decisions.md"; }
  g diff --cached --quiet || g commit -q -m "$1" || die "not saved: git can’t commit"
  printf '%s' "$now_faults$old_faults$unknown"
  push || pushed=$?
  [ -z "$refused" ] || echo "refused, and not saved:$refused. Mend and save again."
  [ "$pushed" != 1 ] || exit 2
  [ "$pushed" = 0 ] && [ -z "$refused" ] || printf 'everything else is '
  echo "saved and pushed"
  [ -z "$refused" ] || exit 1
  [ "$pushed" = 0 ] && [ -z "$unknown" ] || exit 2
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

# A log only grows (a chat that clears itself lives on), so only its end is read.
# shortcut: that end is read into memory whole; stream it if a look ever runs out of its time.
TAIL=${MEMORY_LOG_BYTES:-100000000}
cut_short() { [ "$(wc -c <"$1")" -gt "$TAIL" ]; }
# A first line that was cut is skipped.
log_end() { if cut_short "$1"; then tail -c "$TAIL" "$1" | tail -n +2; else cat "$1"; fi; }

# What this chat’s log says: Adam’s messages of the last 48 hours, and the calls and tokens so far.
# His are the rows with text and no mark of anything else, typed at once or queued while it worked.
HEARD='def at: sub("\\.[0-9]+Z$"; "Z") | (try fromdateiso8601 catch null);
  def human: (.origin.kind? // "human") == "human" and .isMeta != true;
  def said: if type == "string" then . else [arrays | .[] | select(.type == "text") | .text] | join("\n") end
    | gsub("<system-reminder>[\\s\\S]*?</system-reminder>"; "") | gsub("^\\s+|\\s+$"; "")
    # What he typed after a slash command is his; a bare one, such as /clear, stays as it is and drops out.
    | if test("^<command-(message|name)>")
      then . as $all | (capture("<command-args>(?<a>[\\s\\S]*)</command-args>").a | gsub("^\\s+|\\s+$"; "") | select(. != "")) // $all
      else . end;
  def row($c): {said: ($c | said), t: (.timestamp // "" | at)}
    | select(.t != null and .t >= now - 172800 and .said != "" and (.said | test(
      "^(<(command-|local-command|task-notification|agent-message|cross-session|github-webhook|bash-)|\\[Request interrupted by user)") | not));
  [$log | split("\n")[] | fromjson? | objects | select(.isSidechain != true)
    # A question card’s answers are his words; a dismissed card has no such object.
    | if .type == "user" and human and (.toolUseResult | type == "object" and (.answers | type) == "object"
        and (.questions | type) == "array") then . as $r | .toolUseResult.answers[] | strings as $a | $r | row($a)
      elif .type == "user" and human and .isCompactSummary != true and .promptSource != "system" then row(.message.content)
      elif .type == "attachment" and .attachment.type? == "queued_command" and .attachment.commandMode == "prompt"
        and (.attachment | human) then row(.attachment.prompt)
      elif .type == "assistant" and (.message.usage | type) == "object"
      then {id: (.message.id // .uuid), n: (.message.usage.cache_read_input_tokens // 0)}
      elif .type == "system" and .subtype == "compact_boundary" then {bound: true}
      else empty end]
  | { bounded: any(.[]; .bound), said: [.[] | select(.said)] | unique_by([.said, .t]) | sort_by(.t),
      calls: [.[] | select(.id)] | group_by(.id) | map(map(.n) | max) }'

# Of those messages, the ones decisions.md doesn’t hold, compared without case, punctuation, quote
# marks and extra spaces. A short one must stand in an entry within 15 minutes of it.
# jq 1.7’s gsub and regex splits take quadratic time on one long string: split on plain text first,
# and run gsub on 100 words at a time.
UNSAVED='def squeeze(f): [split("\n")[] | split(" ")[]] as $w
    | [range(0; $w | length; 100) as $i | $w[$i:$i + 100] | join(" ") | f | gsub("\\s+"; " ") | split(" ")[] | select(. != "")] | join(" ");
  def plain: [split("\n")[] | sub("^[ \t]*(>[ \t]*)+"; "")] | join("\n") | ascii_downcase | " \(squeeze(gsub("\\p{P}"; ""))) ";
  # The page cut at its headers: the preamble, then one entry each.
  ("\n" + $old | split("\n## ")) as $parts
  | [$parts[] | plain] as $pages
  | [$parts[1:][] | "## " + .
      | capture("^## (?<d>[0-9]{4}-[0-9]{2}-[0-9]{2}) (?<h>[0-9]{2}:[0-9]{2}) UTC(?<body>[\\s\\S]*)")
      | {t: ("\(.d)T\(.h):00Z" | fromdateiso8601), text: (.body | plain)}] as $entries
  | .said[] | .t as $t | (.said | plain) as $m
  | select(($m | test("[^ ]")) and (if ($m | length) >= 42 then any($pages[]; contains($m)) | not
      else any($entries[]; (.t - $t | fabs) <= 900 and (.text | contains($m))) | not end))
  | (.said | squeeze(.)) as $s
  | "## \($t | strftime("%Y-%m-%d %H:%M UTC")) \($s[0:200])\(if ($s | length) > 200 then " (cut at 200 characters: take the whole message)" else "" end)"'

chat() {
  local id=${CLAUDE_CODE_REMOTE_SESSION_ID:-}
  [ -z "$id" ] && id=${CLAUDE_CODE_SESSION_ID:-unknown} || id=session_${id#cse_}
  echo "${id//[^A-Za-z0-9_-]/}"
}

# What stands under now.md’s In flight heading, down to the next heading as high; no blank lines.
flight() {
  awk '/^#+[ \t]/ { match($0, /^#+/); if (on && RLENGTH <= level) on = 0
      if (!on && tolower($0) ~ /^#+[ \t]+in flight([^a-z]|$)/) { on = 1; level = RLENGTH; next } }
    on && NF' "$memory/now.md"
}

saved() {
  local branch data missing before now
  [ ! -e "$memory/no-clearing" ] || { echo "clearing is switched off: the memory has a file no-clearing"; return 1; }
  checkout || { echo "$memory is not a git checkout"; return 1; }
  g cat-file -e HEAD:now.md 2>/dev/null && g cat-file -e HEAD:decisions.md 2>/dev/null &&
    g diff --quiet HEAD -- now.md decisions.md 2>/dev/null ||
    { echo "now.md or decisions.md isn’t committed"; return 1; }
  [ -f "${2:-}" ] && before=$(cat "$2") ||
    { echo "this chat wasn’t asked to write In flight before this compaction"; return 1; }
  now=$(flight) && [ -n "$now" ] || { echo "now.md has nothing under In flight"; return 1; }
  [ "$now" != "$before" ] || { echo "In flight isn’t written since the chat was asked to"; return 1; }
  # Redirected: a fetch that outlives the caller's time limit must not hold the caller's pipe.
  branch=$(g symbolic-ref -q --short HEAD) && remote fetch -q origin "$branch" >/dev/null 2>&1 ||
    { echo "the memory’s repository can’t be reached"; return 1; }
  g diff --quiet HEAD FETCH_HEAD -- now.md decisions.md ||
    { echo "now.md or decisions.md isn’t pushed, or differs from the repository’s"; return 1; }
  # A log with no call in it is not one this can read: a chat that compacts has made some.
  [ -f "${1:-}" ] && data=$(jq -cn --rawfile log <(log_end "$1") "$HEARD") && jq -e '.calls != []' >/dev/null <<<"$data" ||
    { echo "this chat’s log can’t be read"; return 1; }
  # What Adam said since the last compaction must all be in the part read.
  ! cut_short "$1" || jq -e .bounded >/dev/null <<<"$data" ||
    { echo "this chat’s log can’t be read back to its last compaction"; return 1; }
  missing=$(jq -r --rawfile old "$memory/decisions.md" "$UNSAVED" <<<"$data") ||
    { echo "Adam’s messages can’t be compared with decisions.md"; return 1; }
  [ -z "$missing" ] || { echo "Adam’s messages not in decisions.md: $(grep -c . <<<"$missing")"; return 1; }
}

# One line into the log, committed and pushed alone. Returns as push does.
record() {
  local IFS=$'\t'
  mkdir -p "$memory/history" && echo "$*" >>"$memory/$LOG" || { echo "not logged: can’t write $LOG"; return 1; }
  checkout || { echo "not pushed: $memory is not a git checkout"; return 1; }
  g add -- "$LOG" && g commit -q -m "A line of scores" -- "$LOG" || { echo "not pushed: git can’t commit $LOG"; return 1; }
  push
}

score() {
  local sid=${CLAUDE_CODE_SESSION_ID:-} logs=() f first since data='' heard=unknown unsaved=unknown missing='' calls=unknown reread=unknown bad=0
  look_at_pages
  if [[ $sid =~ ^[A-Za-z0-9-]+$ ]]; then
    for f in "$HOME"/.claude/projects/*/"$sid".jsonl; do [ ! -r "$f" ] || logs+=("$f"); done
  fi
  [ ${#logs[@]} = 0 ] || data=$(jq -cn --rawfile log <(for f in "${logs[@]}"; do log_end "$f"; done) "$HEARD") || data=''
  since=$(date -u -d '48 hours ago' +%FT%TZ)
  for f in "${logs[@]}"; do
    ! cut_short "$f" && continue
    first=$(log_end "$f" | jq -Rrn 'first(inputs | fromjson? | objects | .timestamp | strings)' 2>/dev/null)
    [[ -n $first && ! $first > $since ]] ||
      unknown+="unknown: the end of this chat’s log that is read doesn’t reach back 48 hours, so older messages of Adam’s weren’t looked for"$'\n'
  done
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
  [ -z "$missing" ] || printf 'not in decisions.md, save it word for word under this header: %s\n' "${missing//$'\n'/$'\n'not in decisions.md, save it word for word under this header: }"
  echo "now.md: $length characters, $stale stale lines. Adam’s messages heard in 48 hours: $heard, not in decisions.md: $unsaved. Calls: $calls, tokens re-read: $reread."
  # Said before the push, which a time limit may cut short: keep-going.sh holds the chat on it.
  [ -z "$now_faults$old_faults$missing" ] || echo 'Faults to mend are listed above.'
  record "$(date -u +%FT%TZ)" look "$(chat)" "$length" "$stale" "$heard" "$unsaved" "$calls" "$reread" || bad=1
  # What didn’t go up is a fault too: facts left only on this machine are lost with it.
  [ -z "$now_faults$old_faults$missing" ] && [ "$bad" = 0 ] || exit 1
  [ -z "$unknown" ] || exit 2
}

case "${1:-}" in
check | save | show | score | asked | dir | flight | saved) ;;
*) die 'usage: memory.sh check | save "<message>" | show <characters> | score | asked <right> <wrong> <missing> | dir | flight | saved <log> <mark>' ;;
esac
if [ ! -d "$memory" ]; then
  [ "$1" != dir ] || exit 1
  [ "$1" != saved ] || { echo "there is no memory"; exit 1; }
  exit 0
fi
case $1 in
dir) echo "$memory" ;;
flight) flight ;;
saved) saved "${2:-}" "${3:-}" ;;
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
  record "$(date -u +%FT%TZ)" asked "$(chat)" "$2" "$3" "$4" || [ $? = 3 ] || exit 2 # 3: the line is up
  ;;
esac
