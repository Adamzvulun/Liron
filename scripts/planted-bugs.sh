#!/usr/bin/env bash
# Planted bugs the tests must catch (#1089, docs/process/CI.md). Stryker plants one small bug at a
# time in the files below and fails when too few make a test fail. No arguments: every listed file,
# from scratch (about a minute).
set -euo pipefail
cd "$(dirname "$0")/.."

# Each file and the lowest score it may have, in percent: just below what was measured (2026-12-22).
# Raise a floor when tests improve; don't lower one without saying why.
RULES=(
  "src/core/progress/economy.ts 85"
  "src/core/progress/combo.ts 100"
  "src/core/srs/grades.ts 83"
  "src/core/srs/scheduler.ts 80"
  "src/core/player/chests.ts 83"
  "src/core/player/quests.ts 93"
  "src/core/player/market.ts 91"
  "src/core/player/ledger.ts 93"
)
files=()
for rule in "${RULES[@]}"; do files+=("${rule% *}"); done

# The canary: the bug planted in this constant must be caught. A setup that switches bugs on only
# after a file has loaded (Stryker's `testFiles`, ADR 0073) reports every constant as uncaught.
canary=src/core/progress/economy.ts
line=$(grep -n '^export const GOLD_PER_XP' "$canary" | cut -d: -f1) ||
  { echo "Planted bugs: GOLD_PER_XP is gone from $canary; point the canary at another constant." >&2; exit 1; }

report=reports/mutation/mutation.json
rm -f "$report"
npx --no-install stryker run --mutate "$(IFS=,; echo "${files[*]}")"

# Stryker has one threshold for a whole run; each file needs its own floor.
printf '%s\n' "${RULES[@]}" | node -e '
  const fs = require("node:fs");
  const [report, canary, line, ...files] = process.argv.slice(1);
  const floors = new Map(fs.readFileSync(0, "utf8").trim().split("\n").map((l) => l.split(" ")));
  const results = JSON.parse(fs.readFileSync(report, "utf8")).files;
  const planted = (results[canary]?.mutants ?? []).filter((m) => m.location.start.line === +line);
  let failed = !planted.length || planted.some((m) => m.status !== "Killed");
  if (failed) console.log(`LOW  the bug planted in ${canary}:${line} was not caught: trust no score here`);
  // Any status but these four is printed. A planted bug that errors counts as missed; `Ignored`
  // (a "Stryker disable" comment or option) and any other status fail. None may raise a score.
  const counted = ["Killed", "Timeout", "Survived", "NoCoverage"];
  const errored = ["RuntimeError", "CompileError"];
  // For the summary CI writes on the pull request (proof-summary.ts).
  const total = { caught: 0, missed: 0, low: [], canary: !failed };
  for (const file of files) {
    for (const m of results[file]?.mutants ?? []) {
      if (counted.includes(m.status)) continue;
      console.log(`no test result: ${m.status} at ${file}:${m.location.start.line}`);
      if (!errored.includes(m.status)) failed = true;
    }
    const all = (results[file]?.mutants ?? []).map((m) => m.status);
    const caught = all.filter((s) => s === "Killed" || s === "Timeout").length;
    const missed = all.filter((s) => ["Survived", "NoCoverage", ...errored].includes(s)).length;
    const score = caught + missed ? (100 * caught) / (caught + missed) : 0;
    const ok = score >= Number(floors.get(file));
    failed ||= !ok;
    total.caught += caught;
    total.missed += missed;
    if (!ok) total.low.push(file);
    console.log(`${ok ? "ok  " : "LOW "} ${file}: ${score.toFixed(2)}% (floor ${floors.get(file)}%)`);
  }
  const output = process.env.GITHUB_OUTPUT;
  if (output) fs.appendFileSync(output, `result=${JSON.stringify(total)}\n`);
  process.exit(failed ? 1 : 0);
' "$report" "$canary" "$line" "${files[@]}"
