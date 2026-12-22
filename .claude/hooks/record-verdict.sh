#!/usr/bin/env bash
# SubagentStop hook: records a reviewer's or tester's verdict on one commit, for scripts/verdict-ok.sh.
# It never blocks an agent: every path exits 0, and no verdict recorded means no merge.
input=$(cat)
field() { jq -r ".$1 // empty" <<<"$input" 2>/dev/null; }
agent=$(field agent_type)
case "$agent" in reviewer | tester) ;; *) exit 0 ;; esac
# The report is in a SubagentHandback call or the last message. Nothing else in the transcript is
# read: the brief holds the example verdict.
handback=
transcript=$(field agent_transcript_path)
if [ -f "$transcript" ]; then
  handback=$(jq -rRn 'last(inputs | fromjson? | select(.type == "assistant") | .message.content
    | arrays | .[] | select(.type == "tool_use" and .name == "SubagentHandback")
    | .input.message) // empty' "$transcript" 2>/dev/null)
fi
line=$(printf '%s\n%s\n' "$handback" "$(field last_assistant_message)" | tr -d '*`\r' |
  grep -E '^[[:space:]]*VERDICT: (PASS|CHANGES NEEDED) [0-9a-f]{40}[[:space:]]*$' | tail -n 1)
[[ "$line" =~ VERDICT:\ (PASS|CHANGES\ NEEDED)\ ([0-9a-f]{40}) ]] || exit 0
verdict=${BASH_REMATCH[1]} sha=${BASH_REMATCH[2]}
# The common git dir is shared by every worktree of the repo.
common=$(git -C "$(field cwd)" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || exit 0
mkdir -p "$common/waymark-verdicts" &&
  printf '%s\n%s\n%s\n' "$verdict" "$(date -u +%FT%TZ)" "$(field agent_id)" \
    >"$common/waymark-verdicts/$sha.$agent"
exit 0
