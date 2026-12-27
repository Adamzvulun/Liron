#!/usr/bin/env bash
# PreToolUse write guard, run by agent-guard.sh for the read-only agents: blocks Write/Edit/NotebookEdit outside
# one folder, and (with --bash-read-only) any Bash command that isn't a read-only allowlisted one.
# --gh-reads, after it, also lets `gh api` GETs of our two repositories through (the fact checker).
# --files-only, first, keeps reads (Bash, Read, Grep, Glob) to files, out of the system's process folder.
# Usage: write-only-under.sh <dir relative to the project, or none> [--files-only] [--bash-read-only [--gh-reads]]
# Exit 2 blocks the tool call; the reason on stderr goes back to the agent.
dir=${1:?usage: write-only-under.sh <dir> [--files-only] [--bash-read-only [--gh-reads]]}
files=
[ "$2" != --files-only ] || { files=1; set -- "$1" "${@:3}"; }
root="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/../.." && pwd)" # the repo, wherever the session started
allowed=$(realpath -m "$root/$dir")
input=$(cat)
tool=$(jq -r '.tool_name // empty' <<<"$input" 2>/dev/null)
# Fail closed: a call it can't read (no jq, bad JSON) is blocked.
[ -n "$tool" ] || { echo "blocked: the write guard couldn't read this tool call" >&2; exit 2; }

deny() { echo "blocked: $1" >&2; exit 2; }
if [ -n "$files" ]; then
  cwd=$(jq -r '.cwd // empty' <<<"$input")
  cwd=${cwd:-$PWD}
fi

# check <yes|no: refuse / too, which holds everything> <path>...: each path, as written and with its links
# followed (before a `..`, after it, and not at all). /dev counts as the process folder (/dev/fd and /dev/stdin lead there); /dev/null is fine.
check() {
  local top=$1 r seen=
  shift
  [ $# -gt 0 ] || return 0
  while IFS= read -r -d '' r; do
    case "$r" in
    ok) seen=1 ;;
    /dev/null) ;;
    /proc | /proc/* | /dev | /dev/*) deny "you read files here, not the system's process folder or /dev (asked for $r; to search for that text, write its first slash as [/])" ;;
    /) [ "$top" = no ] || deny "name a folder below / (to search for a slash, write it as [/])" ;;
    esac
  done < <(cd -- "$cwd" && printf '%s\0' "$@" | xargs -0 sh -c 'realpath -zm -- "$@" && realpath -zmL -- "$@" && realpath -zms -- "$@"' _ && printf 'ok\0')
  [ -n "$seen" ] || deny "the guard couldn't resolve a path in this call"
}

up='(^|/)\.\.(/|$)'

# Splits $cmd into the words bash will see (no $, backslash or braces get this far) and checks each as a path.
# No unquoted wildcard: what it would match can't be told from here.
check_words() {
  local i c q= w= first= paths=() parts=()
  # The loop is slow on a long line.
  [ "${#cmd}" -le 2000 ] || deny "too long a command to check: under 2000 characters"
  for ((i = 0; i <= ${#cmd}; i++)); do
    c=${cmd:i:1}
    if [ -n "$q" ]; then
      [ -n "$c" ] || deny "a quote is left open"
      if [ "$c" = "$q" ]; then q=; else w+=$c; fi
      continue
    fi
    case "$c" in
    \' | \") q=$c ;;
    '' | ' ' | $'\t' | '|')
      if [ -n "$w" ]; then
        first=${first:-$w}
        judge_word
      fi
      w=
      [ "$c" != '|' ] || first=
      ;;
    '(' | ')') deny "quote your parentheses" ;;
    '*' | '?' | '[') deny "no unquoted * ? or [: quote the pattern (or the gh path or filter), name the files, or use Glob or grep -r --include='*.ts'" ;;
    '~')
      [[ -n $w && $w != *[=:] ]] || deny "write the path out in full, not with ~"
      w+=$c
      ;;
    *) w+=$c ;;
    esac
  done
  check yes . "${paths[@]}"
  check no "${parts[@]}"
}

# One word of check_words, whose variables it reads and fills.
judge_word() {
  local j
  if [[ $w != -* ]]; then
    paths+=("$w")
    return
  fi
  case "$first" in
  # These follow links met on the way down, which could lead anywhere.
  grep) [[ ! $w =~ ^(-[A-Za-z0-9]*R|--der) ]] || deny "use grep -r, which follows no links, not -R" ;;
  ls) [[ ! $w =~ ^(-[A-Za-z0-9]*L|--deref) ]] || deny "no ls -L: it follows links" ;;
  # --files0-from, however shortened: a list of files this guard never sees.
  wc) [[ $w != --f* ]] || deny "name the files: no wc --files0-from" ;;
  esac
  # A path can be joined to its flag (-f<path>, --file=<path>), so every tail of the word is one.
  for ((j = 0; j < ${#w}; j++)); do parts+=("${w:j}"); done
}

case "$tool" in
Write | Edit | MultiEdit | NotebookEdit)
  path=$(jq -r '.tool_input.file_path // .tool_input.notebook_path // empty' <<<"$input")
  [ -n "$path" ] || { echo "blocked: no file path" >&2; exit 2; }
  case "$path" in /*) ;; *) path="$root/$path" ;; esac
  real=$(realpath -m "$path")
  [ "$dir" != none ] || { echo "blocked: this agent writes nothing (asked for $path)" >&2; exit 2; }
  case "$real/" in "$allowed"/*) exit 0 ;; esac
  echo "blocked: this agent may write only under $dir/ (asked for $path)" >&2
  exit 2
  ;;
Read | Grep | Glob)
  [ -n "$files" ] || exit 0
  # The tools trim a path as JavaScript does (U+FEFF goes, U+0085 stays; jq's \s has it the other way
  # round) and read ~ as home. The path is checked as sent, too.
  blank='[\t\n\u000b\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+'
  trim="sub(\"^$blank\"; \"\") | sub(\"$blank\$\"; \"\")"
  raw=$(jq -r '.tool_input.file_path // .tool_input.path // ""' <<<"$input") || deny "no readable path"
  path=$(jq -r ".tool_input.file_path // .tool_input.path // \"\" | $trim" <<<"$input") || deny "no readable path"
  [ "$tool" != Read ] || [ -n "$path" ] || deny "no file path"
  [[ $path != '~' && $path != '~/'* ]] || path=$HOME${path:1}
  path=${path:-.}
  check yes "$cwd" "$path" "${raw:-.}"
  # Its pattern is judged by the folder written out before its first wildcard, or before its last name
  # when it has none: the tool searches that folder at any depth.
  if [ "$tool" = Glob ]; then
    glob=$(jq -r ".tool_input.pattern // \"\" | $trim" <<<"$input") || deny "no readable pattern"
    [[ $glob != '~'* && ! $glob =~ \{[^}]*(/|\.\.) && $glob != *\\* ]] || deny "no ~ or backslash, and no / or .. inside { }: write the folder in path"
    folder=${glob%%[*?[\{]*}
    folder=${folder%"${folder##*/}"}
    [[ ! ${glob:${#folder}} =~ $up ]] || deny "no .. at the end or after a wildcard: write that folder in path"
    case "$folder" in '') ;; /*) check yes "$folder" ;; *) check yes "$path/$folder" ;; esac
  fi
  exit 0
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
  [ -z "$files" ] || check_words
  # All that `gh api` may be: these words, each whole, so no quoting or joining hides a method or field.
  # The path starts with one of our two repositories, its name whole: no other host, no graphql, and no
  # search (GitHub joins terms with OR, so a repo: word limits nothing).
  repo='[aA][dD][aA][mM][zZ][vV][uU][lL][uU][nN]/([lL][iI][rR][oO][nN]|[wW][aA][yY][mM][aA][rR][kK]-[mM][eE][mM][oO][rR][yY])'
  path="/?repos/$repo([/?][A-Za-z0-9_./?=:+,-]*)?"
  filter="'[^']*'|\"[^\"]*\"|\\.[][A-Za-z0-9_.]*" # unquoted starts with a dot, so no glob makes a flag
  gh_read="^ *gh +api( +(--paginate|(--jq|-q) +($filter)|$path|'$path'|\"$path\"))+ *\$"
  dots='/\.\.($|[/? "'\''])' # a whole `..` segment would step out of the repository; dev...main stays
  fork='/compare/[^ ]*:' # owner:branch after compare/ reads another repository
  env_word='(^|[^A-Za-z0-9_.])env($|[^A-Za-z0-9_])' # jq's env would print the session's tokens
  IFS='|' read -ra parts <<<"$cmd"
  for p in "${parts[@]}"; do
    read -ra w <<<"$p"
    case "${w[0]}" in
    git) [[ "$p" != *[\'\"]* ]] || { echo "blocked: no quotes in git commands" >&2; exit 2; }
      [[ "${w[1]}" =~ ^(log|show|diff|shortlog|blame|status)$ ]] || { echo "blocked: git ${w[1]} isn't read-only" >&2; exit 2; } ;;
    graphify) [[ "${w[1]}" =~ ^(query|affected|explain|path)$ ]] || { echo "blocked: graphify ${w[1]} isn't allowed" >&2; exit 2; } ;;
    # A single test run: plain path or name words only, so no flag (-u/--update writes snapshots), even quoted.
    npx)
      [ "$3" != --gh-reads ] || deny "no test runs here: you only read"
      [[ "${w[1]} ${w[2]}" == "vitest run" ]] || { echo "blocked: only 'npx vitest run <paths>' is allowed" >&2; exit 2; }
      for a in "${w[@]:3}"; do
        [[ $a =~ ^[A-Za-z0-9_./][A-Za-z0-9_./-]*$ ]] || { echo "blocked: 'npx vitest run' takes plain paths only" >&2; exit 2; }
      done
      ;;
    wc | ls | cat | head | tail | grep) ;;
    gh) [ "$3" = --gh-reads ] || { echo "blocked: 'gh' isn't on this agent's read-only list" >&2; exit 2; }
      [[ $p =~ $gh_read && ! $p =~ $env_word && ! $p =~ $dots && ! $p =~ $fork ]] ||
      { echo "blocked: only 'gh api [--paginate] [--jq <filter>] repos/adamzvulun/liron (or waymark-memory)...' (no other repo, no search, no other flag, no .. in the path, no pipe or env in the filter)" >&2; exit 2; } ;;
    *) echo "blocked: '${w[0]}' isn't on this agent's read-only list" >&2; exit 2 ;;
    esac
  done
  exit 0
  ;;
esac
exit 0
