#!/usr/bin/env bash
# PreToolUse hook for Write|Edit|MultiEdit|NotebookEdit|Bash|Agent: the main session leads and
# doesn't build. It may edit docs and the team's own files; app code goes to an agent, and a
# role runs as its own agent type, and a builder starts only on an issue that is planned (#1544).
# Subagents (agent_type set) pass.
# Exit 2 blocks the tool call; the reason on stderr goes back to the session.
# It also refuses, for every agent, a merge or a push to dev or main that skips
# scripts/merge-when-green.sh, and starting the delete of the old branches.
#
# The Bash check is a tripwire against habit, not a sandbox: it sees redirects, tee, sed -i,
# perl -i, cp, mv and rm, and misses the rest (scripts, variables, find -delete). A false
# refusal is worse than a miss here.
refuse() { echo "blocked: $*" >&2; exit 2; }
handoff="give it to builder (designer for pictures, tester for browser journeys)"
merging="merge only through scripts/merge-when-green.sh (it asks for the review and green checks); never push to dev or main"
verdicts="only the record-verdict hook writes waymark-verdicts"

input=$(cat)
if ! tool=$(jq -er '.tool_name' <<<"$input" 2>/dev/null); then
  # Unreadable call: fail closed only if it names an editing tool.
  grep -qE '"(Write|Edit|MultiEdit|NotebookEdit|mcp__[A-Za-z0-9_-]*(merge_pull_request|enable_pr_auto_merge|actions_run_trigger|run_workflow))"' <<<"$input" &&
    refuse "the lead guard couldn't read this tool call"
  exit 0
fi
cwd=$(jq -r '.cwd // empty' <<<"$input")
cwd=${cwd:-$PWD}

# Sets rel to the path inside its Waymark checkout (any worktree). Fails outside one.
inside() {
  local real dir top
  real=$(realpath -m -- "$1") || return 1
  dir=$real
  while [ ! -d "$dir" ]; do dir=${dir%/*}; dir=${dir:-/}; done
  top=$(env -u GIT_DIR -u GIT_WORK_TREE git -C "$dir" rev-parse --show-toplevel 2>/dev/null) || return 1
  [ -f "$top/.claude/hooks/lead-guard.sh" ] || return 1
  rel=${real#"$top"/}
}

# Bash: refuse a target that is app code. $dir follows the command's `cd`s.
target() {
  local path=$1
  [[ $path != *waymark-verdicts* ]] || refuse "$verdicts"
  case "$path" in
  '' | \$*) return ;; # a variable: unknown, let it pass
  '~'/*) path=$HOME/${path#??} ;;
  /*) ;;
  *) [ -n "$dir" ] || return; path=$dir/$path ;;
  esac
  [[ $(realpath -m -- "$path") != *waymark-verdicts* ]] || refuse "$verdicts"
  inside "$path" || return 0
  case "$rel" in
  src | src/* | api | api/* | supabase | supabase/* | content | content/* | tests | tests/* | \
    scripts | scripts/* | art | art/* | public | public/* | welcome | welcome/* | \
    index.html | package.json | package-lock.json | vite.config.ts | vercel.json | \
    tsconfig.json | eslint.config.js | playwright.config.ts)
    refuse "the main session doesn't write $rel; $handoff" ;;
  esac
}

# A write by one command of a chain.
check_write() {
  local cmd=${1##*/} a inplace='' script='' next='' last='' dest=''
  local -a args=()
  shift
  case "$cmd" in
  tee | rm | mv)
    for a; do [[ $a == -* ]] || target "$a"; done
    ;;
  cp)
    for a; do
      if [ -n "$next" ]; then dest=$a; next=''
      elif [[ $a == -t ]]; then next=1
      elif [[ $a == --target-directory=* ]]; then dest=${a#*=}
      elif [[ $a != -* ]]; then args+=("$a"); last=$a; fi
    done
    if [ -n "$dest" ]; then target "$dest"
    elif [ "${#args[@]}" -gt 1 ]; then target "$last"; fi
    ;;
  sed | perl)
    for a; do
      if [ -n "$next" ]; then next=''; continue; fi
      case "$a" in
      --in-place*) inplace=1 ;;
      --expression=* | --file=*) script=1 ;;
      --*) ;;
      -M* | -m* | -I*) ;; # perl modules and include paths, whatever letters they hold
      -*)
        [[ $a =~ ^-[a-zA-Z0-9]*i ]] && inplace=1
        if [[ $cmd == sed && $a =~ ^-[a-zA-Z]*[ef]$ ]] || [[ $cmd == perl && $a =~ ^-[a-zA-Z0-9]*[eE]$ ]]; then
          next=1 script=1
        fi
        ;;
      *) args+=("$a") ;;
      esac
    done
    [ -n "$inplace" ] || return 0
    # Without -e or -f, the first plain argument is the script, not a file.
    [ -n "$script" ] || args=("${args[@]:1}")
    for a in "${args[@]}"; do target "$a"; done
    ;;
  esac
}

# Splits a command line, one token per line: W<tab>word, R (redirect to the next word),
# I (the next word is input), S (next command). Quoted text stays one word; heredoc bodies go.
tokens() {
  LC_ALL=C awk '
    end != "" { line = $0; sub(/^\t+/, "", line); if (line == end) end = ""; next }
    {
      s = s $0 "\n"
      if (match($0, /(^|[^<])<<-?[ \t]*["\047\\]?[A-Za-z_][A-Za-z0-9_]*/)) {
        end = substr($0, RSTART, RLENGTH); sub(/^.*<<-?[ \t]*["\047\\]?/, "", end)
      }
    }
    function word() { if (has) { gsub(/[\n\t]/, " ", w); print "W\t" w }; w = ""; has = 0 }
    END {
      len = length(s)
      for (i = 1; i <= len; i++) {
        c = substr(s, i, 1); d = substr(s, i + 1, 1)
        if (q != "") {
          if (c == q) q = ""
          else if (q == "\"" && c == "\\" && index("\"\\$`\n", d)) { if (d != "\n") w = w d; i++ }
          else w = w c
        } else if (c == "\047" || c == "\"") { q = c; has = 1 }
        else if (c == "\\") { if (d != "\n") { w = w d; has = 1 }; i++ }
        else if (c == " " || c == "\t") word()
        else if (c == "#" && !has) { while (i < len && substr(s, i + 1, 1) != "\n") i++ }
        else if (c == ">" || (c == "&" && d == ">")) {
          if (w ~ /^[0-9]+$/) { w = ""; has = 0 }
          word()
          if (c == "&") i++
          d = substr(s, i + 1, 1)
          if (d == ">" || d == "|") i++
          else if (d == "&") {
            i++
            # >&2 and >&- only copy or close a descriptor.
            if (substr(s, i + 1, 1) ~ /[0-9-]/) { while (substr(s, i + 1, 1) ~ /[0-9-]/) i++; continue }
          }
          print "R"
        }
        else if (c == "<") { word(); while (substr(s, i + 1, 1) == "<") i++; print "I" }
        else if (index(";&|()\n", c)) { word(); print "S" }
        else { w = w c; has = 1 }
      }
      word(); print "S"
    }'
}

# A merge or a push to dev or main by one command of a chain. Words are matched, so a commit
# message or a search that mentions one passes.
check_merge() {
  local cmd=${1##*/} a next='' method='' body='' mutation='' at=$dir branch ref
  local -a args=()
  shift
  case "$cmd" in
  gh)
    for a; do
      case "$a" in *mergePullRequest* | *enablePullRequestAutoMerge* | *mergeBranch*) mutation=1 ;; esac
      case "$next" in
      method) method=$a next=''; continue ;;
      skip) next=''; continue ;;
      esac
      case "$a" in
      -X | --method) next=method ;;
      -X* | --method=*) method=${a#--method=}; method=${method#-X}; method=${method#=} ;;
      -f | -F | --field | --raw-field | --input) body=1 next=skip ;;
      -f* | -F* | --field=* | --raw-field=* | --input=*) body=1 ;;
      -R | --repo | -H | --header | -q | --jq | -t | --template) next=skip ;;
      -*) ;;
      *) args+=("$a") ;;
      esac
    done
    [[ ${args[0]-} != pr || ${args[1]-} != merge ]] || refuse "$merging"
    [ "${args[0]-}" = api ] || return 0
    [[ ${args[1]-} != graphql || -z $mutation ]] || refuse "$merging"
    method=${method^^}
    [ -n "$method" ] || method=${body:+POST}
    for a in "${args[@]:1}"; do
      a=${a%%\?*} a=${a%/}
      case "$method $a" in
      'PUT '*pulls/*/merge | 'PUT '*pulls/*/ccr/auto_merge | 'POST '*pulls/*/ccr/auto_merge | \
        'POST '*repos/*/merges) refuse "$merging" ;;
      esac
    done
    ;;
  git)
    for a; do
      if [ "$next" = C ]; then
        [[ $a == /* ]] && at=$a || at=$at/$a
        next=''
      elif [ -n "$next" ]; then next=''
      elif [ "${#args[@]}" = 0 ] && [ "$a" = -C ]; then next=C
      elif [ "${#args[@]}" = 0 ] && [ "$a" = -c ]; then next=skip
      elif [[ $a == -o || $a == --push-option ]]; then next=skip
      elif [[ ${args[0]-} == push && ($a == --all || $a == --mirror) ]]; then refuse "$merging"
      elif [[ $a != -* ]]; then args+=("$a"); fi
    done
    [ "${args[0]-}" = push ] || return 0
    # After a `cd` this can't follow, the branch is unknown and passes.
    branch=
    [ -z "$at" ] || branch=$(env -u GIT_DIR -u GIT_WORK_TREE git -C "$at" symbolic-ref --short -q HEAD 2>/dev/null)
    # No refspec pushes the current branch.
    [ "${#args[@]}" -gt 2 ] || args=(push "${args[1]-origin}" HEAD)
    for ref in "${args[@]:2}"; do
      ref=${ref##*:} ref=${ref#+} ref=${ref#refs/heads/}
      [ "$ref" != HEAD ] || ref=$branch
      [[ $ref != dev && $ref != main ]] || refuse "$merging"
    done
    ;;
  esac
}

# Calls a check for each command of a chain, without its wrappers; $dir follows its `cd`s.
each_command() {
  local check=$1 kind value redirect=''
  dir=$cwd
  words=()
  while IFS=$'\t' read -r kind value; do
    case "$kind" in
    W)
      case "$redirect" in
      R) [ "$check" != check_write ] || target "$value" ;;
      I) ;;
      *) words+=("$value") ;;
      esac
      redirect=''
      ;;
    R | I) redirect=$kind ;;
    S)
      set -- "${words[@]}"
      full=("$@") # with the assignments and wrappers stripped below
      words=()
      redirect=''
      while [ $# -gt 0 ]; do
        case "$1" in
        *=* | sudo | env | command | nohup | time | timeout | then | do | else | if | while | '!' | '{') shift ;;
        [0-9]* | -k) shift ;; # timeout's own arguments
        *) break ;;
        esac
      done
      [ $# -gt 0 ] || continue
      if [ "$1" = cd ]; then
        case "${2-}" in
        /*) dir=$2 ;;
        '' | -* | *\$* | '~'*) dir='' ;;
        *) [ -z "$dir" ] || dir=$dir/$2 ;;
        esac
      else
        "$check" "$@"
      fi
      ;;
    esac
  done <<<"$split"
}

# Deleting the old branches (#1477) is the owner's press alone, and a session's GitHub calls go out
# under the owner's name, so the workflow can't tell them apart. Refused for every agent: starting
# it, and running its script for real. A guard against mistakes, not against a hidden command.
deleting="only the owner starts Delete old branches, on GitHub (the Actions tab); a session never does"
confirmed=''
# An id hides which workflow it is, so any bare number counts.
named() { [[ ${1##*/} == delete-branches.yml || ${1,,} == 'delete old branches' || $1 =~ ^[0-9]+$ ]]; }
check_delete() {
  local cmd=${1##*/} a next='' which='' sure=$confirmed
  local -a args=()
  shift
  case "$cmd" in
  gh | curl | wget)
    for a; do
      # For gh, a flag's value is text to send (a comment), not the endpoint.
      if [[ $a == *actions/workflows/*/dispatches* ]] && { [ "$cmd" != gh ] || [[ -z $next && $a != -* ]]; }; then
        which=${a#*actions/workflows/}
        ! named "${which%%/dispatches*}" || refuse "$deleting"
      fi
      if [ -n "$next" ]; then next=''; continue; fi
      case "$a" in
      -f | -F | --field | --raw-field | -r | --ref | -R | --repo | -X | --method | -H | --header | \
        -q | --jq | -t | --template | -p | --preview | --input | --hostname | --cache) next=skip ;;
      -*) ;;
      *) args+=("$a") ;;
      esac
    done
    [[ $cmd != gh || ${args[0]-} != workflow || ${args[1]-} != run ]] || ! named "${args[2]-}" || refuse "$deleting"
    ;;
  export)
    for a; do [[ $a != CONFIRM=?* ]] || confirmed=1; done
    ;;
  # The script itself, a shell running it, or what is left of `env -u X ...`.
  delete-branches.sh | bash | sh | zsh | source | . | -*)
    # CONFIRM counts only before the script's name, where it is an assignment.
    for a in "${full[@]}"; do
      [[ $a != CONFIRM=?* ]] || sure=1
      [[ ${a##*/} != delete-branches.sh ]] || { [ -z "$sure" ] || refuse "$deleting"; break; }
    done
    ;;
  esac
}

case "$tool" in
mcp__*merge_pull_request | mcp__*enable_pr_auto_merge) refuse "$merging" ;;
mcp__*actions_run_trigger | mcp__*run_workflow)
  # The older tool has no method; a method that isn't run_workflow starts nothing new.
  method=$(jq -r '.tool_input.method // "run_workflow"' <<<"$input")
  [ "$method" != run_workflow ] || ! named "$(jq -r '.tool_input.workflow_id // empty' <<<"$input")" ||
    refuse "$deleting"
  ;;
Bash)
  split=$(jq -r '.tool_input.command // empty' <<<"$input" | tokens)
  each_command check_merge
  each_command check_delete
  ;;
esac
[ -z "$(jq -r '.agent_type // empty' <<<"$input")" ] || exit 0

case "$tool" in
Agent)
  type=$(jq -r '.tool_input.subagent_type // empty' <<<"$input")
  case "$type" in
  '' | general-purpose | claude | fork)
    refuse "a role on the team runs as its own agent type, not '${type:-none given}' (builder, designer, tester, reviewer...)" ;;
  builder)
    prompt=$(jq -r '.tool_input.prompt // empty' <<<"$input")
    # The repair of a red dev waits for nothing, not even for GitHub's answer.
    ! grep -qE '^Fixes dev:[[:space:]]*[^[:space:]]' <<<"$prompt" || exit 0
    mapfile -t issues < <(grep -E '^Issues?:' <<<"$prompt" | grep -oE '#[0-9]+' | tr -d '#' | sort -nu)
    [ "${#issues[@]}" -gt 0 ] ||
      refuse "a builder's brief names its issue on a line of its own, 'Issue: #<number>' (the repair of a red dev: 'Fixes dev: <what>'), so that nothing is built before it is planned"
    # A hook that runs out of its 10 seconds lets the call through, so the look ends well before.
    # After the outer limit a gh call can live on for ASKS_TIMEOUT, and holds this pipe open.
    why=$(ASKS_TIMEOUT=2 timeout -k 1 6 bash "$(dirname "$(readlink -f "$0")")/../../scripts/asks.sh" planned "${issues[@]}" 2>&1) ||
      refuse "${why:-the plan of #${issues[*]} could not be read in time: try again, or name fewer issues}"
    ;;
  esac
  ;;
Write | Edit | MultiEdit | NotebookEdit)
  path=$(jq -r '.tool_input.file_path // .tool_input.notebook_path // empty' <<<"$input")
  [ -n "$path" ] || refuse "no file path"
  case "$path" in /*) ;; *) path=$cwd/$path ;; esac
  [[ $(realpath -m -- "$path") != *waymark-verdicts* ]] || refuse "$verdicts"
  inside "$path" || exit 0
  case "$rel" in
  docs/* | .claude/* | .github/README.md) exit 0 ;;
  */*) ;;
  *.md) exit 0 ;;
  esac
  refuse "the main session doesn't edit $rel; $handoff"
  ;;
Bash) each_command check_write ;;
esac
exit 0
