#!/usr/bin/env bash
# Planted bugs the tests must catch (#1089, docs/process/CI.md). Stryker plants one small bug at a
# time in the files below and fails when too few make a test fail.
#   scripts/planted-bugs.sh [base]   files changed since the branch left `base` (default origin/dev)
#   scripts/planted-bugs.sh --all    every file in the list, from scratch
#   add --list first to print the files without running
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

# Each file and the lowest score it may have, in percent: just below what was measured (2026-12-22).
# Raise a floor when tests improve; don't lower one without saying why.
RULES=(
  "src/core/progress/economy.ts 85"
  "src/core/progress/combo.ts 100"
  "src/core/srs/grades.ts 83"
  "src/core/srs/scheduler.ts 80"
  "src/core/player/chests.ts 83"
  "src/core/player/quests.ts 93"
  "src/core/player/market.ts 88"
  "src/core/player/ledger.ts 93"
)
# A change to what runs the check reruns every file.
SETUP=(scripts/planted-bugs.sh stryker.config.json vitest.planted.config.ts)

list=
if [[ ${1:-} == --list ]]; then list=1; shift; fi

extra=()
files=()
if [[ ${1:-} == --all ]]; then
  for rule in "${RULES[@]}"; do files+=("${rule% *}"); done
  extra=(--force)
else
  base=${1:-origin/dev}
  # On their own lines, so a bad base stops the script instead of reading as "nothing changed".
  changed=$(git diff --name-only --merge-base "$base")
  new=$(git ls-files --others --exclude-standard)
  changed+=$'\n'$new
  setup=$(grep -xF -f <(printf '%s\n' "${SETUP[@]}") <<<"$changed" || true)
  for rule in "${RULES[@]}"; do
    file=${rule% *}
    # A weakened or deleted test counts as a change to the file it tests.
    if [[ -n $setup ]] || grep -qxF -e "$file" -e "${file%.ts}.test.ts" <<<"$changed"; then
      files+=("$file")
    fi
  done
fi

if ((${#files[@]} == 0)); then
  echo "Planted bugs: none of the listed rule files changed, nothing to run."
  exit 0
fi
if [[ $list ]]; then
  printf '%s\n' "${files[@]}"
  exit 0
fi

# One bug in a constant goes into every run and must be caught: a setup that switches bugs on only
# after a file has loaded (Stryker's `testFiles`, ADR 0073) reports every constant as uncaught.
canary=src/core/progress/economy.ts
line=$(grep -n '^export const GOLD_PER_XP' "$canary" | cut -d: -f1) ||
  { echo "Planted bugs: GOLD_PER_XP is gone from $canary; point the canary at another constant." >&2; exit 1; }
mutate=$(IFS=,; echo "${files[*]}")
[[ " ${files[*]} " == *" $canary "* ]] || mutate+=",$canary:$line-$line"

report=reports/mutation/mutation.json
rm -f "$report"
npx --no-install stryker run --mutate "$mutate" "${extra[@]}"

# Stryker has one threshold for a whole run; a run of one file needs that file's own floor.
printf '%s\n' "${RULES[@]}" | node -e '
  const fs = require("node:fs");
  const [report, canary, line, ...files] = process.argv.slice(1);
  const floors = new Map(fs.readFileSync(0, "utf8").trim().split("\n").map((l) => l.split(" ")));
  const results = JSON.parse(fs.readFileSync(report, "utf8")).files;
  const planted = (results[canary]?.mutants ?? []).filter((m) => m.location.start.line === +line);
  let failed = !planted.length || planted.some((m) => m.status !== "Killed");
  if (failed) console.log(`LOW  the bug planted in ${canary}:${line} was not caught: trust no score here`);
  for (const file of files) {
    const all = (results[file]?.mutants ?? []).map((m) => m.status);
    const caught = all.filter((s) => s === "Killed" || s === "Timeout").length;
    const missed = all.filter((s) => s === "Survived" || s === "NoCoverage").length;
    const score = caught + missed ? (100 * caught) / (caught + missed) : 0;
    const ok = score >= Number(floors.get(file));
    failed ||= !ok;
    console.log(`${ok ? "ok  " : "LOW "} ${file}: ${score.toFixed(2)}% (floor ${floors.get(file)}%)`);
  }
  process.exit(failed ? 1 : 0);
' "$report" "$canary" "$line" "${files[@]}"
