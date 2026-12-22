#!/usr/bin/env bash
# May this commit be merged? It needs a reviewer PASS, and a tester PASS when it changes what
# players see (recorded by .claude/hooks/record-verdict.sh). No network.
# usage: scripts/verdict-ok.sh <full sha> <base ref>
set -euo pipefail
sha=$1 base=$2
refuse() {
  echo "NOT MERGED: $*"
  exit 1
}
git cat-file -e "$sha^{commit}" 2>/dev/null || refuse "commit $sha isn't here"
dir=$(git rev-parse --path-format=absolute --git-common-dir)/waymark-verdicts
verdict() { head -n 1 "$dir/$1.$2" 2>/dev/null || true; }

# A merge of the base branch that git can redo by itself, to the very same files.
clean_base_merge() {
  local parents tree
  read -r -a parents <<<"$(git log -1 --format=%P "$1")"
  [ "${#parents[@]}" = 2 ] &&
    git merge-base --is-ancestor "${parents[1]}" "$base" &&
    tree=$(git merge-tree --write-tree "${parents[0]}" "${parents[1]}") &&
    [ "$tree" = "$(git rev-parse "$1^{tree}")" ]
}

# The newest verdict counts, looking back only across clean merges of the base.
passed() {
  local commit=$sha found
  while true; do
    found=$(verdict "$commit" "$1")
    if [ -n "$found" ]; then
      [ "$found" = PASS ]
      return
    fi
    clean_base_merge "$commit" >/dev/null || return 1
    commit=$(git rev-parse "$commit^1")
  done
}

for agent in reviewer tester; do
  [ "$(verdict "$sha" "$agent")" != "CHANGES NEEDED" ] || refuse "the $agent asked for changes on $sha"
done
needed=reviewer
seen=0
git diff --quiet --no-renames "$base...$sha" -- ':(top,glob)src/**/*.tsx' ':(top,glob)src/**/*.css' \
  ':(top)content' ':(top)public' ':(top)index.html' || seen=$?
case $seen in
0) ;;
1) needed="reviewer tester" ;;
*) refuse "couldn't compare $sha with $base" ;;
esac
for agent in $needed; do
  passed "$agent" || refuse "no $agent PASS covers $sha"
done
