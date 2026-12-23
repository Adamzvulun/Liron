#!/usr/bin/env bash
# Copies the unfinished work of every worktree on claude/<name> to origin's claude/backup-<name>:
# one commit on HEAD (HEAD itself when nothing is uncommitted), pushed only when it differs from
# what is there, so its date is the last real change (scripts/parts.sh progress reads it).
# The worktree, its index and its branch are left alone. Exit 1 names the worktrees that failed.
#
# Usage: backup-work.sh
root="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/.." && pwd)"
tmp=$(mktemp -d) || exit 1
trap 'rm -rf "${tmp:?}"' EXIT

# The repo is public: these never go up. .env.example is committed on purpose.
secret() {
  local base=${1##*/}
  base=${base%\"}
  case ${base,,} in
  .env.example) return 1 ;;
  .env* | *.pem | *credentials*.json) return 0 ;;
  *) return 1 ;;
  esac
}

# usage: copy <worktree> <name>
copy() {
  local dir=$1 ref=refs/heads/claude/backup-$2 head tree held commit path files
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
  if [ "$tree" = "$(git -C "$dir" rev-parse "$head^{tree}")" ]; then
    commit=$head
    [ "$held" != "$head" ] || return 0
  else
    if [ -n "$held" ]; then
      git -C "$dir" cat-file -e "$held^{commit}" 2>/dev/null ||
        git -C "$dir" fetch -q --no-write-fetch-head origin "$ref" || return 1
      [ "$(git -C "$dir" log -1 --format='%T %P' "$held")" != "$tree $head" ] || return 0
    fi
    commit=$(git -C "$dir" commit-tree "$tree" -p "$head" \
      -m "Backup of unfinished work on $2, not for merging") || return 1
  fi
  git -C "$dir" push -q --force origin "$commit:$ref" || return 1
  echo "$2: copied"
}

list=$(git -C "$root" worktree list --porcelain) || exit 1
failed=()
dir=''
while IFS= read -r line; do
  case $line in
  'worktree '*) dir=${line#worktree } ;;
  'branch refs/heads/claude/backup-'*) ;;
  'branch refs/heads/claude/'*)
    name=${line#branch refs/heads/claude/}
    copy "$dir" "$name" || failed+=("$name")
    ;;
  esac
done <<<"$list"
[ ${#failed[@]} -eq 0 ] || { echo "backup-work: not copied: ${failed[*]}" >&2; exit 1; }
