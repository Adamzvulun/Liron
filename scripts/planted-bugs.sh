#!/usr/bin/env bash
# Planted bugs the tests must catch (#1089, docs/process/CI.md). Stryker plants one small bug at a
# time in the files below and fails when too few make a test fail. No arguments: every listed file,
# from scratch (a few minutes).
#   planted-bugs.sh <file>…          only these listed files, and the canary below (#1738)
#   planted-bugs.sh --moved <path>…  only names the listed files that these changed paths can move:
#     the file itself, or a test that judges it. All of them for a change to this script, the Stryker
#     or Vitest settings, package-lock.json or ci.yml. It does not see a change to anything else that
#     can move a score (a module a listed file imports, `content/`, a test helper): the run on `dev`
#     plants every file. GitHub uses this on a pull request into `dev` (ci.yml).
set -euo pipefail
cd "$(dirname "$0")/.."

# Each file and the lowest score it may have, in percent: just below what was measured (2026-12-23).
# Raise a floor when tests improve; don't lower one without saying why.
RULES=(
  # Slowest first (on a runner): four run at a time, and one that starts late holds up the job.
  "src/subjects/arabic/chat/innChat.ts 78"
  "src/core/progress/subjectApi.ts 69"
  "src/subjects/morse/qso/onAir.ts 76"
  "src/core/progress/store.ts 77"
  "src/subjects/arabic/finale/stranger.ts 68"
  "src/subjects/arabic/echo/pairs.ts 67"
  "src/subjects/arabic/write/spell.ts 79"
  "src/subjects/morse/qso/farStation.ts 78"
  "src/subjects/arabic/song/review.ts 79"
  "src/core/progress/economy.ts 85"
  "src/core/player/chests.ts 83"
  "src/core/player/loot.ts 85"
  "src/core/player/ledger.ts 93"
  "src/subjects/morse/qso/fortyWinters.ts 61"
  "src/subjects/morse/send/lampSignal.ts 75"
  "src/core/player/market.ts 91"
  "src/subjects/arabic/lesson/report.ts 100"
  "src/core/ranks/ranks.ts 81"
  "src/subjects/arabic/echo/shadow.ts 93"
  "src/core/player/quests.ts 93"
  "src/subjects/morse/words/nightWatch.ts 83"
  "src/core/srs/scheduler.ts 80"
  "src/core/srs/grades.ts 83"
  "src/core/achievements/achievements.ts 80"
  "src/core/progress/combo.ts 100"
)
# Not listed: src/subjects/arabic/chat/limits.ts is three numbers, nowhere Stryker can plant a bug.
files=()
for rule in "${RULES[@]}"; do files+=("${rule% *}"); done

# Each file is run against its own tests: the one beside it, and these. A test anywhere else doesn't
# count. Stryker runs every test for each bug planted in a constant, so one shared list is too slow.
arabic=src/subjects/arabic
declare -A ALSO=(
  [src/core/srs/grades.ts]="src/core/srs/{scheduler,scheduler.random,reviews}.test.ts"
  [src/core/srs/scheduler.ts]="src/core/srs/{scheduler.random,reviews}.test.ts"
  [src/core/player/loot.ts]="src/core/player/chests.test.ts"
  [src/core/player/market.ts]="src/core/player/chests.test.ts"
  [src/core/progress/store.ts]="src/core/progress/subjectApi.test.ts src/core/srs/reviews.test.ts src/core/player/player.test.ts"
  [src/core/progress/subjectApi.ts]="src/core/progress/lateRounds.test.ts src/core/srs/reviews.test.ts"
  [src/core/ranks/ranks.ts]="src/subjects/ranks.test.ts"
  [$arabic/lesson/report.ts]="$arabic/{arabic,combo-xp}.test.ts"
  [src/subjects/morse/qso/onAir.ts]="src/subjects/morse/qso/chatter.test.ts"
)

# The test files that judge one listed file, braces and all (Vitest reads them itself).
tests_of() {
  local tests=${ALSO[$1]-} beside=${1%.ts}.test.ts
  if [[ -f $beside || ${2-} == named ]]; then tests="$beside${tests:+ $tests}"; fi
  printf '%s' "$tests"
}

if [[ ${1-} == --moved ]]; then
  shift
  for path in "$@"; do
    case $path in
      scripts/planted-bugs.sh | stryker.config.json | vitest.planted.config.ts | vite.config.ts | \
        package-lock.json | .github/workflows/ci.yml)
        printf '%s\n' "${files[@]}"
        exit 0
        ;;
    esac
  done
  for file in "${files[@]}"; do
    # Braces opened to single paths. `eval` reads only the lists above; a changed path is compared.
    # `named`: the test beside counts even when this change deleted it.
    eval "judges=($(tests_of "$file" named))"
    for path in "$@"; do
      for judge in "$file" "${judges[@]}"; do
        if [[ $path == "$judge" ]]; then
          echo "$file"
          continue 3
        fi
      done
    done
  done
  exit 0
fi

chosen=("${files[@]}")
if (($#)); then
  for file in "$@"; do
    [[ " ${files[*]} " == *" $file "* ]] ||
      { echo "Planted bugs: $file is not on the list in scripts/planted-bugs.sh." >&2; exit 1; }
  done
  # In the list's order, each once.
  chosen=()
  for file in "${files[@]}"; do
    if [[ " $* " == *" $file "* ]]; then chosen+=("$file"); fi
  done
fi

# The canary: the bug planted in this constant must be caught. A setup that switches bugs on only
# after a file has loaded (Stryker's `testFiles`, ADR 0073) reports every constant as uncaught.
canary=src/core/progress/economy.ts
line=$(grep -n '^export const GOLD_PER_XP' "$canary" | cut -d: -f1) ||
  { echo "Planted bugs: GOLD_PER_XP is gone from $canary; point the canary at another constant." >&2; exit 1; }

out=reports/mutation
rm -rf "$out"
mkdir -p "$out"
runs=()
for file in "${chosen[@]}"; do
  runs+=("${file//\//-}" "$file" "$(tests_of "$file")")
done
# The canary's file is not among them: plant on its one line only.
configs=("${chosen[@]}")
if [[ " ${chosen[*]} " != *" $canary "* ]]; then
  configs+=("$canary")
  runs+=("${canary//\//-}" "$canary:$line-$line" "$(tests_of "$canary")")
fi

# Each run gets its own config, so the runs don't write over each other's reports and working copy.
node -e '
  const fs = require("node:fs");
  const [out, ...files] = process.argv.slice(1);
  const config = JSON.parse(fs.readFileSync("stryker.config.json", "utf8"));
  for (const file of files) {
    const name = file.replaceAll("/", "-");
    config.jsonReporter = { fileName: `${out}/${name}.json` };
    config.htmlReporter = { fileName: `${out}/${name}.html` };
    config.tempDirName = `.stryker-tmp/${name}`;
    // Else a starting run reads every folder in the repo for `node_modules`, and dies if another
    // run deletes its working copy meanwhile (#1139). A copy finds the packages above it anyway.
    config.symlinkNodeModules = false;
    config.ignorePatterns = [".stryker-tmp", "reports"];
    fs.writeFileSync(`${out}/${name}.config.json`, JSON.stringify(config));
  }
' "$out" "${configs[@]}"

# Four runs at a time, one worker each: the runners have four cores. A run that fails fails the script.
ran=0
printf '%s\0' "${runs[@]}" | xargs -0 -n 3 -P 4 bash -c '
  PLANTED_TESTS=$4 npx --no-install stryker run "$1/$2.config.json" --mutate "$3" --concurrency 1 >"$1/$2.log" 2>&1
' _ "$out" || ran=$?
for file in "${configs[@]}"; do cat "$out/${file//\//-}.log" 2>/dev/null || true; done
if ((ran)); then echo "Planted bugs: a Stryker run failed (its output is above)." >&2; exit 1; fi

# Stryker has one threshold for a whole run; each file needs its own floor.
printf '%s\n' "${RULES[@]}" | node -e '
  const fs = require("node:fs");
  const [out, canary, line, ...files] = process.argv.slice(1);
  const floors = new Map(fs.readFileSync(0, "utf8").trim().split("\n").map((l) => l.split(" ")));
  // Each file from its own run; a report that was not written stops the script here.
  const read = (file) => JSON.parse(fs.readFileSync(`${out}/${file.replaceAll("/", "-")}.json`, "utf8")).files[file];
  const results = Object.fromEntries([...new Set([...files, canary])].map((f) => [f, read(f)]));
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
' "$out" "$canary" "$line" "${chosen[@]}"
