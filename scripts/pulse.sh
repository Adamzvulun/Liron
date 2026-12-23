#!/usr/bin/env bash
# Are the work chats working, and if not, why? It observes and explains; it never starts, stops or
# tells a chat anything.
#   send    on a work chat's machine, in its backup loop: the running agents, and the review and
#           play verdicts, as one small file on claude/pulse-<its ask or part>. The repo is public:
#           numbers, agent types, commit ids and times only.
#   report  at the front desk: each work chat's reason (FINISHED, WAITING, FORGOT, STUCK, SILENT,
#           or WORKING) with the facts behind it.
#   watch   at the front desk, in the background: ends with the report when a chat has had the same
#           bad reason on two looks in a row, or dev's checkpoint is red.
# Agents are read from Claude Code's own files, which may change shape: what can't be read is
# unknown, never fine. Text from GitHub and from the pulse branch is printed or dropped, never run.
#
# Usage: pulse.sh send [name] | report | watch
# Exit 0 fine, 2 something couldn't be read or sent.
source "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/parts.sh" || exit 2
die() { echo "pulse: $*" >&2; exit 2; }

# A piece as both sides see it: a pull request and the issues it closes are one.
UNITS='def units($r): [.[] | . as $p
    | ([$r[] | select(.number == $p.n or (.closes | index($p.n)) or ($p.branch != "" and .ref == $p.branch))][0]) as $pr
    | { id: ($pr.number // $p.n), ids: ([$p.n, $pr.number // empty] + ($pr.closes // []) | unique),
        branch: ($pr.ref // $p.branch), sha: $pr.sha, pr: ($pr != null), draft: ($pr.draft // false) }]
  | unique_by(.id);'

# ---------------------------------------------------------------- send

# One agent's log: when this turn began, its last line, what it wrote, which worktrees it touched.
AGENT='[inputs | fromjson? | select(type == "object")] as $l
  | def at: (.timestamp // empty) | sub("\\.[0-9]+Z$"; "Z") | (try fromdateiso8601 catch empty);
    def content: .message.content? // empty;
    def ended: .type == "assistant" and (.message.stop_reason == "end_turn"
      or any(content | arrays | .[]; .type == "tool_use" and .name == "SubagentHandback"));
    ([range($l | length) | select($l[.] | ended)]) as $ends
  # A resumed agent is timed from the message that woke it, not from its first brief.
  | (if $ends == [] then $l else $l[($ends | last) + 1:] end) as $turn
  | [$l[] | select(.type == "assistant") | content | arrays | .[] | select(.type == "tool_use")
      | .input | tostring] as $uses
  | { start: ([$turn[] | select(.type == "user" and (content | type) == "string") | at][0]
        // [$turn[] | at][0] // [$l[] | at][0]),
      last: ([$l[] | at] | max),
      written: ([$l[] | select(.type == "assistant" and (.message.usage.output_tokens | type) == "number")
          | {id: .message.id, t: at, n: .message.usage.output_tokens}]
        | group_by(.id) | map({t: (map(.t) | max), n: (map(.n) | max)})),
      trees: [$trees[] | . as $t
        | ([$uses[] | select(split($t.path)[1:] | any(test("^($|[^A-Za-z0-9._-])")))] | length) as $hits
        | select($hits > 0) | {piece: $t.piece, $hits}] }'

# The running agents of this session, one JSON line each; "null" if they can't be found at all.
agents() {
  local sid=${CLAUDE_CODE_SESSION_ID:-} dir found='' meta log info written booted one
  [[ $sid =~ ^[A-Za-z0-9-]+$ ]] || { echo null; return; }
  booted=$(awk '/^btime/{print $2}' /proc/stat 2>/dev/null)
  for dir in "$HOME"/.claude/projects/*/"$sid"; do
    [ -e "$dir.jsonl" ] || [ -d "$dir" ] || continue
    found=1
    for log in "$dir"/subagents/agent-*.jsonl; do
      [ -e "$log" ] || continue
      meta=${log%.jsonl}.meta.json
      written=$(stat -c %Y "$log") || written=0
      # Untouched since the machine started: left over, its process is gone.
      [ "$written" -ge "${booted:-0}" ] || continue
      if info=$(jq -ce 'select(type == "object" and (.agentType | type) == "string")' "$meta" 2>/dev/null); then
        # `finished`, unless the log went on afterwards (resumed).
        if jq -e '.finished == true' >/dev/null <<<"$info" &&
          [ "$written" -le $(($(stat -c %Y "$meta") + 60)) ]; then
          continue
        fi
        one=$(jq -cRn --argjson trees "$1" "$AGENT" "$log" 2>/dev/null) &&
          jq -c --argjson m "$info" '. + {type: $m.agentType, about: ($m.description // "" | tostring)}' <<<"$one" &&
          continue
      fi
      echo '{"type":"unknown"}'
    done
  done
  [ -n "$found" ] || echo null
}

send() {
  local name=${1:-} me o r units pieces='[]' trees='[]' changed='{}' verdicts='[]' unit id sha branch ref
  local commits common file kind out need at dir head main='' list ref_to held commit blob tree
  me="session_${CLAUDE_CODE_REMOTE_SESSION_ID#cse_}"
  o=$(owners) || die "can't read the asks and parts"
  r=$(prs) || die "can't read the pull requests"
  # Its part, else its ask.
  [ -n "$name" ] || name=$(jq -r --arg me "$me" '[.[] | select(.session == $me)] | sort_by(.part | not)
    | .[0].name // "" | split("#")[-1]' <<<"$o")
  [ -n "$name" ] || die "no ask or part names $me in its Session line"
  [[ $name =~ ^([0-9]+|test)$ ]] || die "usage: pulse.sh send [number | test]"
  units=$(jq -c --argjson r "$r" --arg me "$me" --arg name "$name" "$UNITS"'
    [.[] | select(.session == $me or (.name | split("#")[-1]) == $name) | .pieces[]] | units($r) | .[]' <<<"$o") ||
    die "can't read the pieces"
  git -C "$root" fetch -q origin || echo "pulse: couldn't fetch; verdicts may be unknown" >&2
  common=$(git -C "$root" rev-parse --path-format=absolute --git-common-dir) || die "not a git checkout"

  while IFS= read -r unit; do
    [ -n "$unit" ] || continue
    read -r id sha branch < <(jq -r '"\(.id) \(.sha // "-") \(.branch)"' <<<"$unit")
    commits='' at=0
    for ref in "refs/remotes/origin/$branch" "refs/heads/$branch" "$sha"; do
      [ -n "$branch" ] && git -C "$root" cat-file -e "$ref^{commit}" 2>/dev/null || continue
      commits+=$(git -C "$root" rev-list "origin/dev..$ref" 2>/dev/null)$'\n'
    done
    # The last real change: the branch, or the copy of its unfinished work (backup-work.sh).
    for ref in "refs/remotes/origin/$branch" "refs/heads/$branch" "refs/remotes/origin/claude/backup-${branch#claude/}"; do
      [ -n "$branch" ] && out=$(git -C "$root" log -1 --format=%ct "$ref" -- 2>/dev/null) || continue
      [ "${out:-0}" -le "$at" ] || at=$out
    done
    [ "$at" = 0 ] || changed=$(jq -c --arg id "$id" --argjson at "$at" '.[$id] = $at' <<<"$changed")

    [ "$sha" != - ] || sha=$(git -C "$root" rev-parse -q --verify "refs/remotes/origin/$branch^{commit}" 2>/dev/null)
    if [ -n "$branch" ] && [ -n "$sha" ]; then
      # The rule the merge uses, so "reviewed" and "played" mean the same here.
      need=null
      if out=$(cd "$root" && scripts/verdict-ok.sh "$sha" origin/dev 2>/dev/null); then need='"none"'
      else
        case $out in
        *'asked for changes'*) need='"fix"' ;;
        *'no reviewer PASS'*) need='"review"' ;;
        *'no tester PASS'*) need='"play"' ;;
        esac
      fi
      pieces=$(jq -c --argjson piece "$id" --arg sha "$sha" --argjson need "$need" \
        '. + [{$piece, $sha, $need}]' <<<"$pieces")
    fi
    for ref in $(sort -u <<<"$commits"); do
      for kind in reviewer tester; do
        file=$common/waymark-verdicts/$ref.$kind
        [ -f "$file" ] || continue
        case $(head -n 1 "$file") in PASS) out=true ;; 'CHANGES NEEDED') out=false ;; *) continue ;; esac
        at=$(date -d "$(sed -n 2p "$file")" +%s 2>/dev/null) || continue
        verdicts=$(jq -c --arg sha "$ref" --arg kind "$kind" --argjson pass "$out" --argjson at "$at" \
          --argjson piece "$id" '. + [{$sha, $kind, $pass, $at, $piece}]' <<<"$verdicts")
      done
    done
    # For the worktrees: whose commits are whose.
    trees=$(jq -c --argjson u "$unit" --arg commits "$commits" \
      '. + [$u + {commits: ($commits | split("\n") | map(select(. != "")))}]' <<<"$trees")
  done <<<"$units"

  # Each worktree but the main one, with its piece: by its branch, else by its commit.
  list=$(git -C "$root" worktree list --porcelain) || die "can't list the worktrees"
  out='[]'
  while read -r dir head branch; do
    [ -n "$main" ] || { main=$dir; continue; }
    out=$(jq -c --arg path "$dir" --arg head "$head" --arg branch "${branch#refs/heads/}" --argjson u "$trees" \
      '. + [{$path, piece: ([$u[] | select(.branch == $branch)][0].id
          // [$u[] | select(.commits | index($head))][0].id)}]' <<<"$out")
  done < <(awk '/^worktree /{d=$2} /^HEAD /{h=$2} /^branch /{b=$2} /^$/{print d, h, b; b=""}' <<<"$list"$'\n')

  out=$(agents "$out" | jq -cs --argjson u "$trees" --argjson changed "$changed" --argjson pieces "$pieces" \
    --argjson verdicts "$verdicts" '
    { v: 1, at: (now | floor), $pieces, $verdicts,
      agents: (if any(.[]; . == null) then null else [.[]
        | . as $a
        | ([(.about // "") | scan("#([0-9]+)")[0] | tonumber
              | . as $n | $u[] | select(.ids | index($n)) | .id][0]
            // ([(.trees // [])[] | select(.piece)] | max_by(.hits).piece)) as $piece
        | (if $piece then $changed["\($piece)"] else null end) as $at
        | { type: (.type | if test("^[A-Za-z0-9_:-]{1,40}$") then . else "other" end),
            $piece, start: (.start // null), last: (.last // null), changed: $at,
            tokens: (if $at then [(.written // [])[] | select(.t > $at) | .n] | add // 0 else null end) }] end) }') ||
    die "couldn't put the report together"

  ref_to=refs/heads/claude/pulse-$name
  held=$(git -C "$root" ls-remote origin "$ref_to") || die "can't reach GitHub"
  held=${held%%[[:space:]]*}
  blob=$(git -C "$root" hash-object -w --stdin <<<"$out") || die "can't write the file"
  # Vercel reads the settings of the commit it is given: without this it would try to build it.
  tree=$(git -C "$root" hash-object -w --stdin <<<'{"git":{"deploymentEnabled":false}}') &&
    tree=$(printf '100644 blob %s\tpulse.json\n100644 blob %s\tvercel.json\n' "$blob" "$tree" |
      git -C "$root" mktree) &&
    commit=$(git -C "$root" commit-tree "$tree" -m pulse) || die "can't write the commit"
  git -C "$root" push -q --force-with-lease="$ref_to:$held" origin "$commit:$ref_to" || die "can't push"
  echo "pulse: sent $(jq -r '.agents | if . == null then "unknown" else length end' <<<"$out") running agents to claude/pulse-$name"
}

# ---------------------------------------------------------------- report

# Only the shape `send` writes: the branch is public, so its file is anybody's text.
SHAPE='def int: type == "number" and . == floor and . >= 0 and . < 1e12;
  def maybe: . == null or int;
  def sha: type == "string" and test("^[0-9a-f]{40}$");
  def only($k): type == "object" and keys == ($k | sort);
  only(["v","at","agents","pieces","verdicts"]) and .v == 1 and (.at | int) and .at <= now + 300
  and (.agents == null or (.agents | type == "array" and all(.[];
        only(["type","piece","start","last","changed","tokens"])
        and (.type | type == "string" and test("^[A-Za-z0-9_:-]{1,40}$"))
        and all(.piece, .start, .last, .changed, .tokens; maybe))))
  and (.pieces | type == "array" and all(.[]; only(["piece","sha","need"]) and (.piece | int) and (.sha | sha)
        and (.need | IN(null, "review", "play", "fix", "none"))))
  and (.verdicts | type == "array" and all(.[]; only(["sha","kind","pass","at","piece"]) and (.sha | sha)
        and (.kind | IN("reviewer", "tester")) and (.pass | type == "boolean") and (.at | int) and (.piece | int)))'

WHY='def clean: gsub("[[:cntrl:]]"; " ");
  def mins: . / 60 | floor;
  # The bullet "- **Next:** …" with all its lines.
  def next: [("\n" + (. // "" | gsub("\r"; "")) | split("\n- **")[]) | select(startswith("Next:**"))
    | ltrimstr("Next:**")][0] // "";
  def says($ids): [next | split("\n")[] | splits("(?<=[.;]) +")
    | select(. as $s | any($ids[]; . as $n | $s | test("#\($n)($|[^0-9])")))
    | clean | sub("^ +"; "") | .[0:300]];
  def depends: [(. // "" | gsub("\r"; "") | split("\n\n")[]) | select(test("(^|\n)\\*{0,2}Depends on"))
    | split("Depends on")[1] | gsub("\\([^)]*\\)"; "") | scan("#([0-9]+)")[0] | tonumber];
  def agent($at): "  \(.type) on \(if .piece then "#\(.piece)" else "piece unknown" end): "
    + (if .start then "\($at - .start | mins) min" else "run time unknown" end) + ", "
    + (if .last then "last step \($at - .last | mins) min before the report" else "last step unknown" end) + ", "
    + (if .changed then "last change \($at - .changed | mins) min ago, \(.tokens // "unknown") tokens since"
       else "last change unknown" end);
  def trouble($at): . as $a | (.type | IN("builder", "designer")) as $writes
    | if $at - .last > 900 then "silent for \($at - .last | mins) min"
      elif $writes and .piece and .changed then
        ([$at - .start, $at - .changed] | min) as $idle
        | select($idle > 2700) | "\($idle | mins) min with no real change"
      else select($at - .start > 5400) | "running for \($at - .start | mins) min" end
    | "  STUCK: \($a.type) on \(if $a.piece then "#\($a.piece)" else "piece unknown" end), \(.)";

  . as $w | ($w.open | map({key: "\(.number)", value: .}) | from_entries) as $open
  | def isopen: $open["\(.)"] != null;
  [$w.owners[] | . as $o | $w.pulse["\($o.name)"] as $p
    | { name, session: (.session | if test("^session_[A-Za-z0-9]+$") then . else null end) } +
    if .session == "" or .session == "none" then {reason: "NOCHAT", facts: []}
    elif $p == null then {reason: "SILENT", facts: ["  no report that can be read"]}
    elif now - $p.at > 1500 then {reason: "SILENT", facts: ["  its last report is \(now - $p.at | mins) min old"]}
    elif $p.agents == null then {reason: "SILENT", facts: ["  its agents can’t be read"]}
    else
      $p.at as $at
      | [$p.agents[] | select(.type != "unknown" and .start != null and .last != null)] as $known
      | (($p.agents | length) - ($known | length)) as $unread
      | [$o.units[] | . as $u
          # An open issue of somebody else’s is not a piece of ours.
          | select(.pr or any(.ids[]; isopen))
          | select(.pr or all(.ids[] | $open["\(.)"] // empty; (.user.login | ascii_downcase) == $w.login))
          | . + { manned: any($p.agents[]; .piece as $n | $u.ids | index($n)),
              back: ([$p.verdicts[] | select((.pass | not) and (.piece as $n | $u.ids | index($n))) | .sha]
                | unique | length) }] as $left
      | [$left[] | select(.manned | not) | . as $u
          | ([.ids[] | $open["\(.)"].body // empty | depends[]] | unique
              | map(select(isopen and (. as $n | $u.ids | index($n) | not)))) as $deps
          | ($o.body | says($u.ids)) as $says
          | ($w.refs["refs/heads/" + .branch] // null) as $tip
          | ([$p.pieces[] | select(.sha == ($u.sha // $tip) and (.piece as $n | $u.ids | index($n)))][0].need) as $need
          | (if .pr then $w.checks[$u.sha // ""] // {} else {} end) as $c
          | (if $deps != [] then ["WAITING", "waits for \($deps | map("#\(.)") | join(", "))"]
             elif any($u.ids[]; $open["\(.)"].labels // [] | any(.name == "ask:waiting"))
               or any($says[]; test("waits? for Adam"; "i")) then ["WAITING", "waits for Adam"]
             elif .draft then ["FORGOT", "draft, no builder"]
             elif $c.dirty then ["FORGOT", "conflicts with dev, nobody on it"]
             elif $need == "fix" then ["FORGOT", "sent back, no builder"]
             elif $c.state == "red" then ["FORGOT", "checks red, nobody on it"]
             elif $c.state == "wait" then ["WAITING", "checks still running"]
             elif .pr and $c.state != "green" then ["FORGOT", "checks unknown, nobody on it"]
             elif (.pr | not) and $tip == null then
               ["FORGOT", if $w.refs["refs/heads/claude/backup-" + (.branch | ltrimstr("claude/"))]
                  then "started, not pushed, nobody on it" else "not started" end]
             elif $need == "review" then ["FORGOT", "built, not reviewed"]
             elif $need == "play" then ["FORGOT", "reviewed, not played"]
             elif $need == "none" then ["FORGOT", "passed and green, not merged"]
             else ["FORGOT", "review state unknown, nobody on it"] end) as [$kind, $step]
          | {id: $u.id, $kind, $step, says: (if $kind == "FORGOT" then $says[0:2] else [] end)}] as $idle
      | ([$known[] | trouble($at)] + [$left[] | select(.back >= 3) | "  STUCK: #\(.id) was sent back \(.back) times"]) as $stuck
      | (if $stuck != [] then "STUCK"
         elif $unread > 0 then "SILENT"
         elif ($p.agents | length) >= 4 then "WORKING"
         elif $o.units == [] or $left == [] then "FINISHED"
         elif any($idle[]; .kind == "FORGOT") then "FORGOT"
         else "WAITING" end) as $reason
      | { $reason, facts: (["  \($known | length) of 4 agents work"
            + (if $unread > 0 then ", \($unread) more can’t be read: unknown" else "" end)]
          + [$known[] | agent($at)] + $stuck
          + (if $o.units == [] then ["  its Pieces line is empty"]
             elif $left == [] then ["  no listed piece is left"]
             elif $reason == "WAITING" and $idle == [] then ["  every open piece has an agent on it"]
             else [] end)
          + [$idle[] | "  \(.kind) #\(.id): \(.step)", (.says[] | "    Next says: \(.)")]) }
    end]'

# The newest checkpoint on dev with a result, as merge-when-green.sh reads it: "green" or "red <id>".
checkpoint() {
  local runs
  runs=$(get "actions/runs?branch=dev&event=push&per_page=100" '.workflow_runs | type == "array"') || return 1
  jq -r '[.workflow_runs[] | select((.path | startswith(".github/workflows/checkpoint.yml"))
      and (.conclusion | IN("success", "failure", "timed_out", "startup_failure")))][0]
    | if . == null then "unknown" elif .conclusion == "success" then "green" else "red \(.id)" end' <<<"$runs"
}

# {dev, chats: [{name, session, reason, facts}]}
look() {
  local o r open refs='[]' dev name sha n json file pulse='{}' checks='{}' dirty state
  o=$(owners) || die "can't read the asks and parts"
  r=$(prs) || die "can't read the pull requests"
  open=$(pages "issues?state=open&") || die "can't read the issues"
  json=$(get "git/matching-refs/heads/claude" 'type == "array"') || die "can't read the branches"
  refs=$(jq -c 'map({key: .ref, value: .object.sha}) | from_entries' <<<"$json") || die "can't read the branches"
  dev=$(checkpoint) || die "can't read dev's checkpoint"
  o=$( { echo "$o"; echo "$open"; } | jq -cs --argjson r "$r" "$UNITS"'
    .[1] as $open | [.[0][] | . as $o | . + {units: (.pieces | units($r)),
      body: ([$open[] | select("\(.number)" == ($o.name | split("#")[-1])) | .body][0] // "")}]') ||
    die "can't read the pieces"

  while read -r n name; do
    file=''
    if json=$(get "contents/pulse.json?ref=claude/pulse-$n" '.content | type == "string"' 2>/dev/null); then
      file=$(jq -r .content <<<"$json" | base64 -d 2>/dev/null | head -c 100000 |
        jq -ce "select($SHAPE)" 2>/dev/null) || file=''
    fi
    [ -z "$file" ] || pulse=$(jq -c --arg name "$name" --argjson f "$file" '.[$name] = $f' <<<"$pulse")
  done < <(jq -r '.[] | select(.session != "" and .session != "none") | "\(.name | split("#")[-1]) \(.name)"' <<<"$o")

  # Checks and conflicts, only of the pull requests nobody is on.
  while read -r n sha; do
    json=$(get "pulls/$n" '.mergeable_state') || die "can't read #$n"
    dirty=$(jq '.mergeable_state == "dirty"' <<<"$json")
    json=$(get "commits/$sha/check-runs?per_page=100" '.check_runs | type == "array"') || die "can't read the checks of #$n"
    state=$(jq -r 'if .total_count > (.check_runs | length) then "unknown"
      elif .total_count == 0 or any(.check_runs[]; .status != "completed") then "wait"
      elif any(.check_runs[]; if .name == "all checks" then .conclusion != "success"
        else .conclusion | IN("success", "skipped", "neutral") | not end) then "red"
      elif any(.check_runs[]; .name == "all checks") then "green" else "unknown" end' <<<"$json")
    checks=$(jq -c --arg sha "$sha" --argjson dirty "$dirty" --arg state "$state" \
      '.[$sha] = {$dirty, $state}' <<<"$checks")
  done < <(jq -r --argjson pulse "$pulse" '[.[] | ([$pulse[.name].agents[]?.piece]) as $on | .units[]
      | select(.pr and all(.ids[]; . as $n | $on | index($n) | not)) | "\(.id) \(.sha)"] | unique | .[]' <<<"$o")

  printf '%s\n' "$o" "$open" | jq -cs --argjson pulse "$pulse" --argjson checks "$checks" --argjson refs "$refs" \
    --arg login "$owner" --arg dev "$dev" \
    "{owners: .[0], open: .[1], \$pulse, \$checks, \$refs, \$login} | {dev: \$dev, chats: ($WHY)}" ||
    die "couldn't work out the reasons"
}

show() {
  jq -r '"dev checkpoint: \(.dev)", (.chats[]
    | "\n\(.name): \(if .reason == "NOCHAT" then "no chat has it" else .reason end)"
      + (if .session then " (\(.session))" else "" end), .facts[])' <<<"$1"
}

watch() {
  local common memory seen now before='{}' told
  common=$(git -C "$root" rev-parse --path-format=absolute --git-common-dir) || die "not a git checkout"
  memory=$common/waymark-session/pulse
  mkdir -p "${memory%/*}" || die "can't write $memory"
  while :; do
    if seen=$(look); then
      now=$(jq -c '(.chats | map({key: .name, value: .reason}) | from_entries)
        + (if .dev | startswith("red") then {dev: .dev} else {} end)' <<<"$seen")
      told=$(jq -ce 'select(type == "object")' "$memory" 2>/dev/null) || told='{}'
      # What was told is forgotten once it changes; then it may be told again.
      told=$(jq -c --argjson now "$now" 'with_entries(select($now[.key] == .value))' <<<"$told")
      news=$(jq -nc --argjson now "$now" --argjson before "$before" --argjson told "$told" '$now
        | with_entries(select(.key as $k | .value as $v | $told[$k] != $v and ($k == "dev"
            or ($before[$k] == $v and ($v | IN("WORKING", "NOCHAT") | not)))))')
      echo "$(jq -c --argjson news "$news" '. + $news' <<<"$told")" >"$memory" || die "can't write $memory"
      if [ "$news" != '{}' ]; then
        jq -r 'to_entries[] | "NEW: \(.key) \(.value)"' <<<"$news"
        show "$seen"
        return 0
      fi
      before=$now
    else
      echo "pulse: this look failed; trying again at the next" >&2
    fi
    sleep "${PULSE_EVERY:-300}"
  done
}

case ${1:-} in
send) send "${2:-}" ;;
report)
  seen=$(look) || exit 2
  show "$seen"
  ;;
watch) watch ;;
*) die "usage: pulse.sh send [name] | report | watch" ;;
esac
