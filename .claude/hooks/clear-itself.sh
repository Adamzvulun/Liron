#!/usr/bin/env bash
# PreCompact hook: the front desk's chat clears itself, at an automatic compaction only. When all it
# would lose is saved (`memory.sh saved`), stdout tells the compaction to write two lines only, and a mark tells session-start.sh to
# say the chat was cleared. In every other case it prints nothing, which leaves the ordinary summary.
# Always exit 0: exit 2 would block the compaction.
# Time: 2 seconds for the input, then 20 and 2 to be killed; the registered timeout is above that.
# Registered in .claude/settings.json under PreCompact.
ROOT="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/../.." && pwd)"
common=$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || exit 0
[ "$(cat "$common/waymark-session/role" 2>/dev/null)" = front-desk ] || exit 0

ordinary() { echo "clear-itself: $*; the ordinary summary" >&2; exit 0; }
input=''
[ -t 0 ] || input=$(timeout 2 cat)
jq -e 'type == "object"' >/dev/null 2>&1 <<<"$input" || ordinary "the hook’s input can’t be read"
# A helper's compaction is not the chat's own.
jq -e '(.agent_id // "") == "" and (.agent_type // "") == ""' >/dev/null <<<"$input" || exit 0
id=$(jq -r '.session_id // empty' <<<"$input")
id=${id//[^A-Za-z0-9_-]/}
[ -n "$id" ] || ordinary "no session id"
mark="$common/waymark-session/cleared-$id"
# One left by a compaction that never came must not speak for this one.
rm -f "${mark:?}"
[ "$(jq -r '.trigger // empty' <<<"$input")" = auto ] || ordinary "not an automatic compaction"
why=$(timeout -k 2 "${CLEAR_TIMEOUT:-20}" bash "$ROOT/scripts/memory.sh" saved "$(jq -r '.transcript_path // empty' <<<"$input")" \
  "$common/waymark-session/flight-$id" 2>&1)
case $? in
0) ;;
124 | 137) ordinary "the check of the memory took too long" ;;
*) ordinary "${why//$'\n'/ }" ;;
esac
touch "$mark" || ordinary "can’t leave the mark"
cat <<'END'
This chat is being cleared on purpose. All it needs to keep is saved in its memory, which is printed into the chat right after this summary, so do not summarize the conversation. This replaces every other instruction about what the summary holds: write only these two lines, and nothing else.
1. This chat was cleared on purpose; its memory is printed after this summary.
2. Adam’s last ask that has no answer yet: <his message, word for word and whole; or "nothing">
Only a message from Adam himself counts for line 2, never one from another chat, a schedule, a hook or a tool.
END
exit 0
