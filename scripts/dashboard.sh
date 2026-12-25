#!/usr/bin/env bash
# The facts of a project’s work, chats and releases as one JSON object, for its owner’s private page.
# Read-only: GET requests only, through asks.sh, parts.sh and pulse.sh beside this script.
# The project is the current directory’s (or --project), its GitHub repository the one `origin`
# names. .claude/dashboard.json there, optional, every key a string: repository ("owner/name"),
# owner (the login whose asks count), devBranch (dev), liveBranch (main), timeZone (UTC), liveUrl,
# testUrl. The sibling scripts still read `dev` for open pull requests and the checkpoint; `limits`
# says so for another devBranch.
# Every time is UTC; `day` is the day in the time zone. A source that couldn't be read says so in
# `sources` and its field is null, never an empty list; one with nothing to read says `empty`.
# GitHub's text is only ever data to jq.
# `history` is what has been seen: give the last output as --history and it keeps merged pull
# requests, chats and agents that GitHub no longer shows, each once, with the dates first given.
# --private <file>: a JSON object kept outside the repo, carried into `usage` as it is.
# The output is private: -o refuses a path in a git worktree that git doesn't ignore.
#
# Usage: dashboard.sh [--project <dir>] [-o <file>] [--private <file>] [--history <file>] [--tz <zone>]
# Exit 0 written, 2 nothing could be read or written.
source "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/pulse.sh" || exit 2
die() { echo "dashboard: $*" >&2; exit 2; }
usage='usage: dashboard.sh [--project <dir>] [-o <file>] [--private <file>] [--history <file>] [--tz <zone>]'
days=14 # merged pull requests read from GitHub; older ones live on in --history

out='' private='' history='' zone='' project=.
while [ $# -gt 0 ]; do
  [ $# -ge 2 ] && [ -n "$2" ] || die "$usage"
  case $1 in
  -o) out=$2 ;;
  --private) private=$2 ;;
  --history) history=$2 ;;
  --tz) zone=$2 ;;
  --project) project=$2 ;;
  *) die "$usage" ;;
  esac
  shift 2
done
project=$(git -C "$project" rev-parse --show-toplevel 2>/dev/null) || die "not a git checkout: $project"
config=$project/.claude/dashboard.json
settings='{}'
if [ -e "$config" ]; then
  settings=$(jq -ces 'if length != 1 or (.[0] | type) != "object" then error("it must be one JSON object") else .[0] end
    | {repository: "^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$", owner: "^[A-Za-z0-9-]+$", devBranch: "^[A-Za-z0-9._/-]+$",
       liveBranch: "^[A-Za-z0-9._/-]+$", timeZone: "^[A-Za-z0-9_+/-]+$", liveUrl: "^https://", testUrl: "^https://"} as $keys
    | . as $all
    | [to_entries[] as $e
    | if $keys[$e.key] == null then error("unknown key \($e.key)")
      elif ($e.value | type) != "string" then error("\($e.key) must be a string")
      elif $e.value | test($keys[$e.key]) | not then error("\($e.key) has a value it can’t have")
      else empty end] | $all' "$config" 2>&1) || die "$config: ${settings##*: }"
fi
setting() { jq -r --arg key "$1" '.[$key] // empty' <<<"$settings"; }
# The sibling scripts read these two.
repo=$(setting repository)
if [ -z "$repo" ]; then
  origin=$(git -C "$project" remote get-url origin 2>/dev/null) || die "no origin remote: set repository in $config"
  [[ ${origin%/} =~ [/:]([A-Za-z0-9-]+)/([A-Za-z0-9._-]+)$ ]] || die "can't read a repository from origin: set repository in $config"
  repo=${BASH_REMATCH[1]}/${BASH_REMATCH[2]%.git}
fi
owner=$(setting owner)
owner=${owner:-${repo%/*}}
owner=${owner,,}
dev_branch=$(setting devBranch)
dev_branch=${dev_branch:-dev}
live_branch=$(setting liveBranch)
live_branch=${live_branch:-main}
[ -n "$zone" ] || zone=$(setting timeZone)
zone=${zone:-UTC}
url=https://github.com/$repo
# An unknown zone would silently count as UTC.
[[ $zone != *..* ]] && [ -f "/usr/share/zoneinfo/$zone" ] || die "no such time zone: $zone"
if [ -n "$out" ]; then
  out=$(readlink -m -- "$out") || die "can't resolve the output path"
  [ ! -d "$out" ] && [ -d "${out%/*}/" ] || die "not a file in an existing directory: $out"
  if [ "$(git -C "${out%/*}/" rev-parse --is-inside-work-tree 2>/dev/null)" = true ]; then
    git -C "${out%/*}/" check-ignore -q -- "$out" ||
      die "$out is in a git worktree and not ignored: this output is private and the repo is public"
  fi
fi
# Read before anything else: a history that can't be read must not be written over.
old='{}'
if [ -n "$history" ] && [ -e "$history" ]; then
  old=$(jq -ce 'select(type == "object") | .history
    | select(type == "object" and all(.done, .chats, .agents; type == "array"))' "$history") ||
    die "can't read the history in $history"
fi

tmp=$(mktemp -d) || die "no temporary directory"
trap 'rm -rf "${tmp:?}"' EXIT
stamp() { date -u +%Y-%m-%dT%H:%M:%SZ; }

# ---------------------------------------------------------------- the sources, one JSON value each

# Nothing to read is not a failure: it says why it is empty.
empty() { echo "$2" >"$tmp/$1.empty"; }

read_asks() {
  local all
  all=$(asks) || return 1
  [ "$all" != '[]' ] || empty asks "no open asks"
  jq -c 'map(del(.body))' <<<"$all"
}

read_work() {
  local o r open closed since
  since=$(date -u -d "$days days ago" +%Y-%m-%dT%H:%M:%SZ)
  o=$(owners) || return 1
  r=$(prs) || return 1
  open=$(pages "issues?state=open&") || return 1
  # For the titles of the pieces already done.
  closed=$(pages "issues?state=closed&since=$since&") || return 1
  printf '%s\n' "$o" "$r" "$open" "$closed" | jq -cs '{owners: .[0], prs: .[1], open: .[2], closed: .[3]}'
}

read_chats() {
  local branches
  # Without one pulse, every chat would read as silent.
  branches=$(get "git/matching-refs/heads/claude/pulse-" 'type == "array"') || return 1
  if [ "$branches" = '[]' ]; then
    empty chats "no pulses"
    echo '[]'
    return
  fi
  look | jq -c .chats
}

read_done() {
  local page=1 json all='' since
  since=$(date -u -d "$days days ago" +%Y-%m-%dT%H:%M:%SZ)
  while :; do
    json=$(get "pulls?state=closed&base=$dev_branch&sort=updated&direction=desc&per_page=100&page=$page" 'type == "array"') ||
      return 1
    all+=$(jq -c --arg since "$since" '[.[] | select(.merged_at != null and .merged_at >= $since)
      | {number, title, merged_at}]' <<<"$json")$'\n' || return 1
    # Newest update first, and a merge is an update: past the date there is nothing more.
    jq -e --arg since "$since" 'length < 100 or .[-1].updated_at < $since' >/dev/null <<<"$json" && break
    page=$((page + 1))
  done
  jq -cs 'add | unique_by(.number) | sort_by(.merged_at) | reverse' <<<"$all"
}

# The newest release that is neither a draft nor a trial one; null when there is none.
# Not releases/latest, which answers "none" and "failed" alike.
release() {
  local json
  json=$(get "releases?per_page=30" 'type == "array"') || return 1
  jq -c '[.[] | select((.draft or .prerelease) | not)] | sort_by(.published_at) | last
    | if . == null then null
      elif (.tag_name | test("^[A-Za-z0-9._-]+$")) and .published_at then . else error("an odd release") end' <<<"$json"
}
read_live() {
  local one
  one=$(release) || return 1
  [ "$one" != null ] || empty live "no releases"
  jq -c 'if . then {tag: .tag_name, at: .published_at} else null end' <<<"$one"
}

# What is on dev and not live. A release has its own merge commit, and can be made from a branch
# that dev took as a squashed one, so commits are not compared: the newest commit on dev with the
# very files of the release is where the release was. With none (main has a change of its own),
# GitHub's comparison by commits, marked `exact: false`.
read_ahead() {
  local tag tree json page all='' found
  json=$(release) || return 1
  if [ "$json" = null ]; then
    empty ahead "no releases"
    echo null
    return
  fi
  tag=$(jq -r .tag_name <<<"$json")
  tree=$(get "commits/$tag" '.commit.tree.sha' | jq -r .commit.tree.sha) && [ -n "$tree" ] || return 1
  for page in 1 2 3 4 5; do
    json=$(get "commits?sha=$dev_branch&per_page=100&page=$page" 'type == "array"') || return 1
    all+=$json$'\n'
    found=$(jq -cs --arg tree "$tree" --arg tag "$tag" 'add | (map(.commit.tree.sha) | index($tree)) as $i
      | select($i != null) | {since: $tag, exact: true, count: $i, commits: .[0:$i]}' <<<"$all") || return 1
    [ -z "$found" ] || break
    [ "$(jq length <<<"$json")" -eq 100 ] || break
  done
  if [ -z "$found" ]; then
    json=$(get "compare/$tag...$dev_branch" '.commits | type == "array"') || return 1
    found=$(jq -c --arg tag "$tag" '{since: $tag, exact: false, count: .total_commits, commits: (.commits | reverse)}' \
      <<<"$json") || return 1
  fi
  jq -c '.commits |= map((.commit.message | split("\n")[0]) as $title
    | {sha, $title, at: .commit.committer.date,
       pull: ([$title | capture("\\(#(?<n>[0-9]+)\\)$").n | tonumber][0])})' <<<"$found"
}

# checkpoint() says green or red; since: the oldest run of that result with no other one between.
# shortcut: by each run’s own conclusion within the last 100, so a longer streak reads as shorter.
read_dev() {
  local state runs
  if [ "$dev_branch" != dev ]; then
    empty dev "the checkpoint is only read on dev"
    echo null
    return
  fi
  state=$(checkpoint) || return 1
  # Asked for only with a result: a project without the workflow has no such address.
  runs='{"workflow_runs": []}'
  if [ "$state" = unknown ]; then
    empty dev "no checkpoint result"
  else
    runs=$(get "actions/workflows/checkpoint.yml/runs?branch=dev&event=push&per_page=100" '.workflow_runs | type == "array"') ||
      return 1
  fi
  jq -c --arg state "$state" '($state | split(" ")) as [$word, $id]
    | (if $word == "green" then "success" else "failure" end) as $same
    | .workflow_runs as $all
    | (if $id then ($all | map(.id | tostring) | index($id)) else 0 end) as $from
    | { state: $word, run: (if $id then ($id | tonumber) else null end),
        since: (if $word == "unknown" or $from == null then null else
          (reduce ($all[$from:][] | select(.conclusion == "success" or .conclusion == "failure")) as $r
            ({since: null, over: false}; if .over then . elif $r.conclusion == $same then .since = $r.updated_at
             else .over = true end) | .since) // $all[$from].updated_at end) }' <<<"$runs"
}

names=(asks work chats done live ahead dev)
for name in "${names[@]}"; do
  {
    if "read_$name" >"$tmp/$name.json" 2>"$tmp/$name.err" && [ -s "$tmp/$name.json" ]; then : >"$tmp/$name.ok"; fi
    stamp >"$tmp/$name.at"
  } &
done
wait

sources='{}' read=0
for name in "${names[@]}"; do
  if [ -e "$tmp/$name.ok" ]; then
    ok=true why='' read=1
    [ ! -e "$tmp/$name.empty" ] || why=$(cat "$tmp/$name.empty")
  else
    ok=false why=$(tail -n 1 "$tmp/$name.err")
    why=${why:-no answer}
    echo "dashboard: $name not read: $why" >&2
    echo null >"$tmp/$name.json"
  fi
  sources=$(jq -c --arg n "$name" --arg at "$(cat "$tmp/$name.at")" --argjson ok "$ok" --arg why "$why" \
    '.[$n] = ({$at, $ok} + if $ok | not then {$why} elif $why != "" then {empty: $why} else {} end)' <<<"$sources") || die "can't list the sources"
done
[ "$read" = 1 ] || die "nothing could be read"

echo null >"$tmp/usage.json"
if [ -n "$private" ]; then
  if jq -ce 'select(type == "object")' "$private" >"$tmp/private" 2>/dev/null; then
    cp "$tmp/private" "$tmp/usage.json"
    sources=$(jq -c --arg at "$(stamp)" '.usage = {$at, ok: true}' <<<"$sources")
  else
    echo "dashboard: usage not read" >&2
    sources=$(jq -c --arg at "$(stamp)" '.usage = {$at, ok: false, why: "not a JSON object that can be read"}' <<<"$sources")
  fi
fi

# ---------------------------------------------------------------- put together

about=$(jq -nc --argjson s "$settings" --arg repository "$repo" --arg dev "$dev_branch" --arg live "$live_branch" \
  '{$repository, devBranch: $dev, liveBranch: $live, liveUrl: $s.liveUrl, testUrl: $s.testUrl}') || die "can't describe the project"
limits='[]'
[ "$dev_branch" = dev ] || limits='["open pull requests and the pieces’ states are read for dev, not the configured branch"]'

TZ=$zone jq -n --arg at "$(stamp)" --arg zone "$zone" --arg url "$url" --arg login "$owner" \
  --argjson project "$about" --argjson limits "$limits" \
  --argjson sources "$sources" --argjson old "$old" \
  --slurpfile asks "$tmp/asks.json" --slurpfile work "$tmp/work.json" --slurpfile chats "$tmp/chats.json" \
  --slurpfile done "$tmp/done.json" --slurpfile live "$tmp/live.json" --slurpfile ahead "$tmp/ahead.json" \
  --slurpfile dev "$tmp/dev.json" --slurpfile usage "$tmp/usage.json" "$UNITS"'
  def link($n): "\($url)/issues/\($n)";
  def utc: if . == null then null else todateiso8601 end;
  def day: fromdateiso8601 | strflocaltime("%Y-%m-%d");
  def number: split("#")[-1] | tonumber;
  def kind: if startswith("part ") then "part" else "ask" end;

  $asks[0] as $a | $work[0] as $w
  | (if $done[0] == null then null
     else [$done[0][] | {number, title, url: "\($url)/pull/\(.number)", merged_at, day: (.merged_at | day)}] end) as $merged
  | (if $chats[0] == null then null else [$chats[0][] | select(.reason != "NOCHAT")
      | { number: (.name | number), kind: (.name | kind), session, reason,
          # A listed piece with nobody on it is no fault: the chat is working or idle.
          state: (if .reason == "FORGOT" then (if any(.agents[]?; .state == "working") then "working" else "idle" end)
                  else .reason | ascii_downcase end),
          report_at: (if .at == 0 then null else .at | utc end),
          report_age_minutes: (if .at == 0 then null else (now - .at) / 60 | floor end),
          compacted,
          agents: (if .agents == null then null
                   else [.agents[] | .start |= utc | .last |= utc] end) }] end) as $c
  | { v: 1, $at, $zone, $project, $limits, $sources,
      waiting: (if $a == null then null else [$a[] | select(.state == "waiting")
        | {number, title, url: link(.number), question: (if .waits == "" then null else .waits end)}] end),
      line: (if $a == null then null else [$a | sort_by((.first | not), .number)[]
        | {number, title, url: link(.number), state, first, next, session}] end),
      working: (if $w == null then null else
        ($w.open | map({key: "\(.number)", value: .}) | from_entries) as $open
        | ($w.closed | map({key: "\(.number)", value: .}) | from_entries) as $closed
        | [$w.owners[].name | number] as $never
        | [$w.owners[] | (.name | number) as $n
          | { number: $n, kind: (.name | kind), title: $open["\($n)"].title, url: link($n), next, session,
              pieces: [.pieces | units($w.prs; $never)[] | . as $u
                | ([$u.ids[] | $open["\(.)"] // empty]) as $issues
                | ([$u.ids[] | $closed["\(.)"] // empty | select((.user.login | ascii_downcase) == $login)]) as $shut
                # Somebody else’s open issue is not a piece of ours.
                | select($u.pr or $issues == [] or any($issues[]; (.user.login | ascii_downcase) == $login))
                | ([$merged[]? | select(.number as $m | $u.ids | index($m))][0]) as $m
                | { number: $u.id, issues: ($u.ids - [$u.id]), url: link($u.id), pull: ($u.pr or $m != null),
                    title: (([$w.prs[] | select(.number == $u.id) | .title][0]) // $m.title // $issues[0].title // $shut[0].title),
                    state: (if $u.pr then (if $u.draft then "draft" else "ready" end) elif $m then "merged"
                            elif $issues != [] then "open" else "closed" end),
                    branch: (if $u.branch == "" then null else $u.branch end),
                    merged_at: $m.merged_at }] }] end),
      chats: $c,
      done: (if $merged == null then null else $merged | group_by(.day) | reverse
        | map({day: .[0].day, pulls: (sort_by(.merged_at) | reverse | map(del(.day)))}) end),
      live: (if $live[0] == null then null else $live[0] + {url: "\($url)/releases/tag/\($live[0].tag)"} end),
      ahead: $ahead[0], dev: $dev[0], usage: $usage[0] }
  # What was seen before keeps its dates; what is seen now is added once.
  | .history = {
      done: ((($old.done // []) + ($merged // [])) | unique_by(.number) | sort_by(.merged_at) | reverse),
      chats: (($old.chats // []) as $was
        | [($c // [])[] | select(.session != null) | {session, number, kind}] as $now
        | ($was | map({key: "\(.session) \(.number)", value: .}) | from_entries) as $by
        | ($now | map("\(.session) \(.number)")) as $here
        | [$now[] | $by["\(.session) \(.number)"] as $b
            | . + {first_seen: ($b.first_seen // $at), last_seen: $at, ended: false}]
          + [$was[] | select("\(.session) \(.number)" as $k | $here | index($k) | not)
              | if $c == null then . else .ended = true end]),
      agents: (($old.agents // []) as $was
        | def key: "\(.session) \(.type) \(.start)";
          [($c // [])[] | .session as $session | .report_at as $seen | (.agents // [])[]
            | select($session != null and .start != null) | {$session, type, piece, start, last, seen: $seen}]
          | unique_by(key) as $now
        | ($now | map(key)) as $here
        # Its chat’s list was read and is fresh without it, or the chat has ended.
        | ([($c // [])[] | select(.agents != null and .report_age_minutes <= 25) | .session]) as $fresh
        | ([($c // [])[].session]) as $sessions
        | [$now[] | . + {finished: false}]
          + [$was[] | select(key as $k | $here | index($k) | not)
              | .session as $s
              | if $c != null and (($fresh | index($s)) or ($sessions | index($s) | not)) then .finished = true
                else . end]) }' >"$tmp/out.json" || die "can't put the output together"

if [ -z "$out" ]; then
  cat "$tmp/out.json"
else
  cp "$tmp/out.json" "$tmp/write" && mv -- "$tmp/write" "$out" || die "can't write $out"
fi
