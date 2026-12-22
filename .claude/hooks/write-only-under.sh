#!/usr/bin/env bash
# PreToolUse write guard, run by agent-guard.sh for the read-only agents: blocks Write/Edit/NotebookEdit outside
# one folder, and (with --bash-read-only) any Bash command that isn't a read-only allowlisted one.
# Usage: write-only-under.sh <dir relative to the project> [--bash-read-only]
# Exit 2 blocks the tool call; the reason on stderr goes back to the agent.
dir=${1:?usage: write-only-under.sh <dir> [--bash-read-only]}
root="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/../.." && pwd)" # the repo, wherever the session started
allowed=$(realpath -m "$root/$dir")
input=$(cat)
tool=$(jq -r '.tool_name // empty' <<<"$input" 2>/dev/null)
# Fail closed: a call it can't read (no jq, bad JSON) is blocked.
[ -n "$tool" ] || { echo "blocked: the write guard couldn't read this tool call" >&2; exit 2; }

case "$tool" in
Write | Edit | MultiEdit | NotebookEdit)
  path=$(jq -r '.tool_input.file_path // .tool_input.notebook_path // empty' <<<"$input")
  [ -n "$path" ] || { echo "blocked: no file path" >&2; exit 2; }
  case "$path" in /*) ;; *) path="$root/$path" ;; esac
  real=$(realpath -m "$path")
  case "$real/" in "$allowed"/*) exit 0 ;; esac
  echo "blocked: this agent may write only under $dir/ (asked for $path)" >&2
  exit 2
  ;;
Bash)
  [ "$2" = --bash-read-only ] || exit 0
  cmd=$(jq -r '.tool_input.command // empty' <<<"$input")
  [ -n "$cmd" ] || { echo "blocked: empty command" >&2; exit 2; }
  # One line, no redirects, chains, substitutions, variables, brace expansion or backgrounding.
  if [[ "$cmd" == *$'\n'* || "$cmd" == *$'\r'* ]] || grep -qE '[<>;&`$\\{]' <<<"$cmd"; then
    echo "blocked: read-only Bash here (one line; no < > ; & \` \$ { or backslashes)" >&2
    exit 2
  fi
  # git's flags that write a file or run a configured program, and their abbreviations.
  if grep -qE -- '--(out|ext|text|exe|upl)' <<<"$cmd"; then
    echo "blocked: that git flag can write or run programs" >&2
    exit 2
  fi
  # A plain absolute path in a worktree of this repo: another repo's git config can run programs.
  own_tree() {
    local theirs
    [[ $1 =~ ^/[A-Za-z0-9_./-]*$ ]] &&
      theirs=$(git -C "$1" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) &&
      [ "$theirs" = "$(git -C "$root" rev-parse --path-format=absolute --git-common-dir)" ]
  }
  IFS='|' read -ra parts <<<"$cmd"
  for p in "${parts[@]}"; do
    read -ra w <<<"$p"
    case "${w[0]}" in
    git) [[ "$p" != *[\'\"]* ]] || { echo "blocked: no quotes in git commands" >&2; exit 2; }
      if [ "${w[1]}" = -C ]; then
        own_tree "${w[2]}" || { echo "blocked: 'git -C' takes a worktree of this repo" >&2; exit 2; }
        w=(git "${w[@]:3}")
      fi
      [[ "${w[1]}" =~ ^(log|show|diff|shortlog|blame|status)$ ]] || { echo "blocked: git ${w[1]} isn't read-only" >&2; exit 2; } ;;
    graphify) [[ "${w[1]}" =~ ^(query|affected|explain|path)$ ]] || { echo "blocked: graphify ${w[1]} isn't allowed" >&2; exit 2; } ;;
    # A single test run: plain path or name words only, so no flag (-u/--update writes snapshots), even quoted.
    npx)
      [[ "${w[1]} ${w[2]}" == "vitest run" ]] || { echo "blocked: only 'npx vitest run [--root <worktree> [--maxWorkers=N]] <paths>' is allowed" >&2; exit 2; }
      files=("${w[@]:3}")
      if [ "${w[3]}" = --root ]; then
        own_tree "${w[4]}" || { echo "blocked: '--root' takes a worktree of this repo" >&2; exit 2; }
        files=("${w[@]:5}")
        [[ ! ${files[0]} =~ ^--maxWorkers=[0-9]+$ ]] || files=("${files[@]:1}")
      fi
      for a in "${files[@]}"; do
        [[ $a =~ ^[A-Za-z0-9_./][A-Za-z0-9_./-]*$ ]] || { echo "blocked: 'npx vitest run' takes plain paths only" >&2; exit 2; }
      done
      ;;
    wc | ls | cat | head | tail | grep) ;;
    *) echo "blocked: '${w[0]}' isn't on this agent's read-only list" >&2; exit 2 ;;
    esac
  done
  exit 0
  ;;
esac
exit 0
