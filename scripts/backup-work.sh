#!/usr/bin/env bash
# Copies the unfinished work of every worktree on claude/<name> to origin's claude/backup-<name>:
# one commit on HEAD (HEAD itself when nothing is uncommitted), pushed only when it differs from
# what is there, so its date is the last real change (scripts/parts.sh progress reads it).
# The worktree, its index and its branch are left alone. A worktree that can't be copied is named
# and the rest go on, exit 0 still, so that `while scripts/backup-work.sh; do sleep 600; done` lives.
# A copy this worktree didn't push (another machine's, or lost work) is never replaced, unless HEAD
# already holds it. What it pushed is noted in its git dir, under waymark-backup/.
#
# A project's settings can name another branch prefix than claude/ (scripts/asks.sh).
#
# It also sends the review verdicts this machine noted to claude/verdicts (#1724).
#
# Usage: backup-work.sh
root="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/.." && pwd)"
# Without asks.sh beside it the prefix is the usual one. Read in a subshell: a bad settings file
# ends it (asks.sh exits), and the work is still backed up.
prefix=claude/
if [ -f "$root/scripts/asks.sh" ]; then
  # shellcheck disable=SC2154 # asks.sh sets it
  if named=$(source "$root/scripts/asks.sh" && echo "$branch_prefix"); then
    prefix=$named
  else
    echo "backup-work: the settings couldn’t be read; copying branches under $prefix" >&2
  fi
fi
tmp=$(mktemp -d) || exit 1
trap 'rm -rf "${tmp:?}"' EXIT

# The repo is public: these never go up. .env.example is committed on purpose.
secret() {
  local base=${1##*/}
  base=${base%\"}
  case ${base,,} in
  .env.example) return 1 ;;
  .env* | *.pem | *.key | *.p12 | *.pfx | id_rsa* | id_ed25519* | .npmrc | .netrc | *credentials*.json)
    return 0
    ;;
  *) return 1 ;;
  esac
}

# usage: copy <worktree> <name>
copy() {
  local dir=$1 ref=refs/heads/${prefix}backup-$2 head tree held commit path files
  local note dirty='' theirs='' how
  local -x GIT_INDEX_FILE=$tmp/index
  rm -f "${tmp:?}/index"
  head=$(git -C "$dir" rev-parse HEAD) || return 1
  # A commit that isn't on GitHub yet can't have a file taken out of it.
  files=$(git -C "$dir" log --format= --name-only --no-renames --diff-filter=d --diff-merges=c \
    "$head" --not --remotes=origin) || return 1
  while IFS= read -r path; do
    ! secret "$path" || { echo "$2: a commit holds $path; nothing pushed" >&2; return 1; }
  done <<<"$files"
  git -C "$dir" read-tree "$head" && git -C "$dir" add -A || return 1
  git -C "$dir" diff --cached --name-only --no-renames --diff-filter=d -z "$head" >"$tmp/changed" || return 1
  while IFS= read -r -d '' path; do
    secret "$path" || continue
    echo "$2: left out $path, it is named like a secret"
    git -C "$dir" reset -q "$head" -- ":(top,literal)$path" || return 1
  done <"$tmp/changed"
  tree=$(git -C "$dir" write-tree) || return 1

  held=$(git -C "$dir" ls-remote origin "$ref") || return 1
  held=${held%%[[:space:]]*}
  note=$(git -C "$dir" rev-parse --path-format=absolute --git-path "waymark-backup/$2") || return 1
  mkdir -p "${note%/*}" || return 1
  [ "$tree" = "$(git -C "$dir" rev-parse "$head^{tree}")" ] || dirty=1
  if [ -n "$held" ]; then
    git -C "$dir" cat-file -e "$held^{commit}" 2>/dev/null ||
      git -C "$dir" fetch -q --no-write-fetch-head origin "$ref" || return 1
    # Already there: nothing to push, and it is ours to replace from now on.
    if { [ -z "$dirty" ] && [ "$held" = "$head" ]; } ||
      { [ -n "$dirty" ] && [ "$(git -C "$dir" log -1 --format='%T %P' "$held")" = "$tree $head" ]; }; then
      echo "$held" >"$note" || return 1
      return 0
    fi
    # HEAD holding it, or our having pushed it, makes it safe to replace. A clean tree over a
    # copy made on this very commit is what lost work looks like, whoever pushed it.
    if ! git -C "$dir" merge-base --is-ancestor "$held" "$head"; then
      [ "$held" = "$(cat "$note" 2>/dev/null)" ] || theirs=1
      [ -n "$dirty" ] || [ "$(git -C "$dir" log -1 --format=%P "$held")" != "$head" ] || theirs=1
    fi
  fi
  if [ -n "$theirs" ]; then
    how="merge $held"
    [[ $(git -C "$dir" log -1 --format=%s "$held") != 'Backup of unfinished work'* ]] ||
      how="cherry-pick -n $held"
    echo "$2: left the copy on GitHub as it is. To bring it back: git -C $dir $how (to drop it instead: echo $held >$note)"
    return 0
  fi
  commit=$head
  if [ -n "$dirty" ]; then
    commit=$(git -C "$dir" commit-tree "$tree" -p "$head" \
      -m "Backup of unfinished work on $2, not for merging") || return 1
  fi
  # The lease: refused if somebody pushed since we looked.
  git -C "$dir" push -q --force-with-lease="$ref:$held" origin "$commit:$ref" || return 1
  echo "$commit" >"$note" || return 1
  echo "$2: copied"
}

list=$(git -C "$root" worktree list --porcelain) || exit 1
failed=()
dir=''
while IFS= read -r line; do
  case $line in
  'worktree '*) dir=${line#worktree } ;;
  "branch refs/heads/${prefix}backup-"*) ;;
  "branch refs/heads/$prefix"*)
    name=${line#"branch refs/heads/$prefix"}
    copy "$dir" "$name" || failed+=("$name")
    ;;
  esac
done <<<"$list"
[ ${#failed[@]} -eq 0 ] || echo "backup-work: not copied: ${failed[*]}" >&2

# The verdicts record-verdict.sh noted here (#1724) go to one branch, a file a day, pushed without
# force: a write on top of another's is refused and made again. `log.sent` counts the lines that
# arrived; the rest go next time, and a line the branch already has is not added again.
send_verdicts() {
  local common log sent total ref=refs/heads/${prefix}verdicts tip found day blob off tree commit
  common=$(git -C "$root" rev-parse --path-format=absolute --git-common-dir) || return 1
  log=$common/waymark-verdicts/log
  [ -s "$log" ] || return 0
  sent=$(cat "$log.sent" 2>/dev/null)
  [[ $sent =~ ^[0-9]+$ ]] || sent=0
  total=$(wc -l <"$log")
  [ "$total" -gt "$sent" ] || return 0
  head -n "$total" "$log" | tail -n +$((sent + 1)) >"$tmp/new"
  local -x GIT_INDEX_FILE=$tmp/verdicts
  for _ in 1 2 3; do
    rm -f "${tmp:?}/verdicts"
    tip=$(timeout 30 git -C "$root" ls-remote origin "$ref") || return 1
    tip=${tip%%[[:space:]]*}
    if [ -n "$tip" ]; then
      timeout 60 git -C "$root" fetch -q --no-write-fetch-head origin "$ref" &&
        git -C "$root" read-tree "$tip" || return 1
    fi
    for day in $(jq -Rr 'fromjson? | .end | strings | .[0:10] | select(test("^[0-9]{4}-[0-9]{2}-[0-9]{2}$"))' \
      "$tmp/new" | sort -u); do
      {
        [ -z "$tip" ] || git -C "$root" show "$tip:$day.jsonl" 2>/dev/null
        grep -F "\"end\":\"$day" "$tmp/new"
      } | awk '!seen[$0]++' >"$tmp/day"
      blob=$(git -C "$root" hash-object -w --stdin <"$tmp/day") &&
        git -C "$root" update-index --add --cacheinfo "100644,$blob,$day.jsonl" || return 1
    done
    # Vercel reads the settings of the commit it is given: without this it would try to build it.
    off=$(git -C "$root" hash-object -w --stdin <<<'{"git":{"deploymentEnabled":false}}') &&
      git -C "$root" update-index --add --cacheinfo "100644,$off,vercel.json" &&
      tree=$(git -C "$root" write-tree) &&
      commit=$(git -C "$root" commit-tree "$tree" ${tip:+-p "$tip"} -m verdicts) || return 1
    if timeout 60 git -C "$root" push -q origin "$commit:$ref"; then
      echo "$total" >"$log.sent"
      return
    fi
    found=$(timeout 30 git -C "$root" ls-remote origin "$ref") || return 1
    # Nobody else wrote: it failed for another reason.
    [ "${found%%[[:space:]]*}" != "$tip" ] || return 1
  done
  return 1
}
send_verdicts || echo "backup-work: the verdicts weren’t sent; they go next time" >&2
