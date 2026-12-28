#!/usr/bin/env bash
# The dispatcher's regular check in one go (#1721): asks.sh check and front, tidy.sh, pulse.sh report
# and, with parts open, parts.sh check and overlap. It only reads GitHub, and prints only what changed:
#   one line per work chat (reason, age of its last report), then the faults new since the last run,
#   those told again, those gone, and one line counting the unchanged ones.
# With nothing new or gone and every chat WORKING or WAITING, that last line is all.
# A fault that stands is told again: STUCK, SILENT, FORGOT, OVER, a red dev (pulse.sh watch’s rule)
# and a lead quiet while its pieces wait after an hour, the others after six. A look that fails,
# or can’t read something (an unknown lead too), says so each time,
# and what it had told before is kept. A stopped lead is pulse.sh’s STUCK; get_session says the rest.
# Memory and the full output of every look: waymark-session/ in the git dir, never in the tree.
# Text from GitHub is printed, never run.
#
# Usage: hourly.sh
# Exit 0 every look was read (faults or not), 2 something couldn't be read or remembered.
source "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/asks.sh" || exit 2
die() { echo "hourly: $*" >&2; exit 2; }
# A little under the hour and the six: a wake that comes a few minutes early must not skip its turn.
urgent=3000 other=21000 width=200

[ $# = 0 ] || die "usage: hourly.sh"
common=$(git -C "$root" rev-parse --path-format=absolute --git-common-dir) || die "not a git checkout"
dir=$common/waymark-session
mkdir -p "$dir" || die "can't write $dir"
memory=$dir/hourly.json full=$dir/hourly.txt
tmp=$(mktemp -d) || die "no temporary folder"
trap 'rm -rf "${tmp:?}"' EXIT

# <file> <script> <args>: side by side, as they only read (tidy.sh alone fetches).
look() {
  local file=$tmp/$1
  shift
  {
    timeout -k 5 85 "$root/scripts/$1" "${@:2}" >"$file.out" 2>"$file.err"
    echo $? >"$file.code"
  } &
}
# The limits add up to under the 120 s a Bash call gets: the longest real look took 17 s.
looks=(check front tidy pulse)
look check asks.sh check
look front asks.sh front
look tidy tidy.sh
look pulse pulse.sh report
# No part open: nothing for parts.sh to compare. Not known: ask it anyway, and it says why.
if [ "$(ASKS_TIMEOUT=10 asks "$part_label" | jq length)" != 0 ]; then
  looks+=(parts overlap)
  look parts parts.sh check
  look overlap parts.sh overlap
fi
wait

# When each chat last sent its report. After the looks, so that two fetches never meet.
ages='{}' ages_failed=''
if out=$(timeout 10 git -C "$root" fetch -q --prune origin \
  "+refs/heads/${branch_prefix}pulse-*:refs/remotes/origin/${branch_prefix}pulse-*" 2>&1) &&
  out=$(git -C "$root" for-each-ref --format='%(refname:lstrip=3) %(committerdate:unix)' \
    "refs/remotes/origin/${branch_prefix}pulse-*" 2>&1); then
  ages=$(jq -Rsc --arg p "${branch_prefix}pulse-" '[split("\n")[] | select(. != "") | split(" ")
    | {key: (.[0] | ltrimstr($p)), value: (.[1] | tonumber)}] | from_entries' <<<"$out") || die "can't read the reports' ages"
else
  ages_failed=${out##*$'\n'}
fi

: >"$full" || die "can't write $full"
results='[]'
for name in "${looks[@]}"; do
  code=$(cat "$tmp/$name.code" 2>/dev/null) || code=''
  { echo "== $name (exit ${code:-unknown})"
    cat "$tmp/$name.out" "$tmp/$name.err" | tr -d '\000-\010\013-\037\177'
    echo; } >>"$full"
  results=$(jq -c --arg name "$name" --argjson code "${code:-255}" --rawfile out "$tmp/$name.out" \
    --rawfile err "$tmp/$name.err" '. + [{$name, $code, $out, $err}]' <<<"$results") || die "can't read $name"
done

told=$(jq -ce 'select(type == "object" and all(.[]; (.since | type) == "number" and (.at | type) == "number"
  and (.look | type) == "string" and (.line | type) == "string"))' "$memory" 2>/dev/null) || told='{}'

report=$(jq -c --slurpfile told <(echo "$told") --argjson ages "$ages" --arg agesFailed "$ages_failed" \
  --arg dev "$dev_branch" --argjson urgent "$urgent" --argjson other "$other" --argjson width "$width" '
  def clean: gsub("[[:cntrl:]]"; " ");
  def cut: clean | if length > $width then .[0:$width - 1] + "…" else . end;
  def lines: split("\n") | map(clean) | map(select(. != ""));
  # The same fault an hour on: minutes, hours, tokens, times of day and places in line move by themselves.
  def same: gsub("[0-9]{1,2}:[0-9]{2}"; "N") | gsub("[0-9]+(\\.[0-9]+)?[kM]?(?= (min|h|tokens|times)\\b)"; "N")
    | gsub("[0-9]+(st|nd|rd|th)(?= in line)"; "N");
  def names: {check: "asks check", front: "front", tidy: "tidy", pulse: "pulse", parts: "parts check",
    overlap: "parts overlap"}[.];
  def fault($look; $line): {$look, $line, key: "\($look) · \($line | same)",
    urgent: ($look == "pulse" and ($line | test("(^|: +)(STUCK|SILENT|FORGOT|OVER)\\b|: lead quiet for |checkpoint: red"))),
    unread: ($line | test("can’t be read|checkpoint: unknown|no report that|: lead: .*unknown"))};

  # pulse.sh report: its checkpoint line, then each chat’s reason and the indented facts.
  def chats: reduce .[] as $l ({chats: [], items: []};
    ($l | capture("^(?<name>(part )?#[0-9]+): (?<reason>no chat has it|[A-Z]+)( \\((?<session>session_[A-Za-z0-9]+)\\))?$")
      // null) as $c
    | if $c then
        if $c.reason == "no chat has it" then .items += [fault("pulse"; $l)] | .chat = null
        else .chats += [$c] | .chat = $c.name
          | if $c.reason | IN("WORKING", "WAITING", "STUCK", "FORGOT") then .
            else .items += [fault("pulse"; "\($c.name): \($c.reason)")] end
        end
      elif $l | startswith("\($dev) checkpoint: ") then
        if $l | test(": green$") then . else .items += [fault("pulse"; $l)] end
      elif .chat == null then .
      elif $l | test("^  (STUCK|FORGOT|WAITING|UNKNOWN)\\b|: OVER\\b|can’t be read|no report that|^  lead quiet for |^  lead: .*unknown") then
        (if $l | test(": OVER\\b") then "OVER, \($l | sub("^ +"; "") | sub(": OVER.*"; ""))"
         else $l | sub("^ +"; "") end) as $fact
        | .items += [fault("pulse"; "\(.chat): \($fact)")]
      else . end);

  reduce .[] as $r ({items: [], chats: [], failed: [], read: []};
    ($r.out | lines) as $out
    | (if $r.name == "front" then (if $out == [] then {} else ($out[0] | fromjson? // null) end) else null end) as $front
    | (($r.code == 0 or ($r.code == 1 and ($r.name | IN("check", "tidy", "parts")) and $out != []))
        and ($r.name != "pulse" or ($out[0] // "" | startswith("\($dev) checkpoint: ")))
        and ($r.name != "front" or $front != null)) as $ok
    | if $ok | not then
        .failed += ["FAILED · \($r.name | names) (exit \($r.code)): \(($r.err | lines | last) // ($out | last) // "no output")"]
      else .read += [$r.name | names]
      | if $r.name == "pulse" then ($out | chats) as $p | .chats = $p.chats | .items += $p.items
        elif $r.name == "front" then
          (if $front.number then "#\($front.number) (\($front.state)) \($front.session // "") \($front.title)"
           else "nothing in line" end) as $line
          | .front = (if $front.number then "#\($front.number)" else "none" end)
          | .items += [fault("front"; $line) + {info: true}]
        elif $r.name == "overlap" then
          # One owner sorts out its own. The key leaves the files out: the pair is the fault.
          .items += [$out[] | select(test(", same owner \\(") | not) | . as $l
            | fault("parts overlap"; $l) + {key: "parts overlap · \($l | sub("\\): .*"; ")"))"}]
        elif $r.code == 1 then .items += [$out[] | fault($r.name | names; .)]
        else . end
      end)
  | . as $seen | $told[0] as $told | (now | floor) as $now
  | ($seen.items | unique_by(.key)) as $items
  | [$items[] | . as $i | $told[.key] as $t
      | $i + if $t == null then {word: "new", since: $now, at: $now}
        elif $i.unread then {word: "unread", since: $t.since, at: $now}
        elif ($i.info | not) and $now - $t.at >= (if $i.urgent then $urgent else $other end)
          then {word: "still \(($now - $t.since) / 3600 | round) h", since: $t.since, at: $now}
        else {word: null, since: $t.since, at: $t.at} end] as $all
  # Gone only when its look was read: a failed one keeps what it had.
  | ([$told | to_entries[] | select(.key as $k | all($items[]; .key != $k))]) as $missing
  | [$missing[] | select(.value.look | IN($seen.read[]))] as $gone
  | [$all[] | select(.word == null and (.info | not))] as $unchanged
  | [$gone[] | select(.value.look != "front") | "gone · \(.value.look): \(.value.line)"] as $goneLines
  | [$all[] | select(.word) | "\(.word) · \(.look): \(.line)"] as $told_now
  | ([$seen.chats[] | (.name | split("#")[-1]) as $n
      | "\(.name) \(.reason) · " + (if $agesFailed != "" then "report age unknown"
          elif $ages[$n] then "report \(($now - $ages[$n]) / 60 | floor) min old" else "no report" end)
        + (if .session then " · \(.session)" else "" end)]) as $chatLines
  | ($seen.failed + if $agesFailed == "" then [] else ["FAILED · report ages: \($agesFailed)"] end) as $failed
  | ($told_now != [] or $goneLines != [] or $failed != []
      or any($seen.chats[]; .reason | IN("WORKING", "WAITING") | not)) as $loud
  | ($all | map(select(.word == "new")) | length) as $new
  | { failed: ($failed != []),
      memory: ([$all[] | {key, value: {since, at, look, line}}] + [$missing[] | select(.value.look | IN($seen.read[]) | not)]
        | from_entries),
      screen: ((if $loud then $chatLines else [] end) + $failed + $told_now + $goneLines | map(cut)),
      last: ("hourly: "
        + (if $failed != [] then "\($failed | length) NOT READ · " else "" end)
        + (if $new == 0 and $goneLines == [] then "nothing new or gone" else "\($new) new, \($goneLines | length) gone" end)
        + " · \($unchanged | length) unchanged"
        + (if $unchanged == [] then "" else
            " (oldest \(($now - ($unchanged | map(.since) | min)) / 60 | floor
              | if . < 120 then "\(.) min" else "\(. / 60 | floor) h" end))" end)
        + (if $seen.front then " · front \($seen.front)" else "" end)) }' <<<"$results") || die "can't compare with the last run; full output: $full"

jq -r '.screen[]' <<<"$report"
echo "$(jq -r .last <<<"$report") · full: $full"
jq -c .memory <<<"$report" >"$memory.new" && mv "$memory.new" "$memory" || die "can't write $memory"
[ "$(jq .failed <<<"$report")" = false ] || exit 2
