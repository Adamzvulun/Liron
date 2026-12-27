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
report=$(printf '%s\n%s\n' "$handback" "$(field last_assistant_message)" | tr -d '*`\r')
line=$(printf '%s\n' "$report" |
  grep -E '^[[:space:]]*VERDICT: (PASS|CHANGES NEEDED) [0-9a-f]{40}[[:space:]]*$' | tail -n 1)
[[ "$line" =~ VERDICT:\ (PASS|CHANGES\ NEEDED)\ ([0-9a-f]{40}) ]] || exit 0
verdict=${BASH_REMATCH[1]} sha=${BASH_REMATCH[2]}
own=$verdict
# The common git dir is shared by every worktree of the repo.
common=$(git -C "$(field cwd)" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || exit 0
file="$common/waymark-verdicts/$sha.$agent"
# Line 3 names who stands behind the verdict. Several reviewers may share a commit (one per area),
# so a CHANGES NEEDED holds until every agent that asked for changes has passed it itself.
me=$(field agent_id)
others=
if [ "$(head -n 1 "$file" 2>/dev/null)" = 'CHANGES NEEDED' ]; then
  for id in $(sed -n 3p "$file"); do
    [ -n "$me" ] && [ "$id" = "$me" ] || others+="$id "
  done
fi
if [ "$verdict" = PASS ] && [ -n "$others" ]; then verdict='CHANGES NEEDED' ids=${others% }
elif [ "$verdict" = PASS ]; then ids=$me
else ids=$others${me:-unknown}; fi
mkdir -p "$common/waymark-verdicts" &&
  printf '%s\n%s\n%s\n' "$verdict" "$(date -u +%FT%TZ)" "$ids" >"$file"

# One line a verdict, only ever added to, for scripts/why-lost.ts (#1724); backup-work.sh sends it to
# GitHub, which is public: no word of the report but the fixed ones below.
log=$common/waymark-verdicts/log
[[ $me =~ ^[A-Za-z0-9_-]+$ ]] || me=unknown
# A resumed agent: this turn is what came after its last verdict.
after=$(grep -F "\"id\":\"$me\"" "$log" 2>/dev/null | tail -n 1 | jq -r '.end // empty' 2>/dev/null)
turn=$(jq -cRn --arg after "$after" '[inputs | fromjson? | select((.timestamp | type) == "string")
    | (.timestamp | sub("\\.[0-9]+Z$"; "Z")) as $t | select($t > $after) | {$t, row: .}]
  | {start: .[0].t, said: [.[].row | select(.type == "assistant") | .message.content | arrays | .[]
      | if .type == "tool_use" and .name == "SubagentHandback" then .input.message else .text end
      | strings] | join("\n")}' "$transcript" 2>/dev/null)
[ -n "$turn" ] || turn='{}'
# Only the start goes on as an argument: a long turn is over the 128 KB one argument may hold.
start=$(jq -r '.start // empty' <<<"$turn")
# Said nothing new since: the old report, read again, is not a second review.
if [ -n "$after" ] && ! printf '%s\n%s\n' "$(jq -r '.said // ""' <<<"$turn")" "$(field last_assistant_message)" |
  tr -d '*`\r' | grep -qE "^[[:space:]]*VERDICT: $own $sha[[:space:]]*$"; then
  exit 0
fi
kinds=$(printf '%s\n' "$report" | grep -E '^[[:space:]]*KINDS:' | tail -n 1)
sid=''
[ -z "${CLAUDE_CODE_REMOTE_SESSION_ID:-}" ] || sid=session_${CLAUDE_CODE_REMOTE_SESSION_ID#cse_}
jq -cn --arg id "$me" --arg sid "$sid" --arg agent "$agent" --arg sha "$sha" --arg own "$own" \
  --arg start "$start" --arg end "$(date -u +%FT%TZ)" --arg kinds "$kinds" '
  "correctness data security tests docs words screen accessibility unneeded" as $list
  | {v: 1, $id, $sid, $agent, $sha, pass: ($own == "PASS"), start: (if $start == "" then null else $start end), $end,
     kinds: (if $kinds == "" then null else
       [$kinds | ascii_downcase | sub("^\\s*kinds:"; "") | splits("[^a-z]+")
         | select(. as $k | $list | split(" ") | index($k))] | unique end)}' >>"$log" 2>/dev/null
exit 0
