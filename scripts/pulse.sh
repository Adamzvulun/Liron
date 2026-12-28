#!/usr/bin/env bash
# Are the work chats working, and if not, why? It observes and explains; it never starts, stops or
# tells a chat anything.
#   send    on a work chat's machine, in its backup loop: the running agents, the review and play
#           verdicts, how often the chat was compacted, and what the lead and each agent of the
#           session used (tokens, time, waiting), as one small file on
#           claude/pulse-<its ask or part> (branches, labels and check names: asks.sh’s settings). The repo is public: numbers, agent types, commit ids
#           and times only. Beside it, in lead.json: when the lead last took a step, and whether it
#           ended in an API error. A file of its own, so that a reader from before it still reads pulse.json.
#   report  for the dispatcher: each work chat's reason (FINISHED, WAITING, FORGOT, STUCK, SILENT,
#           UNKNOWN or WORKING) with the facts behind it; OVER: compacted more than twice. A piece
#           standing in line for GitHub's places (places.sh) is PAUSED, not forgotten or stuck. STUCK
#           too: a lead that ended in an API error, or took no step for over 40 minutes with no agent
#           at work and a piece FORGOT, or none PAUSED or waiting. Quiet so long while a piece waits:
#           not STUCK, a line says to look at the chat. While anyone stands in line, a piece not
#           started doesn't count here: a chat starts nothing then. While the chat's own ask or part
#           says it `Rests until` a time (asks.sh's REST), its lead's quiet is explained: neither is said.
#   watch   for the dispatcher, in the background: ends with the report when something is newly wrong
#           with a chat on two sends in a row, when dev's checkpoint is red, or when it can't look
#           (three times in a row). An ask or part worked on with no chat (NOCHAT): on two looks,
#           unless it is parked or Adam's. STUCK, SILENT, FORGOT, OVER, NOCHAT and a red dev again
#           each hour they last. A chat that stopped while its pieces wait is SILENT within about
#           2 h 30: its report loop ends after two hours at most, and only a living lead restarts it.
# Agents are read from Claude Code's own files, which may change shape: what can't be read is
# unknown, never fine. Text from GitHub and from the pulse branch is printed or dropped, never run.
#
# Usage: pulse.sh send [name] | report | watch
# Exit 0 fine, 2 something couldn't be read or sent.
source "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/parts.sh" || exit 2
die() { echo "pulse: $*" >&2; exit 2; }

# A piece as both sides see it: a pull request and the issues it closes are one. `also`: the issues
# its title names, whose agents are on it too. A title's number counts only when one open pull request
# names it, and it is no ask's or part's ($never).
UNITS='def units($r; $never): (([$r[] | .named // [] | unique | .[]] | group_by(.) | map(select(length == 1) | .[0])) - $never) as $sole
  | [$r[] | .named = [(.named // [])[] | select(. as $n | $sole | index($n))]] as $r
  | [.[] | . as $p
    | ([$r[] | select(.number == $p.n or (.closes | index($p.n)) or ($p.branch != "" and .ref == $p.branch)
          or ($p.branch == "" and (.named | index($p.n))))][0]) as $pr
    | { id: ($pr.number // $p.n), ids: ([$p.n, $pr.number // empty] + ($pr.closes // []) | unique),
        also: (($pr.named // []) - [$p.n, $pr.number // empty] - ($pr.closes // [])),
        repair: ($pr.repair // false), branch: ($pr.ref // $p.branch), sha: $pr.sha, pr: ($pr != null), draft: ($pr.draft // false) }]
  | unique_by(.id);'

# ---------------------------------------------------------------- send

# The pull request a commit was made for: the oldest that holds it. Pieces are built on each other's
# commits, and dev takes each as one squashed commit, so origin/dev..branch lists the other's too.
# Nothing when no pull request holds it. Remembered in $2; fails if GitHub doesn't say.
made_for() {
  local json n
  n=$(cat "$2/$1" 2>/dev/null)
  if [ -z "$n" ]; then
    json=$(get "commits/$1/pulls" 'type == "array"') || return 1
    n=$(jq -r 'map(.number) | min // empty' <<<"$json") || return 1
    [ -z "$n" ] || { mkdir -p "$2" && echo "$n" >"$2/$1"; }
  fi
  echo "$n"
}

# One agent's (or the lead's) log: when this turn began, its last line, what it wrote, which worktrees
# it touched, and what it used since it began.
# Usage: tokens count each message once, at its largest numbers. `seconds` runs from the first line to
# the last step, without the gaps between the message that woke it and a turn that had finished, was
# interrupted or ended in an API error (usage limit): the `isApiErrorMessage` row, not seen in a real
# log yet. `waiting` is the time in calls known to wait: a command with a `sleep` or a
# `gh … watch` in it (whole, though it may also work), merge-when-green.sh, a wait tool; calls that
# overlap count once. A script that polls inside itself otherwise isn't seen. A background command
# returns at once, so counts as it is. What the log doesn't say is null, not 0.
AGENT='[inputs | fromjson? | select(type == "object")] as $l
  | def at: (.timestamp // empty) | sub("\\.[0-9]+Z$"; "Z") | (try fromdateiso8601 catch empty);
    def content: .message.content? // empty;
    def ended: .type == "assistant" and (.message.stop_reason == "end_turn"
      or any(content | arrays | .[]; .type == "tool_use" and .name == "SubagentHandback"));
    def interrupted: .type == "user" and (.interruptedBySystem == true
      or any(content | if type == "string" then . else (arrays | .[] | select(.type == "text") | .text) end;
        test("^\\[Request interrupted by user( for tool use)?\\]$")));
    def result: any(content | arrays | .[]; .type == "tool_result");
    def waits: (.name | IN("Sleep", "Wait")) or (.name == "TaskOutput" and .input.block? != false)
      or (.name == "Bash" and .input.run_in_background? != true and (.input.command? // "" | tostring
        | test("(^|[;&|({\n]|\\b(do|then))\\s*(sleep\\s+[0-9$\"]|((bash|timeout\\s+\\S+)\\s+)*[^\\s;&|]*merge-when-green\\.sh)|\\bgh\\s+(run|pr)\\s[^\n;|&]*(watch)\\b")));
    def spent:
      (reduce ($l[] | select(.type == "user" or .type == "assistant")
          | at as $t | {$t, over: (ended or interrupted or .isApiErrorMessage == true), back: result,
            user: (.type == "user")}) as $x
        ({seconds: null, t: null, over: false};
          if .t == null then .seconds = 0
          elif .over and $x.user and ($x.back | not) then .
          else .seconds += ([$x.t - .t, 0] | max) end
          | .t = $x.t | if $x.back then . else .over = $x.over end) | .seconds) as $seconds
      | ([$l[] | select(.type == "user") | at as $t | content | arrays | .[] | select(.type == "tool_result")
          | {key: (.tool_use_id // "" | tostring), value: $t}] | from_entries) as $back
      | ([$l[] | select(.type == "assistant") | at as $t | content | arrays | .[]
          | select(.type == "tool_use" and waits) | (.id // "" | tostring) as $id | select($back[$id])
          | {$id, from: $t, to: $back[$id]}] | unique_by(.id)
          # Calls that overlap are one wait.
          | reduce sort_by(.from)[] as $w ({n: 0, to: 0};
              .n += ([$w.to - ([$w.from, .to] | max), 0] | max) | .to = ([.to, $w.to] | max)) | .n) as $waiting
      | ([$l[] | select(.type == "assistant" and (.message.usage | type) == "object")
          | {id: (.message.id // .uuid), u: .message.usage}] | group_by(.id)) as $messages
      | def total($k): [$messages[] | [.[].u[$k] | numbers] | max | numbers] | if . == [] then null else add end;
        {$seconds, waiting: (if $seconds then [$waiting, $seconds] | min else null end),
          input: total("input_tokens"), cache_read: total("cache_read_input_tokens"),
          cache_write: total("cache_creation_input_tokens"), output: total("output_tokens")};
    ([range($l | length) | select($l[.] | ended)]) as $ends
  # A resumed agent is timed from the message that woke it, not from its first brief.
  | (if $ends == [] then $l else $l[($ends | last) + 1:] end) as $turn
  | [$l[] | select(.type == "assistant") | content | arrays | .[] | select(.type == "tool_use")
      | .input | tostring] as $uses
  # TaskStop leaves no `finished` in the meta: the log ends with this row.
  | { stopped: ([$l[] | select(.type == "user" or .type == "assistant")] | last
        | interrupted),
      usage: spent,
      step: ([$l[] | select(.type == "assistant") | at] | max),
      error: ([$l[] | select(.type == "user" or .type == "assistant")] | last
        | if . == null then null else .isApiErrorMessage == true end),
      start: ([$turn[] | select(.type == "user" and (content | type) == "string") | at][0]
        // [$turn[] | at][0] // [$l[] | at][0]),
      last: ([$l[] | at] | max),
      written: ([$l[] | select(.type == "assistant" and (.message.usage.output_tokens | type) == "number")
          | {id: .message.id, t: at, n: .message.usage.output_tokens}]
        | group_by(.id) | map({t: (map(.t) | max), n: (map(.n) | max)})),
      trees: [$trees[0][] | . as $t
        | ([$uses[] | select(split($t.path)[1:] | any(test("^($|[^A-Za-z0-9._-])")))] | length) as $hits
        | select($hits > 0) | {piece: $t.piece, $hits}] }'

# The lead and every agent of this session, one JSON line each: {usage: {type, about, trees, ...what
# AGENT counted}} for all of them, {lead: {last, error}} for the lead, and {running: {...}} for each agent still at work. "null" if the
# session's files can't be found at all.
agents() {
  local sid=${CLAUDE_CODE_SESSION_ID:-} dir found='' meta log info written booted one running
  [[ $sid =~ ^[A-Za-z0-9-]+$ ]] || { echo null; return; }
  booted=$(awk '/^btime/{print $2}' /proc/stat 2>/dev/null)
  for dir in "$HOME"/.claude/projects/*/"$sid"; do
    [ -e "$dir.jsonl" ] || [ -d "$dir" ] || continue
    found=1
    # The lead works in every worktree: no piece is its own.
    if [ -e "$dir.jsonl" ]; then
      one=$(jq -cRn --argjson trees '[[]]' "$AGENT" "$dir.jsonl" 2>/dev/null) || one=''
      jq -c '{usage: ((.usage // {}) + {type: "lead"})}, {lead: {last: .step, error: .error}}' <<<"${one:-null}"
    fi
    for log in "$dir"/subagents/agent-*.jsonl; do
      [ -e "$log" ] || continue
      meta=${log%.jsonl}.meta.json
      written=$(stat -c %Y "$log") || written=0
      info=$(jq -ce 'select(type == "object" and (.agentType | type) == "string")' "$meta" 2>/dev/null) || info=''
      one=$(jq -cRn --slurpfile trees <(echo "$1") "$AGENT" "$log" 2>/dev/null) || one=''
      jq -c --argjson m "${info:-null}" '{usage: ((.usage // {}) + {type: ($m.agentType // "unknown"),
        about: ($m.description // "" | tostring), trees: (.trees // [])})}' <<<"${one:-null}"
      running=1
      # Untouched since the machine started: left over, its process is gone.
      [ "$written" -ge "${booted:-0}" ] || running=''
      # `finished`, unless the log went on afterwards (resumed).
      if [ -n "$info" ] && jq -e '.finished == true' >/dev/null <<<"$info" &&
        [ "$written" -le $(($(stat -c %Y "$meta") + 60)) ]; then
        running=''
      fi
      [ -n "$running" ] || continue
      if [ -n "$info" ] && [ -n "$one" ]; then
        jq -e .stopped >/dev/null <<<"$one" ||
          jq -c --argjson m "$info" '{running: (del(.usage) + {type: $m.agentType, about: ($m.description // "" | tostring)})}' <<<"$one"
        continue
      fi
      echo '{"running":{"type":"unknown"}}'
    done
  done
  [ -n "$found" ] || echo null
}

send() {
  local name=${1:-} me o r units pieces='[]' trees='[]' changed='{}' verdicts='[]' unit id sha branch ref
  local n commits common file kind out need at dir head main='' list ref_to held commit blob tree lead
  me="session_${CLAUDE_CODE_REMOTE_SESSION_ID#cse_}"
  o=$(owners) || die "can't read the asks and parts"
  r=$(prs) || die "can't read the pull requests"
  # Its part, else its ask.
  [ -n "$name" ] || name=$(jq -r --arg me "$me" '[.[] | select(.session == $me)] | sort_by(.part | not)
    | .[0].name // "" | split("#")[-1]' <<<"$o")
  [ -n "$name" ] || die "no ask or part names $me in its Session line"
  [[ $name =~ ^([0-9]+|test)$ ]] || die "usage: pulse.sh send [number | test]"
  units=$(jq -c --slurpfile r <(echo "$r") --arg me "$me" --arg name "$name" "$UNITS"'
    [.[].name | split("#")[-1] | tonumber] as $never
    | [.[] | select(.session == $me or (.name | split("#")[-1]) == $name) | .pieces[]] | units($r[0]; $never) | .[]' <<<"$o") ||
    die "can't read the pieces"
  # A new cloud session’s clone is shallow: without the history, origin/dev..branch lists dev’s own commits.
  [ "$(git -C "$root" rev-parse --is-shallow-repository)" != true ] ||
    git -C "$root" fetch -q --unshallow origin || echo "pulse: couldn't get the whole history; pieces may be wrong" >&2
  git -C "$root" fetch -q origin || echo "pulse: couldn't fetch; verdicts may be unknown" >&2
  common=$(git -C "$root" rev-parse --path-format=absolute --git-common-dir) || die "not a git checkout"

  while IFS= read -r unit; do
    [ -n "$unit" ] || continue
    read -r id sha branch < <(jq -r '"\(.id) \(.sha // "-") \(.branch)"' <<<"$unit")
    commits='' at=0
    for ref in "refs/remotes/origin/$branch" "refs/heads/$branch" "$sha"; do
      [ -n "$branch" ] && git -C "$root" cat-file -e "$ref^{commit}" 2>/dev/null || continue
      commits+=$(git -C "$root" rev-list "origin/$dev_branch..$ref" 2>/dev/null)$'\n'
    done
    # The last real change: the branch, or the copy of its unfinished work (backup-work.sh).
    for ref in "refs/remotes/origin/$branch" "refs/heads/$branch" "refs/remotes/origin/${branch_prefix}backup-${branch#"$branch_prefix"}"; do
      [ -n "$branch" ] && out=$(git -C "$root" log -1 --format=%ct "$ref" -- 2>/dev/null) || continue
      [ "${out:-0}" -le "$at" ] || at=$out
    done
    # No commit of its own yet: counted from when the branch was made, not from dev's last commit.
    if [ -n "$branch" ] && [ -z "${commits//$'\n'/}" ]; then
      out=$(git -C "$root" log -g --date=unix --format=%gd "refs/heads/$branch" -- 2>/dev/null | tail -n 1)
      out=${out##*@\{}
      out=${out%\}}
      [[ ! $out =~ ^[0-9]+$ ]] || [ "$out" -le "$at" ] || at=$out
    fi
    [ "$at" = 0 ] || changed=$(jq -c --arg id "$id" --argjson at "$at" '.[$id] = $at' <<<"$changed")

    [ "$sha" != - ] || sha=$(git -C "$root" rev-parse -q --verify "refs/remotes/origin/$branch^{commit}" 2>/dev/null)
    if [ -n "$branch" ] && [ -n "$sha" ]; then
      # The rule the merge uses, so "reviewed" and "played" mean the same here.
      need=null
      if out=$(cd "$root" && scripts/verdict-ok.sh "$sha" "origin/$dev_branch" 2>/dev/null); then need='"none"'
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
      [ -f "$common/waymark-verdicts/$ref.reviewer" ] || [ -f "$common/waymark-verdicts/$ref.tester" ] || continue
      n=$(made_for "$ref" "$common/waymark-session/pr-of") || continue
      [ -z "$n" ] || [ "$n" = "$id" ] || continue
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
    # Lists of commit ids outgrow an argument: jq reads them as files.
    trees=$(jq -c --argjson u "$unit" --rawfile commits <(echo "$commits") \
      '. + [$u + {commits: ($commits | split("\n") | map(select(. != "")))}]' <<<"$trees") || die "couldn't put the report together"
  done <<<"$units"

  # Each worktree but the main one, with its piece: by its branch, else by its commit.
  list=$(git -C "$root" worktree list --porcelain) || die "can't list the worktrees"
  out='[]'
  while read -r dir head branch; do
    [ -n "$main" ] || { main=$dir; continue; }
    out=$(jq -c --arg path "$dir" --arg head "$head" --arg branch "${branch#refs/heads/}" --slurpfile u <(echo "$trees") \
      '. + [{$path, piece: ([$u[0][] | select(.branch == $branch)][0].id
          // ([$u[0][] | select(.commits | index($head))] | min_by(.commits | length).id))}]' <<<"$out")
  done < <(awk '/^worktree /{d=$2} /^HEAD /{h=$2} /^branch /{b=$2} /^$/{print d, h, b; b=""}' <<<"$list"$'\n')

  # The count session-start.sh keeps: no file is none yet, no session id is unknown.
  local compacted=null sid=${CLAUDE_CODE_SESSION_ID:-}
  if [[ $sid =~ ^[A-Za-z0-9_-]+$ ]]; then
    compacted=$(cat "$common/waymark-session/compactions-$sid" 2>/dev/null)
    [[ $compacted =~ ^[1-9][0-9]{0,5}$ ]] || compacted=0
  fi

  out=$(agents "$out" | jq -cs --argjson compacted "$compacted" --slurpfile trees <(echo "$trees") --slurpfile changed <(echo "$changed") \
    --slurpfile pieces <(echo "$pieces") --slurpfile verdicts <(echo "$verdicts") '
    $trees[0] as $u | $changed[0] as $changed | $pieces[0] as $pieces | $verdicts[0] as $verdicts
    | def kind: if test("^[A-Za-z0-9_:-]{1,40}$") then . else "other" end;
      def piece: [(.about // "") | scan("#([0-9]+)")[0] | tonumber] as $said
        | [$said[] as $n | $u[] | select(.ids | index($n)) | .id][0]
          // [$said[] as $n | $u[] | select(.also | index($n)) | .id][0]
          // ([(.trees // [])[] | select(.piece)] | max_by(.hits).piece);
      any(.[]; . == null) as $lost
    | { v: 1, at: (now | floor), $pieces, $verdicts, $compacted,
      agents: (if $lost then null else [.[] | .running | values
        | piece as $piece
        | (if $piece then $changed["\($piece)"] else null end) as $at
        | { type: (.type | kind), $piece, start: (.start // null), last: (.last // null), changed: $at,
            tokens: (if $at then [(.written // [])[] | select(.t > $at) | .n] | add // 0 else null end) }] end),
      usage: (if $lost then null else [.[] | .usage | values
        | { type: (.type | kind), piece: piece, seconds, waiting, input, cache_read, cache_write, output }] end),
      lead: ([.[] | .lead? | values] | max_by(.last // 0) // {last: null, error: null}) }') ||
    die "couldn't put the report together"
  lead=$(jq -c .lead <<<"$out") && out=$(jq -c 'del(.lead)' <<<"$out") || die "couldn't put the report together"

  ref_to=refs/heads/${branch_prefix}pulse-$name
  held=$(git -C "$root" ls-remote origin "$ref_to") || die "can't reach GitHub"
  held=${held%%[[:space:]]*}
  blob=$(git -C "$root" hash-object -w --stdin <<<"$out") &&
    lead=$(git -C "$root" hash-object -w --stdin <<<"$lead") || die "can't write the file"
  # Vercel reads the settings of the commit it is given: without this it would try to build it.
  tree=$(git -C "$root" hash-object -w --stdin <<<'{"git":{"deploymentEnabled":false}}') &&
    tree=$(printf '100644 blob %s\tlead.json\n100644 blob %s\tpulse.json\n100644 blob %s\tvercel.json\n' "$lead" "$blob" "$tree" |
      git -C "$root" mktree) &&
    commit=$(git -C "$root" commit-tree "$tree" -m pulse) || die "can't write the commit"
  git -C "$root" push -q --force-with-lease="$ref_to:$held" origin "$commit:$ref_to" || die "can't push"
  echo "pulse: sent $(jq -r '.agents | if . == null then "unknown" else length end' <<<"$out") running agents to ${branch_prefix}pulse-$name"
}

# ---------------------------------------------------------------- report

# Only the shape `send` writes: the branch is public, so its file is anybody's text.
SHAPE='def int: type == "number" and . == floor and . >= 0 and . < 1e12;
  def maybe: . == null or int;
  def sha: type == "string" and test("^[0-9a-f]{40}$");
  def only($k): type == "object" and keys == ($k | sort);
  (del(.compacted, .usage) | only(["v","at","agents","pieces","verdicts"])) and (.compacted | maybe) and .v == 1 and (.at | int) and .at <= now + 300
  and (.usage | . == null or (type == "array" and all(.[];
        only(["type","piece","seconds","waiting","input","cache_read","cache_write","output"])
        and (.type | type == "string" and test("^[A-Za-z0-9_:-]{1,40}$"))
        and all(.piece, .seconds, .waiting, .input, .cache_read, .cache_write, .output; maybe))))
  and (.agents == null or (.agents | type == "array" and all(.[];
        only(["type","piece","start","last","changed","tokens"])
        and (.type | type == "string" and test("^[A-Za-z0-9_:-]{1,40}$"))
        and all(.piece, .start, .last, .changed, .tokens; maybe))))
  and (.pieces | type == "array" and all(.[]; only(["piece","sha","need"]) and (.piece | int) and (.sha | sha)
        and (.need | IN(null, "review", "play", "fix", "none"))))
  and (.verdicts | type == "array" and all(.[]; only(["sha","kind","pass","at","piece"]) and (.sha | sha)
        and (.kind | IN("reviewer", "tester")) and (.pass | type == "boolean") and (.at | int) and (.piece | int)))'

# lead.json, by the same rule.
LEAD='type == "object" and keys == ["error", "last"] and (.error | . == null or type == "boolean")
  and (.last | . == null or (type == "number" and . == floor and . >= 0 and . <= now + 300))'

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
  # "#1158 after #1164", "#1158 waits for …": the open numbers after that word, in the sentence
  # that names the piece first, with no other number between. What is in brackets is left out, the list
  # ends at a comma with no further number after it, and an ask or a part ($never) is not waited for.
  def held($ids; $never): [gsub("\\([^)]*\\)"; "")
    | capture("#(?:\($ids | map("\(.)") | join("|")))(?![0-9])(?<mid>[^#]*?)\\b(?i:after|waits for)\\b(?<rest>.*)")
    | select(.mid | test("\\b(not|no longer) *$"; "i") | not)
    | .rest | sub(",(?! *(?:and )?#[0-9]).*"; "") | scan("#([0-9]+)")[0] | tonumber
    | select(. as $n | $ids + $never | index($n) | not)];
  def agent($at): "  \(.type) on \(if .piece then "#\(.piece)" else "piece unknown" end): "
    + (if .start then "\($at - .start | mins) min" else "run time unknown" end) + ", "
    + (if .last then "last step \($at - .last | mins) min before the report" else "last step unknown" end) + ", "
    + (if .changed then "last change \($at - .changed | mins) min ago, \(.tokens // "unknown") tokens since"
       else "last change unknown" end);
  def short: if . == null then "unknown" elif . >= 999500 then "\(. / 100000 | round / 10)M"
    elif . >= 1000 then "\(. / 1000 | round)k" else "\(.)" end;
  def span: if . == null then "unknown" else "\(mins) min" end;
  def used: "  used: \(.type) on \(if .piece then "#\(.piece)" else "piece unknown" end): "
    + "time \(.seconds | span), waiting \(.waiting | span), input \(.input | short), "
    + "cache read \(.cache_read | short), cache write \(.cache_write | short), output \(.output | short)";
  def trouble($at): . as $a | (.type | IN("builder", "designer")) as $writes
    | (if .piece then "#\(.piece)" else "piece unknown" end) as $on
    | if $at - .last > 900 then ["silent", "silent for \($at - .last | mins) min"]
      elif $writes and .piece and .changed then
        ([$at - .start, $at - .changed] | min) as $idle
        | select($idle > 2700) | ["no real change", "\($idle | mins) min with no real change"]
      else select($at - .start > 5400) | ["running long", "running for \($at - .start | mins) min"] end
    | . as [$step, $text]
    # Which agent it is: nothing names one but when it began.
    | {kind: "STUCK", who: "\($a.type) on \($on) from \($a.start)", $step,
        line: "  STUCK: \($a.type) on \($on), \($text)"};
  def silent($step; $fact): {reason: "SILENT", facts: ["  \($fact)"], items: [{kind: "SILENT", who: "", $step}]};
  def item($kind; $step): {$kind, who: "", $step};

  . as $w | ($w.open | map({key: "\(.number)", value: .}) | from_entries) as $open
  | def isopen: $open["\(.)"] != null;
  # Of one piece: by the label, or by the sentences of Next that name it.
  def adams($u; $says): any($u.ids[]; $open["\(.)"].labels // [] | any(.name == $w.waiting))
    or any($says[]; test("waits? for Adam"; "i"));
  [$w.owners[].name | split("#")[-1] | tonumber] as $never
  | [$w.owners[] | . as $o | $w.pulse["\($o.name)"] as $p
    | { name, session: (.session | if test("^session_[A-Za-z0-9]+$") then . else null end), at: ($p.at // 0),
      compacted: $p.compacted,
      # For dashboard.sh: each agent by the same rules as the reason. An old report says nothing of now.
      agents: (if $p.agents == null then null else [$p.agents[] | {type, piece, start, last}
        + if .type == "unknown" or .start == null or .last == null then {state: "silent", why: "can’t be read"}
          elif now - $p.at > 1500 then {state: "silent", why: "old report"}
          else ([trouble($p.at)][0].step) as $t | {why: $t, state: (if $t == null then "working"
            elif $t | startswith("silent") then "silent" else "stuck" end)} end] end) } +
    # Nobody’s to open a chat for: parked, or every piece left is Adam’s (an ask in line is no owner).
    # None left is told: someone must close it.
    if .session == "" or .session == "none" then [$o.units[] | select(.pr or any(.ids[]; isopen))] as $left
      | {reason: "NOCHAT", facts: [], items: (if (.state | IN("waiting", "parked")) or ($left != []
          and all($left[]; adams(.; .ids as $ids | $o.body | says($ids)))) then [] else [item("NOCHAT"; "")] end)}
    elif $p == null then silent("no report"; "no report that can be read")
    elif now - $p.at > 1500 then silent("old report"; "its last report is \(now - $p.at | mins) min old")
    elif $p.agents == null then silent("no agents"; "its agents can’t be read")
    else
      $p.at as $at
      | [$p.agents[] | select(.type != "unknown" and .start != null and .last != null)] as $known
      | (($p.agents | length) - ($known | length)) as $unread
      | [$o.units[] | . as $u
          # An open issue of somebody else’s is not a piece of ours.
          | select(.pr or any(.ids[]; isopen))
          | select(.pr or all(.ids[] | $open["\(.)"] // empty; (.user.login | ascii_downcase) == $w.login))
          | [$known[] | select(.piece as $n | $u.ids | index($n))
              # A review or play of the newest commit is not work that should change the piece.
              | select((.type | IN("reviewer", "tester")) and .changed != null and .start >= .changed | not)] as $on
          | . + { manned: any($p.agents[]; .piece as $n | $u.ids + $u.also | index($n)),
              # Twenty minutes in: enough to have changed a file, which backup-work.sh would have copied.
              stale: any($on[]; $at - .start >= 1200 and .changed != null and $at - .changed > 3600),
              back: ([$p.verdicts[] | select((.pass | not) and (.piece as $n | $u.ids | index($n))) | .sha]
                | unique | length),
              # Its present head has passed: earlier rounds are over.
              # Its place in line, from 1: paused, so nobody is missing from it.
              place: ([$w.line | to_entries[] | select(.value.pr as $n | $u.ids | index($n))
                | {n: (.key + 1), since: .value.joined}][0]),
              passed: (($u.sha // $w.refs["refs/heads/" + $u.branch]) as $head | any($p.pieces[];
                .sha == $head and (.need | IN("none", "play")) and (.piece as $n | $u.ids | index($n)))) }] as $left
      | [$left[] | select(.manned | not) | . as $u
          | ([.ids[] | $open["\(.)"].body // empty | depends[]] | unique
              | map(select(isopen and (. as $n | $u.ids | index($n) | not)))) as $deps
          | ($o.body | says($u.ids)) as $says
          | ([$says[] | {s: ., on: (held($u.ids; $never) | map(select(isopen)) | unique)} | select(.on != [])][0]) as $held
          # Kept by a chat that has handed over (run-asks).
          | ([$says[] | select(test("on the old machine \\("; "i"))][0]) as $kept
          | ($w.refs["refs/heads/" + .branch] // null) as $tip
          | ([$p.pieces[] | select(.sha == ($u.sha // $tip) and (.piece as $n | $u.ids | index($n)))][0].need) as $need
          | (if .pr then $w.checks[$u.sha // ""] // {} else {} end) as $c
          | (if .place then ["PAUSED", "\(.place.n | nth) in line, since \(.place.since | clock)"]
             elif $c.state == "unread" then ["UNKNOWN", "can’t be read, nobody on it"]
             elif $deps != [] then ["WAITING", "waits for \($deps | map("#\(.)") | join(", "))"]
             elif adams($u; $says) then ["WAITING", "waits for Adam"]
             elif $c.dirty then ["FORGOT", "conflicts with \($w.devBranch), nobody on it"]
             elif $need == "fix" then ["FORGOT", "sent back, no builder"]
             elif $c.state == "red" then ["FORGOT", "checks red, nobody on it"]
             elif $held then ["WAITING", "waits for \($held.on | map("#\(.)") | join(", "))"]
             elif $kept then ["WAITING", "on the old machine"]
             elif $c.state == "wait" then ["WAITING", "checks still running"]
             # A draft is as checked as it gets with `draft checks`: it is reviewed and played so (#1723).
             elif .pr and $c.state != "green" and ((.draft and $c.state == "draft") | not)
               then ["FORGOT", "checks unknown, nobody on it"]
             elif (.pr | not) and $tip == null then
               ["FORGOT", if $w.refs["refs/heads/\($w.prefix)backup-\(.branch | ltrimstr($w.prefix))"]
                  then "started, not pushed, nobody on it" else "not started" end]
             elif $need == "review" then ["FORGOT", "not reviewed"]
             elif $need == "play" then ["FORGOT", "reviewed, not played"]
             elif .draft and $need == "none" then ["FORGOT", "passed, not marked ready"]
             elif .draft and $need == null then ["FORGOT", "draft, no builder"]
             elif .pr and $need == "none" and ($w.dev | startswith("red")) and (.repair | not)
               then ["WAITING", "waits for \($w.devBranch) to be green"]
             elif $need == "none" then ["FORGOT", "passed and green, not merged"]
             else ["FORGOT", "review state unknown, nobody on it"] end) as [$kind, $step]
          | {id: $u.id, $kind, $step, says: (if $kind == "FORGOT" then $says[0:2]
              elif $held and $deps == [] and ($step | startswith("waits for #")) then [$held.s]
              elif $step == "on the old machine" then [$kept] else [] end)}] as $idle
      | ([$known[] | trouble($at)] + [$left[] | select(.back >= 3 and (.passed or .place != null | not))
          | {kind: "STUCK", who: "#\(.id)", step: "sent back \(.back) times",
              line: "  STUCK: #\(.id) was sent back \(.back) times"}]
        + [$left[] | select(.stale and .place == null) | {kind: "STUCK", who: "#\(.id)", step: "no change for an hour",
              line: "  STUCK: #\(.id) has an agent and no real change for over 60 min"}]) as $busy
      | ($p.agents | length) as $running
      # A lead that waits to be woken is quiet: only with nobody and nothing to wake it has it stopped.
      | (if $p.lead.last == null then null else $at - $p.lead.last end) as $quiet
      # 40 minutes, not 60: watch can take 18 more to tell (two sends about 6 apart, then a look).
      # "" without a line has no `.until`: null, or the chat would drop out of the report.
      | (($o.rests | rest(now) | .until?) // null) as $rest
      | ($quiet != null and $quiet > 2400 and $running == 0 and $left != [] and ($rest == null)) as $asleep
      # While anyone stands in GitHub’s line a chat starts nothing new (run-asks): that is no sign it stopped.
      | [$idle[] | select($w.line == [] or .step != "not started")] as $due
      | ($busy + if $p.lead.error == true then [{kind: "STUCK", who: "lead", step: "ended in an API error",
              line: "  STUCK: the lead ended in an API error"}]
          elif $asleep and (any($due[]; .kind == "FORGOT")
              or ($due != [] and (any($due[]; .kind | IN("WAITING", "PAUSED")) | not)))
            then [{kind: "STUCK", who: "lead", step: "no step for over 40 minutes",
              line: "  STUCK: the lead has taken no step for \($quiet | mins) min, and nothing explains it"}]
          else [] end) as $stuck
      | (if $stuck != [] then "STUCK"
         elif $unread > 0 then "SILENT"
         elif $running >= 4 then "WORKING"
         elif $o.units == [] then (if $running > 0 then "UNKNOWN" else "FINISHED" end)
         elif $left == [] then "FINISHED"
         elif any($idle[]; .kind == "FORGOT") then "FORGOT"
         elif any($idle[]; .kind == "UNKNOWN") then "UNKNOWN"
         elif $idle == [] then "WORKING"
         else "WAITING" end) as $reason
      | { $reason, facts: (["  \($known | length) of 4 agents work"
            + (if $unread > 0 then ", \($unread) more can’t be read: unknown" else "" end)]
          + [$known[] | agent($at)]
          + ["  lead: " + (if $quiet == null then "last step unknown" else "last step \($quiet | mins) min before the report" end)
              + ({"true": ", ended in an API error", "false": ", no API error"}["\($p.lead.error)"] // ", API error unknown")]
          + [$stuck[].line]
          + (if $rest then ["  resting until \($rest)"] else [] end)
          # Waiting explains a quiet lead or hides a stopped one: only a look can tell. No item: watch sleeps on.
          + (if $asleep and any($stuck[]; .who == "lead") == false and any($idle[]; .kind == "WAITING")
             then ["  lead quiet for \($quiet | mins) min while its pieces wait: look at the chat"] else [] end)
          + (if $o.units == [] then ["  its Pieces line is empty"]
             elif $left == [] then ["  no listed piece is left"]
             elif $reason == "WORKING" and $running < 4 then ["  free places, all its pieces manned"]
             else [] end)
          + [$idle[] | "  \(.kind) #\(.id): \(.step)", (.says[] | "    Next says: \(.)")]),
          # What `watch` compares: each thing behind the reason, and a forgotten piece under STUCK too.
          items: (if $reason == "FINISHED" then [item("FINISHED"; "")]
            elif $o.units == [] and $reason == "UNKNOWN" then [item("UNKNOWN"; "no Pieces line")]
            else (if $unread > 0 then [item("SILENT"; "some agents unreadable")] else [] end)
              + [$stuck[] | del(.line)]
              + (if $running >= 4 then []
                 elif $reason == "WORKING" then [item("WORKING"; "free places, all its pieces manned")]
                 else [$idle[] | select(.kind != "PAUSED" and (.kind != "WAITING" or $reason == "WAITING"))
                   | {kind, who: "#\(.id)", step}] end) end) }
    end
    | if .reason != "NOCHAT" and $p != null and now - $p.at <= 1500 and $p.compacted != null then
        ($p.compacted > 2) as $over
        | .facts = ["  compacted \($p.compacted) times" + (if $over then ": OVER, hand over now" else "" end)] + .facts
        | .items += (if $over then [item("OVER"; "hand over now")] else [] end)
      else . end
    # Last, and no part of the reason: a file from before this has no `usage`, and says nothing.
    | if .reason != "NOCHAT" and $p != null and ($p | has("usage")) then
        .used = (if $p.usage == null then ["  used: unknown"] else [$p.usage[] | used] end)
      else . end]'

# What one checkpoint run says, by the rules of checkpoint_red() in merge-when-green.sh: "green",
# "red", or nothing when it is no result. Change the two together. $1 id, $2 conclusion, $3 try.
result_of() {
  local jobs job failed
  if [ "$2" = null ]; then
    # Still going: a first try says nothing yet, a re-run counts as red.
    [ "$3" = 1 ] || echo red
    return 0
  fi
  # The run's own conclusion can be `cancelled` over a failed job.
  jobs=$(get "actions/runs/$1/jobs?filter=all&per_page=100" '.jobs | type == "array"') || return 1
  jobs=$(jq -r --arg job "$checkpoint_job" '([.jobs[] | select(.name == $job)] | max_by(.run_attempt) | .conclusion // "none")
    + ":" + (any(.jobs[]; .conclusion == "failure" or .conclusion == "timed_out") | tostring)' <<<"$jobs") ||
    return 1
  IFS=: read -r job failed <<<"$jobs"
  case $job/$2/$failed in
    success/*) echo green ;;
    failure/*) echo red ;;
    # Cancelled with nothing failed, or a run that wasn't due (checkpoint-due.sh).
    */cancelled/false | */skipped/false | skipped/success/false) ;;
    *) echo red ;;
  esac
}
# The newest checkpoint with a result, but run $1: "green|red <id> <commit> <when it began>", or
# "unknown" when none on the page has one.
checkpoint_last() {
  local url runs list err run id conclusion attempt commit began result
  url="actions/workflows/$checkpoint_file/runs?branch=$dev_branch&per_page=100"
  if ! runs=$(get "$url" '.workflow_runs | type == "array"'); then
    # A project without the workflow has no such address.
    err=$(api "repos/$repo/$url" 2>&1 >/dev/null)
    [[ $err == *'HTTP 404'* ]] || return 1
    echo unknown
    return
  fi
  list=$(jq -r '.workflow_runs[] | "\(.id):\(.conclusion):\(.run_attempt):\(.head_sha):\(
    (.run_started_at // .created_at) as $t | try ($t | fromdateiso8601) catch 0)"' <<<"$runs") || return 1
  for run in $list; do
    IFS=: read -r id conclusion attempt commit began <<<"$run"
    [ "$id" != "${1-}" ] || continue
    result=$(result_of "$id" "$conclusion" "$attempt") || return 1
    [ -z "$result" ] || { echo "$result $id $commit $began" && return; }
  done
  echo unknown
}
# The development branch: "green", "red <id>", or "unknown".
checkpoint() {
  local last state id
  last=$(checkpoint_last) || return 1
  read -r state id _ <<<"$last"
  case $state in
    red) echo "red $id" ;;
    *) echo "$state" ;;
  esac
}

# {dev, chats: [{name, session, reason, facts, items}]}
look() {
  local o r open refs='[]' dev name sha n json file pulse='{}' checks='{}' dirty state line=''
  o=$(owners) || die "can't read the asks and parts"
  r=$(prs) || die "can't read the pull requests"
  open=$(pages "issues?state=open&") || die "can't read the issues"
  json=$(get "git/matching-refs/heads/${branch_prefix%/}" 'type == "array"') || die "can't read the branches"
  refs=$(jq -c 'map({key: .ref, value: .object.sha}) | from_entries' <<<"$json") || die "can't read the branches"
  dev=$(checkpoint) || die "can't read $dev_branch's checkpoint"
  o=$( { echo "$o"; echo "$open"; } | jq -cs --slurpfile r <(echo "$r") "$UNITS"'
    .[1] as $open | [.[0][].name | split("#")[-1] | tonumber] as $never
    | [.[0][] | . as $o | . + {units: (.pieces | units($r[0]; $never)),
      body: ([$open[] | select("\(.number)" == ($o.name | split("#")[-1])) | .body][0] // "")}]') ||
    die "can't read the pieces"

  while read -r n name; do
    file=''
    if json=$(get "contents/pulse.json?ref=${branch_prefix}pulse-$n" '.content | type == "string"' 2>/dev/null); then
      # Exactly one value: more would break the reading of every chat's file.
      file=$(jq -r .content <<<"$json" | base64 -d 2>/dev/null | head -c 100000 |
        jq -cse "select(length == 1) | .[0] | select($SHAPE)" 2>/dev/null) || file=''
    fi
    # None from a chat whose scripts are older: its lead is unknown.
    if [ -n "$file" ] && json=$(get "contents/lead.json?ref=${branch_prefix}pulse-$n" '.content | type == "string"' 2>/dev/null) &&
      json=$(jq -r .content <<<"$json" | base64 -d 2>/dev/null | head -c 1000 |
        jq -cse "select(length == 1) | .[0] | select($LEAD)" 2>/dev/null); then
      file=$(jq -c --argjson lead "$json" '. + {$lead}' <<<"$file") || die "can't read $name’s lead"
    fi
    [ -z "$file" ] || pulse=$(printf '%s\n' "$pulse" "$file" | jq -cs --arg name "$name" '.[0] + {($name): .[1]}')
  done < <(jq -r '.[] | select(.session != "" and .session != "none") | "\(.name | split("#")[-1]) \(.name)"' <<<"$o")

  # Who stands in line for GitHub's places. No file, or one that can't be read: nobody.
  if json=$(get "contents/places.json?ref=${branch_prefix}places" '.content | type == "string"' 2>/dev/null); then
    line=$(jq -r .content <<<"$json" | base64 -d 2>/dev/null |
      jq -c "$PLACES select(shape) | in_line(now)" 2>/dev/null) || line=''
  fi

  # Checks and conflicts, only of the pull requests nobody is on.
  while read -r n sha; do
    if json=$(get "pulls/$n" '.mergeable_state') && dirty=$(jq '.mergeable_state == "dirty"' <<<"$json") &&
      json=$(get "commits/$sha/check-runs?per_page=100" '.check_runs | type == "array"'); then
      state=$(jq -r 'if .total_count > (.check_runs | length) then "unknown"
        elif .total_count == 0 or any(.check_runs[]; .status != "completed") then "wait"
        elif any(.check_runs[]; if .name == "all checks" then .conclusion != "success"
          else .conclusion | IN("success", "skipped", "neutral") | not end) then "red"
        elif any(.check_runs[]; .name == "all checks") then "green"
        elif any(.check_runs[]; .name | startswith("draft checks")) then "draft" else "unknown" end' <<<"$json")
    else
      dirty=false state=unread
    fi
    checks=$(jq -c --arg sha "$sha" --argjson dirty "$dirty" --arg state "$state" \
      '.[$sha] = {$dirty, $state}' <<<"$checks")
  done < <(jq -r --slurpfile pulse <(echo "$pulse") '[.[] | ([$pulse[0][.name].agents[]?.piece]) as $on | .units[]
      | select(.pr and all((.ids + .also)[]; . as $n | $on | index($n) | not)) | "\(.id) \(.sha)"] | unique | .[]' <<<"$o")

  # Through stdin: these grow past what an argument holds.
  printf '%s\n' "$o" "$open" "$pulse" "$checks" "$refs" "${line:-[]}" | jq -cs --arg login "$owner" --arg dev "$dev" --arg devBranch "$dev_branch" \
    --arg prefix "$branch_prefix" --arg waiting "$ask_label:waiting" \
    "$PLACES $REST {owners: .[0], open: .[1], pulse: .[2], checks: .[3], refs: .[4], line: .[5], \$login, \$dev, \$devBranch, \$prefix, \$waiting}
      | {dev: \$dev, chats: ($WHY)}" ||
    die "couldn't work out the reasons"
}

# $2: `.used` for the usage lines too (`report`).
show() {
  jq -r --arg branch "$dev_branch" '"\($branch) checkpoint: \(.dev)", (.chats[]
    | "\n\(.name): \(if .reason == "NOCHAT" then "no chat has it" else .reason end)"
      + (if .session then " (\(.session))" else "" end), .facts[], ('"${2:-empty}"')[]?)' <<<"$1"
}

# memory: {"<chat> <reason> <piece or agent>: <step>": {since, at, n}}: what is there, since when, and
# whether a watch has ended on it.
watch() {
  local common memory seen now before='{}' told news next failed=0
  common=$(git -C "$root" rev-parse --path-format=absolute --git-common-dir) || die "not a git checkout"
  memory=$common/waymark-session/pulse
  mkdir -p "${memory%/*}" || die "can't write $memory"
  while :; do
    if seen=$(look 2>"$memory.err"); then
      failed=0
      # Each thing with the time of the chat's report it was seen in.
      now=$(jq -c --arg branch "$dev_branch" '([.chats[] | .name as $chat | .at as $at | .items[]
          | {key: ("\($chat) \(.kind)" + (if .who == "" then "" else " \(.who)" end)
              + (if .step == "" then "" else ": \(.step)" end)), value: $at}]
        + [select(.dev | startswith("red")) | {key: "\($branch) \(.dev)", value: 0}]) | from_entries' <<<"$seen")
      told=$(jq -ce 'select(type == "object")' "$memory" 2>/dev/null) || told='{}'
      # What has gone is forgotten, and new if it comes back. A send-back happened: it isn't retold.
      told=$(jq -c --argjson now "$now" 'with_entries(select($now[.key] != null or (.key | test(": sent back "))))
        | reduce ($now | keys[]) as $k (.; .[$k] //= {since: (now | floor), n: 0})' <<<"$told")
      # On two looks, the second from a newer report (dev, SILENT and NOCHAT: any). Free places and waiting: after an hour.
      # STUCK, SILENT, FORGOT, OVER, NOCHAT and a red dev are told again each hour they last.
      news=$(jq -nc --arg red "$dev_branch red" --argjson now "$now" --argjson before "$before" --argjson told "$told" '
        [$now | to_entries[] | .key as $k | .value as $at | $told[$k] as $t
          | select(($k | startswith($red)) or ($before[$k] != null
              and (($k | test(" (SILENT|NOCHAT)\\b")) or $at > $before[$k])))
          | if $t.n == 0 then
              select(($k | test(" (WORKING|WAITING)\\b") | not) or now - $t.since >= 3600) | {$k, word: "NEW", n: 1}
            elif $t.n >= 1 and now - $t.at >= 3600 and (($k | test(" (STUCK|SILENT|FORGOT|OVER|NOCHAT)\\b")) or ($k | startswith($red)))
              and ($k | test(": sent back ") | not) then {$k, word: "STILL", n: 2}
            else empty end]')
      next=$(jq -c --argjson news "$news" 'reduce $news[] as $x (.; .[$x.k] += {at: (now | floor), n: $x.n})' <<<"$told") &&
        echo "$next" >"$memory" || die "can't write $memory"
      if [ "$news" != '[]' ]; then
        jq -r '.[] | "\(.word): \(.k)"' <<<"$news"
        show "$seen"
        return 0
      fi
      # Kept from the first look that saw it, so that a later report counts.
      before=$(jq -nc --argjson now "$now" --argjson before "$before" '$now | with_entries(.value = ($before[.key] // .value))')
    else
      failed=$((failed + 1))
      if [ "$failed" -ge 3 ]; then
        echo "NEW: can't look"
        cat "$memory.err"
        return 2
      fi
      echo "pulse: this look failed; trying again at the next" >&2
    fi
    sleep "${PULSE_EVERY:-300}"
  done
}

# Sourced (scripts/dashboard.sh): the functions above only.
[ "${BASH_SOURCE[0]}" = "$0" ] || return 0

case ${1:-} in
send) send "${2:-}" ;;
report)
  seen=$(look) || exit 2
  show "$seen" .used
  ;;
watch) watch || exit ;;
*) die "usage: pulse.sh send [name] | report | watch" ;;
esac
