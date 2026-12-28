#!/usr/bin/env bash
# Does this run of checkpoint.yml run everything (#1824)? Prints true or false, the reason on stderr.
# true: the last run of everything with a result began three hours ago or more, or is red, or there is
# none, or anything can't be read, or this is a re-run (a red run started again must never turn into a
# skipped one). A timed run is also false while dev holds no commit that run didn't have.
# usage: checkpoint-due.sh   (GH_TOKEN and GitHub's GITHUB_* set)
source "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/pulse.sh" || exit 2
say() {
  echo "checkpoint: $2" >&2
  echo "$1"
  exit 0
}
[ "${GITHUB_RUN_ATTEMPT-}" = 1 ] || say true 'a re-run, or an unknown try'
[[ ${GITHUB_RUN_ID-} =~ ^[0-9]+$ ]] || say true 'this run has no number'
last=$(checkpoint_last "$GITHUB_RUN_ID") || say true "the last results can't be read"
read -r state id commit began <<<"$last"
[[ $state =~ ^(green|red)$ && $began =~ ^[0-9]+$ ]] || say true 'no last result'
[ "${GITHUB_EVENT_NAME-}" != schedule ] || [ "$commit" != "${GITHUB_SHA-}" ] ||
  say false "nothing new since run $id ($state)"
[ "$state" = green ] || say true "run $id is red"
age=$(($(date +%s) - began))
[ "$age" -lt 10800 ] || say true "run $id began $((age / 60)) min ago"
say false "run $id is green and began $((age / 60)) min ago"
