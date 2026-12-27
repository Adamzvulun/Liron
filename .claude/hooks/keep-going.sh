#!/usr/bin/env bash
# Stop hook. The front desk talks to Adam, the dispatcher runs the work sessions; the asks are
# GitHub issues (scripts/asks.sh), and `claim` marks what a chat is. This keeps a work session going
# while its ask has work or the next one has nobody, and the dispatcher (or a chat with no mark, or
# the front desk while there is no dispatcher’s issue) from stopping while the ask in front has
# nobody. A dispatcher compacted twice is told to start its replacement (the front desk never is).
# A further work chat has a part instead of the ask (`asks.sh part`), and is kept on that.
# One that waits for another chat may rest: its ask or part says until when, and what for (`rest`).
# Where there is a memory (scripts/memory.sh), a chat also looks at it every two hours, here, and the
# front desk is held once before a compaction to write down what is in hand.
# Exit 2 keeps the session going; the reason on stderr goes back to it.
# No loop guard here: Claude Code itself lets a stop through after 8 refusals in a row.
root="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/../.." && pwd)"
input=$(cat)
state_dir="$(git -C "$root" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)/waymark-session"
role=$(cat "$state_dir/role" 2>/dev/null)

# Before a compaction the front desk writes down what is in hand, or clear-itself.sh won't clear: at
# 70% of the window it is held once, even while a task runs. The mark keeps In flight as it was, and
# session-start.sh removes it at the compaction. Anything unreadable: no hold. 3 seconds at most.
if [ "$role" = front-desk ] && jq -e '(.agent_id // "") == ""' >/dev/null 2>&1 <<<"$input" &&
  memory=$(bash "$root/scripts/memory.sh" dir 2>/dev/null); then
  id=$(jq -r '.session_id // empty' <<<"$input")
  id=${id//[^A-Za-z0-9_-]/}
  log=$(jq -r '.transcript_path // empty' <<<"$input")
  window=$(jq -r '.autoCompactWindow // empty' "$root/.claude/settings.json" 2>/dev/null)
  if [ -n "$id" ] && [ ! -e "$state_dir/flight-$id" ] && [ -f "$log" ] && [[ $window =~ ^[0-9]+$ ]]; then
    # The newest call of the chat itself, not a helper's: read from the end, and no further.
    used=$(tac "$log" | timeout 3 jq -Rn 'first(inputs | fromjson? | objects
      | select(.type == "assistant" and .isSidechain != true) | .message.usage | objects
      | (.input_tokens // 0) + (.cache_read_input_tokens // 0) + (.cache_creation_input_tokens // 0)
      | select(. > 0))' 2>/dev/null)
    if [[ $used =~ ^[0-9]+$ ]] && [ $((used * 10)) -ge $((window * 7)) ] &&
      section=$(bash "$root/scripts/memory.sh" flight 2>/dev/null) &&
      { mkdir -p "$state_dir" && printf '%s' "$section" >"$state_dir/flight-$id"; } 2>/dev/null; then
      echo "This chat will soon be compacted, and is cleared then only if what is in hand is written down. Now, in $memory/now.md, under a heading \`## In flight\`, write anew, beginning with the time: the step in hand and the next one, each message or agent you wait for, and what you promised but haven’t done. Then save it (\`scripts/memory.sh save \"<message>\"\`) and go on, and rewrite and save it whenever this changes, until you are cleared." >&2
      exit 2
    fi
  fi
fi

# The two-hour look, before the background tasks end this hook: once per look (the mark), and never
# for a subagent or a dispatcher (only the front desk writes the memory). Only a fault holds the chat
# (a push that didn't go up is one). The next stop then has stop_hook_active, so a chat that isn't a
# work session skips the "no work session" line: accepted, the turn after says it.
# Time, of this hook's 30 seconds: the look 17 at most (15, then 2 to be killed; a hung gh, push and
# fetch are 13 of them), the reads of the asks side by side 10. The look writes to a file: its git and
# gh run under `timeout`s of their own, which the outer one doesn't reach, and a `$(...)` waits for them.
if [ "$role" != dispatcher ] && jq -e '(.agent_id // "") == ""' >/dev/null 2>&1 <<<"$input" &&
  bash "$root/scripts/memory.sh" dir >/dev/null 2>&1; then
  id=$(jq -r '.session_id // empty' <<<"$input")
  id=${id//[^A-Za-z0-9_-]/}
  # An unwritable mark can't say when: then a turn this hook extended doesn't look again.
  if [ -z "$(find "$state_dir/looked-$id" -mmin -120 2>/dev/null)" ] &&
    { { mkdir -p "$state_dir" && touch "$state_dir/looked-$id"; } 2>/dev/null ||
      ! jq -e '.stop_hook_active == true' >/dev/null <<<"$input"; }; then
    file=$(mktemp 2>/dev/null) || file=/dev/null
    CLAUDE_CODE_SESSION_ID=${CLAUDE_CODE_SESSION_ID:-$id} MEMORY_TIMEOUT=4 ASKS_TIMEOUT=5 \
      timeout -k 2 "${LOOK_TIMEOUT:-15}" bash "$root/scripts/memory.sh" score >"$file" 2>&1
    status=$?
    out=$(cat "$file")
    [ "$file" = /dev/null ] || rm -f "${file:?}"
    # Cut short (124, 137) after it found a fault, the chat is still held.
    case $status in 124 | 137) ! grep -qx 'Faults to mend are listed above.' <<<"$out" || status=1 ;; esac
    case $status in
    0) ;;
    1)
      printf 'The two-hour look at the memory found a fault. Mend it, save (`scripts/memory.sh save "<message>"`), then go on:\n%s\n' "$out" >&2
      exit 2
      ;;
    *) printf 'keep-going: the look at the memory couldn’t finish:\n%s\n' "$out" >&2 ;;
    esac
  fi
fi

# A subagent, a running background task (waiting on it is right) or unreadable input: let it stop.
# The backup loop and the watcher run for hours, so neither is waited on (`command`: shell tasks only).
jq -e '(.agent_id // "") == "" and ([.background_tasks[]? | select(.status == "running")
  | select((.command // "") | tostring | test("backup-work\\.sh|pulse\\.sh watch") | not)] == [])' \
  >/dev/null 2>&1 <<<"$input" || exit 0

note() { echo "keep-going: $*; letting the session stop" >&2; exit 0; }
[ -n "${CLAUDE_CODE_REMOTE_SESSION_ID:-}" ] || note "no session id"
me="session_${CLAUDE_CODE_REMOTE_SESSION_ID#cse_}"
id=$(jq -r '.session_id // empty' <<<"$input")
compactions=$(cat "$state_dir/compactions-${id//[^A-Za-z0-9_-]/}" 2>/dev/null)
[[ $compactions =~ ^[0-9]+$ ]] || compactions=0

# Adam's limits (skill run-asks). Said once per turn, so that it can stop while the new chat starts,
# and not once its issue names another or nobody: it has handed over. GitHub is read only here.
limit=
[ "$role" != dispatcher ] || limit=2
if [ -n "$limit" ] && [ "$compactions" -ge "$limit" ]; then
  ! jq -e '.stop_hook_active == true' >/dev/null 2>&1 <<<"$input" || exit 0
  [ "$(bash "$root/scripts/asks.sh" who "$role" 2>/dev/null)" = "$me" ] || exit 0
  echo "This chat has been compacted $compactions times: start your replacement now (skill \`run-asks\`, *Replace the front desk or the dispatcher*). The front desk opens it: send it \`Dispatcher: ready for the next one\`. If that is already under way, just stop." >&2
  exit 2
fi
# The front desk opens no work session, unless it is still the dispatcher (`who dispatcher` then names
# it). Read beside the ask, like the part below; its two reads in turn get less time each.
[ "$role" != front-desk ] ||
  exec 4< <(ASKS_TIMEOUT=4 bash "$root/scripts/asks.sh" who dispatcher)
# A work session may need its part: read beside the ask, so a slow GitHub is waited for only once.
[ "$role" != work ] ||
  exec 3< <(bash "$root/scripts/asks.sh" part 2>/dev/null || echo failed)
ask=$(bash "$root/scripts/asks.sh" front 2>/dev/null) || note "couldn't read the asks"
n=$(jq -r .number <<<"$ask")
title=$(jq -r .title <<<"$ask")
next=$(jq -r .next <<<"$ask")
session=$(jq -r .session <<<"$ask")
[ "$role" != front-desk ] || [ "$(cat <&4)" = "$me" ] || exit 0

# A work chat that waits for another may stop, when its ask or part ($1) says until when, at most 55
# minutes ahead, and what for (skill run-asks). Otherwise it is held, and `unfit` says what is wrong
# with a line that is there. The line is GitHub text: matched and compared, never run or printed.
rest() {
  local line until end now
  unfit=
  case $role in front-desk | dispatcher) return ;; esac
  [ "$compactions" -lt 2 ] || return 0
  line=$(jq -r '.rests // empty' <<<"$1")
  [ -n "$line" ] || return 0
  unfit='can’t be read (write `YYYY-MM-DD HH:MM UTC, for <what>`)'
  [[ $line =~ ^([0-9]{4}-[0-9]{2}-[0-9]{2}\ [0-9]{2}:[0-9]{2})\ UTC($|,.*) ]] || return 0
  until=${BASH_REMATCH[1]} line=${BASH_REMATCH[2]}
  # A date that doesn't exist fails here, or comes back as another one.
  end=$(date -u -d "$until UTC" +%s 2>/dev/null) && [ "$(date -u -d "@$end" '+%F %H:%M')" = "$until" ] || return 0
  now=$(date +%s)
  [[ $now =~ ^[0-9]+$ ]] || return 0
  if ! [[ $line =~ ^,\ for\ .*[[:alnum:]] ]]; then unfit='names nothing to wait for after `for`'
  elif [ "$end" -le "$now" ]; then unfit='has passed'
  elif [ $((end - now)) -gt 3300 ]; then unfit='is more than 55 minutes ahead'
  else note "resting until $until UTC"; fi
}
unfit_line() { [ -z "$unfit" ] || echo "The **Rests until** line doesn't let you stop: it $unfit."; }

# A work session without the front ask may have a part: held on it, even with no ask in front.
if [ "$session" != "$me" ] && [ "$role" = work ]; then
  part=$(cat <&3)
  if [ "$part" = failed ]; then
    echo "keep-going: couldn't read the parts" >&2 # the holds below still stand
  elif [ -n "$part" ]; then
    p=$(jq -r .number <<<"$part")
    next=$(jq -r .next <<<"$part")
    rest "$part"
    {
      echo "Part #$p still has work: $(jq -r .title <<<"$part")"
      echo "If your setup is incomplete, tell the dispatcher and stop."
      [ -z "$next" ] || echo "Next: $next"
      if [ "$compactions" -ge 2 ]; then
        echo "This session has been compacted $compactions times. Hand over at once: push, write Next so a session with no memory can go on from it, set Session to \`none\`, and send the dispatcher \`Part $p: ready for the next session\`. Keep only the pieces the skill names. Never open it yourself (skill \`run-asks\`)."
      else
        unfit_line
        echo "Do the next step. If every piece left waits for Adam, write what for in Next, set Session to \`none\` and tell the dispatcher; if it is done, close the part and tell the dispatcher (skill \`run-asks\`)."
      fi
    } >&2
    exit 2
  fi
fi
[ -n "$ask" ] || exit 0

if [ "$session" = "$me" ]; then
  rest "$ask"
  {
    echo "Ask #$n still has work: $title"
    echo "If your setup is incomplete, tell the dispatcher and stop."
    [ -z "$next" ] || echo "Next: $next"
    if [ "$compactions" -ge 2 ]; then
      echo "This session has been compacted $compactions times. Hand over at once: push, write Next so a session with no memory can go on from it, set Session to \`none\`, and send the dispatcher \`Ask $n: ready for the next session\`. Keep only the pieces the skill names. Never open it yourself (skill \`run-asks\`)."
    else
      unfit_line
      echo "Do the next step. If only Adam can move it, label it \`ask:waiting\` with a **Waits for** line and send the front desk the question; if it is done, close it with proof and send the front desk the report (skill \`run-asks\`)."
    fi
  } >&2
  exit 2
fi
[ -z "$session" ] || exit 0 # somebody has it: nothing to do for anyone else
work=
[ "$role" != work ] || work=1
# A work session compacted twice is finished; the dispatcher opens the next.
[ -z "$work" ] || [ "$compactions" -lt 2 ] || exit 0
# Said once, so that a session told to stop can. A work session hears it once per ask: stop_hook_active
# stays true through a turn this hook extended. Any other chat, or an unwritable mark, goes by that flag.
[ -z "$work" ] || [ ! -e "$state_dir/told-$n" ] || exit 0
if [ -z "$work" ] || ! touch "$state_dir/told-$n" 2>/dev/null; then
  jq -e '.stop_hook_active == true' >/dev/null 2>&1 <<<"$input" && exit 0
fi
if [ -n "$work" ]; then
  echo "Ask #$n \"$title\" is next and nobody has it: claim it (\`scripts/asks.sh claim $n\`) and go on. If the dispatcher told you to stop, stop." >&2
else
  echo "Ask $n has no work session: if one is open and hasn't said ready (skill \`run-asks\`), send it there; only if there is none, open one. It is #$n, $title. Write its id in the Session line. The dispatcher does this (the front desk too, until an issue labeled \`dispatcher\` exists); any other chat tells it and stops." >&2
fi
exit 2
